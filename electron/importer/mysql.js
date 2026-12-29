const mysql = require('mysql2/promise');
const { splitStatements } = require('./script-check');

/**
 * 激进模式候选参数（逐项独立开关）。
 *
 * <p>业务目的：让用户在导入期单独选择每一个实例级调优项，而不是一揽子开启。
 * 每项都带 {@code effectKey}（开启后起什么作用）与 {@code impactKey}（代价与风险），
 * 界面按项展示，用户可只勾其中一项。</p>
 *
 * <p>数据来源：服务端 {@code SHOW VARIABLES} 探测到的当前值；
 * 处理：导入前逐项记录原值并 SET GLOBAL，导入结束后按原值恢复；
 * 结果去向：单项不可用时不执行任何语句并产出一条说明（info 级），单项设置失败记告警，均不阻断导入。</p>
 */
const AGGRESSIVE_ITEMS = [
  {
    id: 'flush',
    name: 'innodb_flush_log_at_trx_commit',
    target: '2',
    effectKey: 'aggr.effectFlush',
    impactKey: 'aggr.impactFlush',
    noteKey: 'aggr.noteFlush'
  },
  {
    id: 'binlog',
    name: 'sync_binlog',
    target: '0',
    effectKey: 'aggr.effectBinlog',
    impactKey: 'aggr.impactBinlog',
    noteKey: 'aggr.noteBinlog'
  },
  {
    id: 'doublewrite',
    // 双写缓冲不在线关闭：8.0.30 起仅支持 ON / DETECT_AND_RECOVER / DETECT_ONLY 互切，
    // 目标值保持 null 表示该项只展示当前值并提示跳过，不参与 SET GLOBAL
    name: 'innodb_doublewrite',
    target: null,
    effectKey: 'aggr.effectDoublewrite',
    impactKey: 'aggr.impactDoublewrite',
    noteKey: 'aggr.noteDoublewrite',
    skipKey: 'main.aggrSkipDoublewrite',
    skipNoteKey: 'aggr.naNoteDoublewrite'
  }
];

// 库级收回权限位全集：对应 MySQL mysql.db 表的 19 个权限列（DB_OP_ACLS 18 项 + GRANT_ACL）。
// 不能用 ALL PRIVILEGES 简写，因为 MySQL 的 ALL 明确排除 GRANT OPTION；
// 全部列在一次 REVOKE 中置为 N 后，剩余权限为零时 MySQL 会直接删除该库授权行。
const DB_REVOKE_PRIVILEGES = [
  'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'DROP', 'REFERENCES', 'INDEX', 'ALTER',
  'CREATE TEMPORARY TABLES', 'LOCK TABLES', 'EXECUTE', 'CREATE VIEW', 'SHOW VIEW',
  'CREATE ROUTINE', 'ALTER ROUTINE', 'EVENT', 'TRIGGER', 'GRANT OPTION'
];

