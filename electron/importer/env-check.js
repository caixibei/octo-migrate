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

/**
 * 取主次版本号：`8.0.35` 与 `8.0.46` 都归为 `8.0`。
 */
function versionHead(version) {
  const match = String(version || '').match(/^(\d+)\.(\d+)/);
  return match ? match[1] + '.' + match[2] : '';
}

module.exports = { checkEnvironment };