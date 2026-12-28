/**
 * 导入环境的配置差异检查。
 *
 * <p>数据来源：dump 头部记录的源实例版本、扫描阶段统计的「仅大小写不同」表名，
 * 以及目标实例探测到的 GLOBAL 配置；处理：逐项比对并给出日志级别；
 * 结果去向：导入开始时写入运行日志。</p>
 *
 * <p>源实例的 sql_mode、大小写规则、时区都不在 dump 里，无法做双向比对。
 * 这里只把目标端会改变运行结果的配置摆出来，避免把「导入成功但应用 SQL 报错」
 * 误判成工具缺陷——例如目标启用 ONLY_FULL_GROUP_BY 而源库没有。</p>
 *
 * <p>纯函数：不连接数据库、不修改任何状态，也不阻断导入。</p>
 *
 * @param {{version?:string,host?:string,database?:string}} source dump 头部信息
 * @param {{version?:string,settings?:Object}} probe 目标实例探测结果
 * @param {Array<Array<string>>} caseCollisions 仅大小写不同的表名对
 * @returns {Array<{level:string,key:string,params:Object}>}
 */
function checkEnvironment(source, probe, caseCollisions) {
  const notes = [];
  const srcVersion = source && source.version ? String(source.version) : '';
  const dstVersion = probe && probe.version ? String(probe.version) : '';
  const settings = (probe && probe.settings) || {};

  // 版本只比较主次版本：补丁号差异（8.0.35 与 8.0.46）通常不改变 DDL 语义
  if (srcVersion && dstVersion) {
    const sameLine = versionHead(srcVersion) === versionHead(dstVersion);
    notes.push({
      level: sameLine ? 'info' : 'warn',
      key: sameLine ? 'env.version' : 'env.versionMismatch',
      params: { src: srcVersion, dst: dstVersion }
    });
  }

  const modes = String(settings.sqlMode || '').toUpperCase();
  if (modes.indexOf('ONLY_FULL_GROUP_BY') >= 0) {
    notes.push({ level: 'warn', key: 'env.onlyFullGroupBy', params: {} });
  }
  if (modes && modes.indexOf('STRICT_TRANS_TABLES') < 0) {
    // 非严格模式会把超长/越界值静默截断，行数校验发现不了这类数据变形
    notes.push({ level: 'warn', key: 'env.noStrict', params: {} });
  }

  if (settings.lowerCaseTableNames !== undefined && settings.lowerCaseTableNames !== '') {
    notes.push({
      level: 'info',
      key: 'env.lowerCase',
      params: { v: settings.lowerCaseTableNames }
    });
    const lowerCaseMode = settings.lowerCaseTableNames !== '0';
    if (lowerCaseMode && Array.isArray(caseCollisions) && caseCollisions.length) {
      const list = caseCollisions.slice(0, 5).map((pair) => pair.join(' / ')).join('，');
      notes.push({
        level: 'warn',
        key: 'env.caseCollision',
        params: { n: caseCollisions.length, list }
      });
    }
  }

  if (settings.timeZone || settings.collationServer) {
    notes.push({
      level: 'info',
      key: 'env.runtime',
      params: { tz: settings.timeZone, collation: settings.collationServer }
    });
  }

  return notes;
}

// 导入吞吐体检的判定阈值。口径与 why 文案一一对应：
// bufferPool < 1GB、redo < 512MB、io_capacity < 1000 时，导入期间的写入会在
// InnoDB 内部排队（redo 写满、刷脏带宽不足），并发 worker 越多排队越明显。
const HEALTH = {
  minBufferPool: 1024 * 1024 * 1024,
  minRedo: 512 * 1024 * 1024,
  minIoCapacity: 1000
};

/**
 * 目标实例的导入吞吐体检（只读、不阻断）。
 *
 * <p>业务目的：把「导入慢」从客户端参数问题变成实例配置问题摆在用户面前。
 * 客户端解析 7.9GB dump 只需约 25 秒，其余耗时都在等 InnoDB 落盘；
 * 缓冲池、redo 容量与 io_capacity 三项不达标时，加更多 worker 只会加重排队。</p>
 *
 * <p>数据来源：{@link probeServer} 读到的 caps.bufferPoolBytes / redoLogCapacity /
 * ioCapacity / logBin；处理：逐项比对阈值，未达标的项产出一条 warn 及建议值；
 * 结果去向：导入日志（不阻断导入，改配置需要用户重启实例）。</p>
 *
 * @param {{caps?:Object, aggressive?:Array}} probe 目标实例探测结果
 * @returns {Array<{level:string,key:string,params:Object}>}
 */
function checkImportHealth(probe) {
  const notes = [];
  const caps = (probe && probe.caps) || {};

  const bufferPool = Number(caps.bufferPoolBytes) || 0;
  if (bufferPool && bufferPool < HEALTH.minBufferPool) {
    notes.push({
      level: 'warn',
      key: 'env.healthBufferPool',
      params: { cur: formatMB(bufferPool), rec: '6G–8G' }
    });
  }

  const redo = Number(caps.redoLogCapacity) || 0;
  if (redo && redo < HEALTH.minRedo) {
    notes.push({
      level: 'warn',
      key: 'env.healthRedo',
      params: { cur: formatMB(redo), rec: '2G' }
    });
  }

  const io = Number(caps.ioCapacity) || 0;
  if (io && io < HEALTH.minIoCapacity) {
    notes.push({
      level: 'warn',
      key: 'env.healthIo',
      params: { cur: String(io), rec: '2000 / 8000' }
    });
  }

  // binlog 开启时每次提交多一次 fsync；这不是错误配置，只提示可用开关省掉
  if (String(caps.logBin || '').toUpperCase() === 'ON') {
    notes.push({ level: 'info', key: 'env.healthBinlog', params: {} });
  }

  if (!notes.length) {
    notes.push({ level: 'info', key: 'env.healthOk', params: {} });
  }
  return notes;
}

function formatMB(bytes) {
  const mb = Number(bytes) / (1024 * 1024);
  return mb >= 1024 ? (mb / 1024).toFixed(0) + ' GB' : Math.round(mb) + ' MB';
}

/**
 * 取主次版本号：`8.0.35` 与 `8.0.46` 都归为 `8.0`。
 */
function versionHead(version) {
  const match = String(version || '').match(/^(\d+)\.(\d+)/);
  return match ? match[1] + '.' + match[2] : '';
}

module.exports = { checkEnvironment, checkImportHealth };