// 表级收回权限位全集：对应 mysql.tables_priv 的 13 个权限项（TABLE_OP_ACLS 12 项 + GRANT_ACL）。
// 不能把 CREATE TEMPORARY TABLES、LOCK TABLES 等库级专属权限放进表级 REVOKE，
// 否则 MySQL 会报 ER_ILLEGAL_GRANT_FOR_TABLE（非法授权层级）。
const TABLE_REVOKE_PRIVILEGES = [
  'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'DROP', 'REFERENCES', 'INDEX', 'ALTER',
  'CREATE VIEW', 'SHOW VIEW', 'TRIGGER', 'GRANT OPTION'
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
 *
 * <p>{@code options.multipleStatements} 只给「导入后自定义脚本」使用：
 * 脚本由用户一次填入多句，需要按原文本整体提交；其余连接保持关闭，
 * 避免 dump 内容被当成多语句执行。</p>
 *
 * @param {Object} config 连接配置
 * @param {{multipleStatements?:boolean}} [options]
 */
async function openConnection(config, options) {
  return mysql.createConnection({
    host: config.host,
    port: Number(config.port) || 3306,
    user: config.user,
    password: config.password,
    charset: 'utf8',
    connectTimeout: 10000,
    multipleStatements: Boolean(options && options.multipleStatements)
  });
}

/**
 * 探测服务端版本与相关变量。
 *
 * <p>数据来源：连接上的 VERSION() 与 SHOW VARIABLES；
 * 结果去向：决定建库字符集、是否执行 innodb_file_format 等旧版本参数，
 * 以及激进模式候选项在当前服务端能否动态修改。</p>
 *
 * <p>另取一组 GLOBAL 实例配置（sql_mode、大小写规则、时区、排序规则）：
 * 这些值不随 dump 迁移，却直接决定导入后应用 SQL 能否运行，供导入时的差异检查使用。</p>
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

  // 统一取 GLOBAL：会话可能被客户端改写，实例实际配置才是运行期新连接继承到的值
  const [settingRows] = await conn.query(
    'SELECT @@GLOBAL.sql_mode AS sqlMode, @@GLOBAL.lower_case_table_names AS lctn, ' +
    '@@GLOBAL.time_zone AS timeZone, @@GLOBAL.collation_server AS collation, ' +
    '@@GLOBAL.character_set_server AS charset'
  );
  const row = settingRows[0] || {};
  const settings = {
    sqlMode: String(row.sqlMode || ''),
    lowerCaseTableNames: row.lctn === undefined || row.lctn === null ? '' : String(row.lctn),
    timeZone: String(row.timeZone || ''),
    collationServer: String(row.collation || ''),
    characterSetServer: String(row.charset || '')
  };

  const caps = {
    // utf8mb4 自 5.5.3 起支持
    utf8mb4: ver.major > 5 || (ver.major === 5 && (ver.minor > 5 || (ver.minor === 5 && ver.patch >= 3))),
    innodbStrictMode: variables.has('innodb_strict_mode'),
    innodbFileFormat: variables.has('innodb_file_format'),
    innodbLargePrefix: variables.has('innodb_large_prefix'),
    innodbFilePerTable: variables.has('innodb_file_per_table'),
    // 只有交错自增锁模式（2）下，同表的并发 INSERT 才不会被 AUTO-INC 锁串行化到语句结束，
    // 这是表内切块并行的前提；其他模式一律退回整表分配
    parallelSameTable: variables.get('innodb_autoinc_lock_mode') === '2',
    autoincLockMode: variables.get('innodb_autoinc_lock_mode') || 'unknown',
    // 缓冲池大小用于评估切块并发的收益上限，仅展示与日志用，不作为阻断条件
    bufferPoolBytes: Number(variables.get('innodb_buffer_pool_size')) || 0,
    // 以下三项是导入吞吐的硬约束：redo 容量决定单事务能有多大，
    // io_capacity 决定刷脏与预读的带宽上限，binlog 决定每次提交是否多一次 fsync。
    // 只读取展示与体检，不在此处修改
    redoLogCapacity: Number(variables.get('innodb_redo_log_capacity')) || 0,
    ioCapacity: Number(variables.get('innodb_io_capacity')) || 0,
    logBin: String(variables.get('log_bin') || '')
  };

  const aggressive = AGGRESSIVE_ITEMS.map((item) => {
    const hasVar = variables.has(item.name);
    // 双写缓冲只支持在线在 ON / DETECT_AND_RECOVER / DETECT_ONLY 之间切换，
    // 官方明确禁止在线从开启态切到 OFF（会失去数据页内容恢复保护）。
    // 双写缓冲是实例级参数，在线关闭会让同实例其它库同时失去崩溃页修复能力，
    // 因此本项始终标记为不可执行；界面按当前值两态展示（关闭态显示为已选中并给恢复建议）。
    const supported = item.name !== 'innodb_doublewrite' && item.target !== null;
    return {
      id: item.id,
      name: item.name,
      current: hasVar ? variables.get(item.name) : null,
      target: item.target,
      effectKey: item.effectKey,
      impactKey: item.impactKey,
      noteKey: item.noteKey,
      skipKey: item.skipKey || 'main.aggrProbeSkip',
      skipNoteKey: item.skipNoteKey || 'aggr.naNote',
      available: hasVar && supported
    };
  });

  return { version, major: ver.major, minor: ver.minor, patch: ver.patch, caps, aggressive, settings };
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
 * <p>数据来源：用户在前端逐项勾选并授权、由 {@link probeServer} 探测得到的参数候选集合（含可用与不可用项）；
 * 处理：只处理 {@code selectedIds} 命中的项——未勾选项完全不动（既不 SET 也不产出日志）；
 * 勾选但不可用的项不执行任何 SQL、只产出 info 级跳过说明；可用项逐项 SET GLOBAL 并记录导入前值，
 * 单项失败记 warn 告警后继续后续项；结果去向：applied 交给导入结束时恢复，warnings 交给调用方按各自 level 输出。</p>
 */
async function applyAggressive(conn, items, selectedIds) {
  const applied = [];
  const warnings = [];
  // 逐项独立开关：只处理用户勾选的项；未传选择集时按「全部可用项」处理（兼容旧调用）
  const selected = Array.isArray(selectedIds) ? new Set(selectedIds) : null;

  for (const item of items || []) {
    if (selected && !selected.has(item.id)) {
      continue;
    }
    if (!item.available) {
      // 跳过不可用参数分支：参数名 item.name、原因由 skipKey 说明，走向为保持实例原值继续下一项
      warnings.push({
        level: 'info',
        key: item.skipKey || 'main.aggrProbeSkip',
        params: { name: item.name }
      });
      continue;
    }
    try {
      await conn.query('SET GLOBAL ' + item.name + ' = ' + item.target);
      applied.push({ name: item.name, before: item.current });
    } catch (err) {
      // 设置失败分支：参数名与失败原因 err.message 入日志，走向为放弃该项、继续后续参数
      warnings.push({ level: 'warn', key: 'main.aggrApplyFailed', params: { name: item.name, msg: err.message } });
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
    // 非整型原值（若有）仍按字符串转义后回设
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

/**
 * 列出实例上可用于「导入前删除」的数据库。
 *
 * <p>数据来源：information_schema.SCHEMATA；处理：排除 MySQL 系统库；
 * 结果去向：第三步的可勾选库清单。只读，连接用完即关。</p>
 *
 * @param {Object} config 连接配置
 * @returns {Promise<string[]>}
 */
async function listSchemas(config) {
  const conn = await openConnection(config);
  try {
    const [rows] = await conn.query(
      'SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA ' +
      "WHERE SCHEMA_NAME NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys') " +
      'ORDER BY SCHEMA_NAME'
    );
    return rows.map((item) => String(item.name));
  } finally {
    // 只读结果已确定，关闭失败不改变返回值
    try { await conn.end(); } catch (err) { /* 忽略关闭异常 */ }
  }
}

/**
 * 归一化待删除库名：去空白、去重、保持用户选择顺序。
 */
function normalizeDatabases(names) {
  const seen = new Set();
  const result = [];
  (Array.isArray(names) ? names : []).forEach((item) => {
    const name = String(item || '').trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  });
  return result;
}

/**
 * 列出「导入前删除数据库」要执行的语句与逐项元数据。
 *
 * <p>数据来源：information_schema 的库存在性（SCHEMATA）、库级（SCHEMA_PRIVILEGES）与表级
 * （TABLE_PRIVILEGES）授权记录；GRANTEE 由服务端生成、已是 {@code 'user'@'host'} 形式，
 * 校验形态后原样拼进 REVOKE 的账号位置，库名与表名经 {@link quoteId} 转义。
 * 处理：按用户选择顺序逐库先收库级、再收表级、最后删库；结果去向：预览区只取
 * statements 展示，执行端按平行的 items（type/db 字段）归类统计结果。</p>
 *
 * <p>选中的库不存在时记入 skipped，不产出语句；授权元数据读取失败时记告警，
 * 不阻断该库的删除，但必须让用户知道这部分授权未清理。</p>
 *
 * <p>只读：本函数不修改任何数据。</p>
 *
 * @param {Object} conn 已建立的连接
 * @param {string[]} dbNames 待删除的库名
 * @param {boolean} revoke 是否同时收回授权
 * @param {string} [selfUser] 当前连接账号：被收回授权时提示后续建库可能失败
 * @returns {Promise<{databases:string[], skipped:string[], statements:string[], items:Array, grantees:string[], tableGrants:Array, warnings:Array}>}
 */
async function collectResetPlan(conn, dbNames, revoke, selfUser) {
  const databases = normalizeDatabases(dbNames);
  const statements = [];
  // items 与 statements 按下标一一对应：记录语句类别（dbGrant/tableGrant/drop）和所属库，
  // 供执行端在单条语句成功或失败时准确归类计数，不用脆弱的字符串前缀猜测
  const items = [];
  const grantees = [];
  const granteeSet = new Set();
  const tableGrants = [];
  const skipped = [];
  const warnings = [];

  if (!databases.length) {
    return { databases, skipped, statements, items, grantees, tableGrants, warnings };
  }

  // 数据来源：information_schema.SCHEMATA（实例库清单）；
  // 业务目的：只对实例上真实存在的库生成语句，用户列表来自上一次读取，期间可能已被删除；
  // 条件与范围：SCHEMA_NAME IN 一次性批量查询全部候选库（不在循环内逐库查询）；
  // 结果用途：构造 existing 集合供下方过滤；空集合时所有候选库进入 skipped
  const [schemaRows] = await conn.query(
    'SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN (?)',
    [databases]
  );
  const existing = new Set(schemaRows.map((item) => String(item.name)));

  const pushStatement = (sql, type, db) => {
    statements.push(sql);
    items.push({ type, db });
  };

  for (const dbName of databases) {
    if (!existing.has(dbName)) {
      skipped.push(dbName);
      continue;
    }

    if (revoke) {
      // 库级授权收回：MySQL 语法中 ALL PRIVILEGES, GRANT OPTION 只能用于全局清空
      // （不带 ON），带 ON db.* 时必须显式列出 DB_ACLS 的 19 个权限位（含 GRANT OPTION）。
      // 单条语句一次收回全部 19 位可避免「先收回最后几项使 mysql.db 整行被删后，
      // 后续 REVOKE 报 1147 授权不存在」的问题；库级权限不会自动随 DROP DATABASE 清理。
      try {
        // 数据来源：information_schema.SCHEMA_PRIVILEGES（底层 mysql.db 库级授权表）；
        // 业务目的：找出在该库持有库级权限（或 GRANT OPTION）的全部账号；
        // 条件与范围：TABLE_SCHEMA = 当前库名；结果用途：为每个持有库级权限的账号生成 1 条库级收回语句
        const [rows] = await conn.query(
          'SELECT DISTINCT GRANTEE FROM information_schema.SCHEMA_PRIVILEGES WHERE TABLE_SCHEMA = ?',
          [dbName]
        );
        rows.forEach((item) => {
          const grantee = String(item.GRANTEE || '').trim();
          const shaped = grantee.charAt(0) === "'" && grantee.indexOf("'@'") > 0 &&
            grantee.charAt(grantee.length - 1) === "'";
          if (!shaped) {
            warnings.push({ key: 'main.resetGranteeInvalid', params: { grantee } });
            return;
          }
          // 按完整 'user'@'host' 账号去重：MySQL 中同名不同 host 属于不同账号实体，
          // 但在多个库出现只计一次账号数；收回语句仍按「库 × 账号」逐条生成
          if (!granteeSet.has(grantee)) {
            granteeSet.add(grantee);
            grantees.push(grantee);
          }
          pushStatement(
            'REVOKE ' + DB_REVOKE_PRIVILEGES.join(', ') + ' ON ' + quoteId(dbName) + '.* FROM ' + grantee,
            'dbGrant',
            dbName
          );
        });
      } catch (err) {
        // 只读元数据也可能因权限不足失败：删库照常继续，但库级授权收回被跳过，
        // 必须显式告警让用户知道 mysql.db 中可能仍有残留
        warnings.push({ key: 'main.resetGrantQueryFailed', params: { db: dbName, msg: err.message } });
      }

      // 表级授权收回：同样不随 DROP DATABASE 消失，同名表重建后旧权限会自动重新生效。
      // 表级层级必须是 `db`.`table`（无尾部 .*）；一次列出 TABLE_ACLS 13 项权限位，
      // MySQL 内部会连带清理 mysql.columns_priv 中该表各列对应的列级权限。
      try {
        // 数据来源：information_schema.TABLE_PRIVILEGES（底层 mysql.tables_priv 表级授权表）；
        // 业务目的：找出在该库各表上持有表级权限的账号与表名；
        // 条件与范围：TABLE_SCHEMA = 当前库名；结果用途：按 (grantee, table) 生成逐表收回语句并记录 tableGrants
        const [rows] = await conn.query(
          'SELECT DISTINCT GRANTEE, TABLE_NAME FROM information_schema.TABLE_PRIVILEGES WHERE TABLE_SCHEMA = ?',
          [dbName]
        );
        rows.forEach((item) => {
          const grantee = String(item.GRANTEE || '').trim();
          const table = String(item.TABLE_NAME || '').trim();
          const shaped = grantee.charAt(0) === "'" && grantee.indexOf("'@'") > 0 &&
            grantee.charAt(grantee.length - 1) === "'";
          if (!shaped || !table) {
            warnings.push({ key: 'main.resetGranteeInvalid', params: { grantee } });
            return;
          }
          tableGrants.push({ grantee, db: dbName, table });
          pushStatement(
            'REVOKE ' + TABLE_REVOKE_PRIVILEGES.join(', ') + ' ON ' + quoteId(dbName) + '.' + quoteId(table) + ' FROM ' + grantee,
            'tableGrant',
            dbName
          );
        });
      } catch (err) {
        warnings.push({ key: 'main.resetTableGrantQueryFailed', params: { db: dbName, msg: err.message } });
      }
    }

    // 同一库的全部授权收回语句之后紧跟该库的 DROP：保留逐库「先收后删」的顺序，
    // 避免前面库授权已收回、后面库语句因中途失败未生成造成执行计划错位
    pushStatement('DROP DATABASE IF EXISTS ' + quoteId(dbName), 'drop', dbName);
  }

  // 收回的账号里包含当前连接账号时，删库后的重建会失去对应权限；
  // 这里只提示不阻断，账号仍按用户要求收回
  if (selfUser && grantees.some((item) => item.slice(1, item.indexOf("'@'")) === String(selfUser))) {
    warnings.push({ key: 'main.resetSelfRevoked', params: { user: String(selfUser) } });
  }

  return { databases, skipped, statements, items, grantees, tableGrants, warnings };
}

/**
 * 预演「导入前删除数据库」：只读查询所选库的授权清单并返回将执行的语句。
 *
 * <p>数据来源：当前连接表单指向的实例、用户勾选的库；结果去向：第三步预览区。
 * 实际执行时由 {@link resetDatabase} 重新枚举，预览文本不参与执行。</p>
 *
 * @param {Object} config 连接配置
 * @param {{databases?:string[], revoke?:boolean}} [opts]
 */
async function previewReset(config, opts) {
  const databases = normalizeDatabases(opts && opts.databases);
  if (!databases.length) { throw i18nError('main.resetNoDb'); }
  const revoke = !opts || opts.revoke !== false;

  const conn = await openConnection(config);
  try {
    return await collectResetPlan(conn, databases, revoke, config.user);
  } finally {
    // 只读结果已确定，关闭失败不改变预览内容；连接随 socket 超时释放
    try { await conn.end(); } catch (err) { /* 忽略关闭异常 */ }
  }
}

/**
 * 导入前删除所选数据库并收回其授权。
 *
 * <p>数据来源与语句生成见 {@link collectResetPlan}；执行顺序为按 items 顺序逐条执行
 * 「每个库先逐条 REVOKE、再 DROP DATABASE」。日志按真实执行发生顺序通过 {@code onLog}
 * 实时回调：先输出脚本开始汇总，再逐条输出成功执行的 REVOKE 语句与 DROP 语句（DROP 失败也先输出
 * error 级 SQL 日志再终止）；返回值 {@code warnings} 收集全部告警与错误项——传入
 * {@code onLog} 时这些告警/错误已实时推送过，调用方不应再遍历 warnings 打印；
 * 未传 {@code onLog} 时由调用方自行遍历打印。</p>
 *
 * <p>失败策略：单条 REVOKE 失败计入失败数并立即产出 error 级日志后<b>继续执行后续语句与 DROP</b>
 * （收回权限失败不应把旧库数据留下来混进新数据，但必须让调用方看到明确失败而非成功汇总）；
 * 任一 DROP 失败则抛错终止导入——库没删掉就继续导入会把新数据混进旧库。</p>
 *
 * <p>若所选库包含本次导入目标，删除后由 {@link createImportConnection} 重新创建；
 * 因此调用方必须在建立导入连接之前执行本函数。</p>
 *
 * @param {Object} config 连接配置
 * @param {{databases?:string[], revoke?:boolean, onLog?:Function}} [opts]
 *   {@code onLog} 接收 {@code {level:string, key:string, params:Object}}，可选；未传时不回调
 * @returns {Promise<{databases:string[], skipped:string[], dropped:number, revokedDb:number, revokedTable:number, revokeFailed:number, droppedNames:string[], grantees:Array, tableGrants:Array, warnings:Array}>}
 */
async function resetDatabase(config, opts) {
  const databases = normalizeDatabases(opts && opts.databases);
  if (!databases.length) { throw i18nError('main.resetNoDb'); }
  const revoke = !opts || opts.revoke !== false;
  const onLog = opts && typeof opts.onLog === 'function' ? opts.onLog : null;

  const conn = await openConnection(config);
  try {
    const plan = await collectResetPlan(conn, databases, revoke, config.user);
    const droppedCount = plan.items.filter((item) => item.type === 'drop').length;
    if (onLog) {
      onLog({
        level: 'info',
        key: 'main.resetScriptStart',
        params: { n: plan.statements.length, grants: plan.statements.length - droppedCount, drops: droppedCount }
      });
    }
    const warnings = [];
    let dropped = 0;
    let revokedDb = 0;
    let revokedTable = 0;
    let revokeFailed = 0;
    const droppedNames = [];

    const emit = (level, key, params) => {
      warnings.push({ key, params });
      if (onLog) {
        onLog({ level, key, params });
      }
    };

    // 计划阶段产生的前置告警（授权账号记录格式无法识别、授权元数据读取失败、当前连接账号也在收回名单）在执行前如实推送一次
    plan.warnings.forEach((item) => {
      emit('warn', item.key, item.params);
    });

    // 不存在已跳过的库属于普通信息，不计入 warnings；合并成一条按顺序告知，避免逐库刷屏
    if (onLog && plan.skipped.length) {
      onLog({
        level: 'info',
        key: 'main.resetSkipped',
        params: { names: plan.skipped.join('，') }
      });
    }

    for (let i = 0; i < plan.statements.length; i++) {
      const statement = plan.statements[i];
      const item = plan.items[i] || { type: 'other', db: '' };

      try {
        await conn.query(statement);
        if (item.type === 'dbGrant') {
          revokedDb += 1;
          if (onLog) {
            onLog({ level: 'ok', key: 'main.resetRevokeOk', params: { sql: statement } });
          }
        } else if (item.type === 'tableGrant') {
          revokedTable += 1;
          if (onLog) {
            onLog({ level: 'ok', key: 'main.resetRevokeOk', params: { sql: statement } });
          }
        } else if (item.type === 'drop') {
          dropped += 1;
          droppedNames.push(item.db);
          if (onLog) {
            onLog({ level: 'ok', key: 'main.resetDbDropped', params: { db: item.db, sql: statement } });
          }
        }
      } catch (err) {
        if (item.type === 'drop') {
          // 库没删掉就继续导入，会让新数据写进旧库；先输出带 SQL 的错误日志便于定位，再整体失败
          if (onLog) {
            onLog({
              level: 'error',
              key: 'main.resetDropFailed',
              params: { db: item.db, sql: statement, msg: err.message }
            });
          }
          throw err;
        }
        // REVOKE 失败分支：原因取 err.message，关键上下文为失败语句 SQL 与所属库 db，
        // 走向为「跳过本条收回、继续执行后续语句与 DROP」，并计入失败数让汇总与日志如实体现未收净
        revokeFailed += 1;
        emit('error', 'main.resetRevokeFailed', { db: item.db, sql: statement, msg: err.message });
      }
    }

    return {
      databases: plan.databases,
      skipped: plan.skipped,
      dropped,
      revokedDb,
      revokedTable,
      revokeFailed,
      droppedNames,
      grantees: plan.grantees,
      tableGrants: plan.tableGrants,
      warnings
    };
  } finally {
    try { await conn.end(); } catch (err) { /* 删除结果已确定，关闭失败不改变结果 */ }
  }
}

/**
 * 导入结束后执行用户自定义 SQL。
 *
 * <p>数据来源：第三步填写并经用户确认的语句原文；处理：用独立连接按分号拆成
 * 逐条语句执行（拆分复用 {@link splitStatements}，忽略字符串与注释中的分号），
 * 执行前切到目标库；结果去向：返回执行的语句数与失败信息，并由 {@code hooks.onStatement}
 * 把每条语句的成功/失败与结果实时交给调用方写入日志。</p>
 *
 * <p>连接保持自动提交（不复用导入连接的 autocommit=0）：脚本按分号顺序逐条生效，
 * 中途失败即停止并抛出原始错误，已执行的语句不会回滚，调用方必须在日志里明确这一点。</p>
 *
 * @param {Object} config 连接配置
 * @param {string} database 目标库
 * @param {string} script 用户脚本
 * @param {{onStatement?:Function}} [hooks] {@code onStatement} 每条语句完成后回调
 *   {@code {index:number, sql:string, ok:boolean, result?:*, error?:Error}}
 * @returns {Promise<{statements:number}>}
 */
async function runPostScript(config, database, script, hooks) {
  const dbName = String(database || '').trim();
  const text = String(script || '').trim();
  if (!dbName) { throw i18nError('main.dbEmpty'); }
  if (!text) { return { statements: 0 }; }

  const statements = splitStatements(text);
  const onStatement = hooks && typeof hooks.onStatement === 'function' ? hooks.onStatement : null;
  const conn = await openConnection(config, { multipleStatements: true });
  try {
    await conn.query('USE ' + quoteId(dbName));
    for (let i = 0; i < statements.length; i += 1) {
      const statement = statements[i];
      try {
        const [result] = await conn.query(statement);
        if (onStatement) {
          onStatement({ index: i, sql: statement, ok: true, result });
        }
      } catch (err) {
        if (onStatement) {
          onStatement({ index: i, sql: statement, ok: false, error: err });
        }
        throw err;
      }
    }
    return { statements: statements.length };
  } finally {
    try { await conn.end(); } catch (err) { /* 执行结果已确定，关闭失败不改变结果 */ }
  }
}

module.exports = {
  openConnection,
  probeServer,
  probeSplitSafeTables,
  createImportConnection,
  applyAggressive,
  restoreGlobals,
  listSchemas,
  previewReset,
  resetDatabase,
  runPostScript,
  quoteId
};