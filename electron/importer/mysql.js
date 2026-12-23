const mysql = require('mysql2/promise');

/**
 * 激进模式候选参数。
 *
 * <p>全部是实例级 GLOBAL 参数，导入前记录原值，导入结束后逐项恢复；
 * 任一项不可用时跳过并记录告警，不阻断导入。</p>
 */
const AGGRESSIVE_ITEMS = [
  {
    name: 'innodb_flush_log_at_trx_commit',
    target: '2',
    noteKey: 'aggr.noteFlush'
  },
  {
    name: 'sync_binlog',
    target: '0',
    noteKey: 'aggr.noteBinlog'
  },
  {
    name: 'innodb_doublewrite',
    target: '0',
    noteKey: 'aggr.noteDoublewrite'
  }
];

function quoteId(name) {
  return '`' + String(name).replace(/`/g, '``') + '`';
}

/**
 * 构造带翻译键的错误，由主进程按当前语言渲染文案。
 */
function i18nError(key, params) {
  const err = new Error(key);
  err.i18nKey = key;
  err.params = params;
  return err;
}

function parseVersion(version) {
  const match = String(version || '').match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  return {
    major: match ? Number(match[1]) : 0,
    minor: match ? Number(match[2]) : 0,
    patch: match ? Number(match[3] || 0) : 0
  };
}

/**
 * 建立一条普通连接，不指定库。
 *
 * <p>握手字符集固定用 utf8：MySQL 5.0 不认识 utf8mb4，
 * 探测出版本后再按能力 `SET NAMES`，避免连不上老版本。</p>
 */
async function openConnection(config) {
  return mysql.createConnection({
    host: config.host,
    port: Number(config.port) || 3306,
    user: config.user,
    password: config.password,
    charset: 'utf8',
    connectTimeout: 10000,
    multipleStatements: false
  });
}

/**
 * 探测服务端版本与相关变量。
 *
 * <p>数据来源：连接上的 VERSION() 与 SHOW VARIABLES；
 * 结果去向：决定建库字符集、是否执行 innodb_file_format 等旧版本参数，
 * 以及激进模式候选项在当前服务端能否动态修改。</p>
 */
async function probeServer(conn) {
  const [versionRows] = await conn.query('SELECT VERSION() AS v');
  const version = String((versionRows[0] && versionRows[0].v) || '');
  const ver = parseVersion(version);

  const [variableRows] = await conn.query('SHOW VARIABLES');
  const variables = new Map();
  for (const row of variableRows) {
    variables.set(row.Variable_name, row.Value);
  }

  const caps = {
    // utf8mb4 自 5.5.3 起支持
    utf8mb4: ver.major > 5 || (ver.major === 5 && (ver.minor > 5 || (ver.minor === 5 && ver.patch >= 3))),
    innodbStrictMode: variables.has('innodb_strict_mode'),
    innodbFileFormat: variables.has('innodb_file_format'),
    innodbLargePrefix: variables.has('innodb_large_prefix'),
    innodbFilePerTable: variables.has('innodb_file_per_table'),
    // innodb_doublewrite 仅 8.0.30 起支持动态修改
    doublewriteDynamic: ver.major > 8 ||
      (ver.major === 8 && (ver.minor > 0 || (ver.minor === 0 && ver.patch >= 30))),
    // 只有交错自增锁模式（2）下，同表的并发 INSERT 才不会被 AUTO-INC 锁串行化到语句结束，
    // 这是表内切块并行的前提；其他模式一律退回整表分配
    parallelSameTable: variables.get('innodb_autoinc_lock_mode') === '2',
    autoincLockMode: variables.get('innodb_autoinc_lock_mode') || 'unknown',
    // 缓冲池大小用于评估切块并发的收益上限，仅展示与日志用，不作为阻断条件
    bufferPoolBytes: Number(variables.get('innodb_buffer_pool_size')) || 0
  };

  const aggressive = AGGRESSIVE_ITEMS.map((item) => ({
    name: item.name,
    current: variables.has(item.name) ? variables.get(item.name) : null,
    target: item.target,
    noteKey: item.noteKey,
    available: variables.has(item.name) &&
      (item.name !== 'innodb_doublewrite' || caps.doublewriteDynamic)
  }));

  return { version, major: ver.major, minor: ver.minor, patch: ver.patch, caps, aggressive };
}

/**
 * 判断目标库中的表能否交给多个 worker 并发写入同一张表。
 *
 * <p>数据来源：导入前已执行结构语句的目标库；处理方式：按批查询
 * {@code information_schema.TABLES} 的存储引擎与 {@code information_schema.TRIGGERS}
 * 的触发器记录；结果去向：只有 InnoDB 且无触发器的表进入表内切块，其余保持整表分配。</p>
 *
 * <p>判定依据：MyISAM 等表级锁引擎的并发写入只会在表锁上排队；带触发器的表并发执行
 * 可能产生跨表计数竞争或死锁。两类都按“不安全”处理，正确性优先于速度。</p>
 *
 * <p>只读查询，不修改任何数据；表名来自本次 dump 扫描结果，按批参数化传入。</p>
 *
 * @param {import('mysql2/promise').Connection} conn
 * @param {string} database
 * @param {string[]} tableNames
 * @returns {Promise<{safe:Set<string>, reasons:Map<string,string>}>} safe 为可并发切块的
 *   表名；reasons 记录未通过的表及原因（missing / engine:<名称> / trigger），供日志展示
 */
async function probeSplitSafeTables(conn, database, tableNames) {
  const safe = new Set();
  const reasons = new Map();
  if (!Array.isArray(tableNames) || !tableNames.length) {
    return { safe, reasons };
  }

  // IN 查询按批提交，避免表数很多时单条 SQL 过长
  const BATCH = 500;
  const engines = new Map();
  const triggered = new Set();

  for (let i = 0; i < tableNames.length; i += BATCH) {
    const batch = tableNames.slice(i, i + BATCH);

    const [engineRows] = await conn.query(
      'SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES ' +
      'WHERE TABLE_SCHEMA = ? AND TABLE_NAME IN (?)',
      [database, batch]
    );
    for (const row of engineRows) {
      engines.set(String(row.name).toLowerCase(), String(row.engine || ''));
    }

    // 触发器记录按被触发的事件表名统计，与表名比对即可判断该表是否存在触发器
    const [triggerRows] = await conn.query(
      'SELECT DISTINCT EVENT_OBJECT_TABLE AS name FROM information_schema.TRIGGERS ' +
      'WHERE TRIGGER_SCHEMA = ? AND EVENT_OBJECT_TABLE IN (?)',
      [database, batch]
    );
    for (const row of triggerRows) {
      triggered.add(String(row.name).toLowerCase());
    }
  }

  // 目标库表名在不同平台的大小写规则不一致，统一用小写键比对；safe 保留原始表名供调用方使用
  for (const name of tableNames) {
    const key = String(name).toLowerCase();
    const engine = engines.get(key);
    if (!engine) {
      reasons.set(name, 'missing');
    } else if (engine.toLowerCase() !== 'innodb') {
      reasons.set(name, 'engine:' + engine);
    } else if (triggered.has(key)) {
      reasons.set(name, 'trigger');
    } else {
      safe.add(name);
    }
  }

  return { safe, reasons };
}

/**
 * 建立导入专用连接。
 *
 * <p>数据来源：渲染层传入的目标库连接配置；
 * 库处理：先连实例、探测版本，再检测目标库；不存在时按服务端能力选择字符集创建，
 * 无权限时给出可读提示而不是停在 Unknown database。</p>
 *
 * <p>会话设置：关闭唯一性/外键检查与自动提交；innodb_strict_mode 仅在服务端存在时设置；
 * innodb_file_format、innodb_large_prefix、innodb_file_per_table 是老版本参数，
 * 存在才设、缺失直接跳过，不按固定版本假设。</p>
 */
async function createImportConnection(config) {
  const warnings = [];
  const info = [];
  const conn = await openConnection(config);

  const probe = await probeServer(conn);
  info.push({ key: 'main.serverVersion', params: { v: probe.version } });

  const dbName = String(config.database || '').trim();
  if (!dbName) {
    await conn.end();
    throw i18nError('main.dbEmpty');
  }

  const charset = probe.caps.utf8mb4 ? 'utf8mb4' : 'utf8';
  const collate = probe.caps.utf8mb4 ? 'utf8mb4_unicode_ci' : 'utf8_general_ci';

  if (probe.caps.utf8mb4) {
    await conn.query('SET NAMES utf8mb4');
  } else {
    info.push({ key: 'main.noUtf8mb4' });
  }

  const [rows] = await conn.query(
    'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?',
    [dbName]
  );

  if (rows.length === 0) {
    try {
      await conn.query(
        'CREATE DATABASE IF NOT EXISTS ' + quoteId(dbName) +
        ' CHARACTER SET ' + charset + ' COLLATE ' + collate
      );
      info.push({ key: 'main.dbCreated', params: { db: dbName, charset } });
    } catch (err) {
      await conn.end();
      throw i18nError('main.dbNoPermission', { db: dbName, msg: err.message });
    }
  }

  await conn.query('USE ' + quoteId(dbName));

  await conn.query('SET SESSION unique_checks = 0');
  await conn.query('SET SESSION foreign_key_checks = 0');
  await conn.query('SET SESSION autocommit = 0');

  if (probe.caps.innodbStrictMode) {
    // 关闭严格模式，避免宽表因行大小超 8126 字节建表失败
    await conn.query('SET SESSION innodb_strict_mode = 0');
    info.push({ key: 'main.strictOff' });
  } else {
    info.push({ key: 'main.strictMissing' });
  }

  async function setGlobal(name, value, label) {
    try {
      await conn.query('SET GLOBAL ' + name + ' = ' + value);
      info.push({ key: 'main.globalSet', params: { name: label, value: value.replace(/'/g, '') } });
    } catch (err) {
      warnings.push({ key: 'main.globalFailed', params: { name: label, msg: err.message } });
    }
  }

  if (probe.caps.innodbFileFormat) {
    await setGlobal('innodb_file_format', "'Barracuda'", 'innodb_file_format');
  }
  if (probe.caps.innodbLargePrefix) {
    await setGlobal('innodb_large_prefix', '1', 'innodb_large_prefix');
  }
  if (probe.caps.innodbFilePerTable) {
    await setGlobal('innodb_file_per_table', '1', 'innodb_file_per_table');
  }
  if (!probe.caps.innodbFileFormat && !probe.caps.innodbLargePrefix) {
    info.push({ key: 'main.oldParamsSkipped' });
  }

  try {
    await conn.query('SET SESSION sql_log_bin = 0');
    info.push({ key: 'main.binlogOff' });
  } catch (err) {
    // 关闭失败通常因为账号缺少 SYSTEM_VARIABLES_ADMIN，仅告警，不影响导入正确性
    warnings.push({ key: 'main.binlogFailed', params: { msg: err.message } });
  }

  return { conn, warnings, info, probe };
}

/**
 * 应用激进模式参数。
 *
 * <p>数据来源：用户在前端勾选并授权、且经服务端探测可用的参数项；
 * 处理：逐项 SET GLOBAL 并记录导入前值；结果去向：返回值交给导入结束时恢复。</p>
 */
async function applyAggressive(conn, items) {
  const applied = [];
  const warnings = [];

  for (const item of items || []) {
    if (!item.available) {
      warnings.push({ key: 'main.aggrProbeSkip', params: { name: item.name } });
      continue;
    }
    try {
      await conn.query('SET GLOBAL ' + item.name + ' = ' + item.target);
      applied.push({ name: item.name, before: item.current });
    } catch (err) {
      warnings.push({ key: 'main.aggrApplyFailed', params: { name: item.name, msg: err.message } });
    }
  }

  return { applied, warnings };
}

/**
 * 导入结束后把激进模式参数恢复成导入前的值。
 */
async function restoreGlobals(conn, applied) {
  const warnings = [];

  for (const item of applied || []) {
    if (item.before === null || item.before === undefined) {
      continue;
    }
    // 原值来自 SHOW GLOBAL VARIABLES：整型变量必须按数字字面量回设，
    // MySQL 8.0.26 起对 innodb_flush_log_at_trx_commit、sync_binlog 这类整型变量拒绝字符串赋值；
    // 其余（如 innodb_doublewrite 的 ON/OFF）仍按字符串转义后回设
    const raw = String(item.before);
    const value = /^-?\d+$/.test(raw) ? raw : mysql.escape(raw);
    try {
      await conn.query('SET GLOBAL ' + item.name + ' = ' + value);
    } catch (err) {
      warnings.push({
        key: 'main.aggrRestoreFailed',
        params: { name: item.name, value: item.before, msg: err.message }
      });
    }
  }

  return warnings;
}

module.exports = {
  openConnection,
  probeServer,
  probeSplitSafeTables,
  createImportConnection,
  applyAggressive,
  restoreGlobals,
  quoteId
};