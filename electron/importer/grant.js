const mysql = require('mysql2');

// 三组预设权限：开发/测试覆盖手工清库与补数据，生产给导入所需权限并保留 UPDATE 防御
// LOCK TABLES 用于 dump 中可能出现的 LOCK TABLES 语句，ROUTINE 用于带存储过程/函数的 dump
const PERMISSIONS_DEV = [
  'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'CREATE TEMPORARY TABLES',
  'DROP', 'INDEX', 'ALTER', 'CREATE VIEW', 'SHOW VIEW', 'TRIGGER', 'REFERENCES',
  'EXECUTE', 'LOCK TABLES', 'CREATE ROUTINE', 'ALTER ROUTINE', 'EVENT'
];
// 生产分两类账号：运维账号负责导入与结构变更（需要 DDL），业务系统账号只在运行期读写数据
const PERMISSIONS_PROD_OPS = [
  'SELECT', 'INSERT', 'UPDATE', 'CREATE', 'DROP', 'INDEX', 'ALTER',
  'CREATE VIEW', 'SHOW VIEW', 'TRIGGER', 'REFERENCES', 'EXECUTE',
  'LOCK TABLES', 'CREATE ROUTINE', 'ALTER ROUTINE', 'EVENT'
];
const PERMISSIONS_PROD_APP = [
  'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'EXECUTE'
];

const PRESETS = {
  dev: PERMISSIONS_DEV,
  test: PERMISSIONS_DEV,
  prodOps: PERMISSIONS_PROD_OPS,
  prodApp: PERMISSIONS_PROD_APP,
  // 旧配置里保存的 prod 视为运维导入方案
  prod: PERMISSIONS_PROD_OPS
};

// 权限全集：渲染层可基于预设逐项取消，白名单过滤保证只能出现已知权限
const ALL_PERMISSIONS = PERMISSIONS_DEV.slice();

// 账号名限定安全字符，避免拼接 DCL 时被注入
const USER_RE = /^[A-Za-z0-9_.-]{1,32}$/;
// 主机允许 localhost、%（通配）、IPv4 与域名
const HOST_RE = /^(localhost|%|(?:\d{1,3}\.){3}\d{1,3}|[A-Za-z0-9][A-Za-z0-9.-]{0,252})$/;

function authError(key, params) {
  const err = new Error(key);
  err.i18nKey = key;
  if (params) { err.params = params; }
  return err;
}

/**
 * 生成创建账号与授权的 DDL/DCL 语句。
 *
 * <p>数据来源：第三步表单里的用户名、主机、密码、目标库与权限方案；
 * 处理：用户名与主机先做白名单校验，密码用 {@code mysql.escape} 转义，
 * 目标库用反引号转义；结果去向：预览展示与实际执行共用同一结果，避免预览与执行不一致。</p>
 *
 * <p>只生成语句，不连接数据库、不执行；实际执行由 import:start 在建库后完成。</p>
 *
 * @param {{user:string,host:string,password:string,database:string,preset:string,permissions?:string[],includeCreate?:boolean}} input
 * <p>{@code includeCreate} 为 false 时只生成 GRANT（授权已有账号），此时不要求密码。</p>
 * @returns {{statements:string[],permissions:string[],preset:string,hosts:string[]}}
 */
function buildGrantSql(input) {
  const user = String(input.user || '').trim();
  const password = String(input.password || '');
  const database = String(input.database || '').trim();
  const preset = PRESETS[input.preset] ? input.preset : 'dev';
  // 授权已有账号时只需要 GRANT：跳过建号语句，也不再要求密码
  const includeCreate = input.includeCreate !== false;

  // 同一个用户名可以按多个来源主机分别建账号，与 MySQL 的 'user'@'host' 模型一致
  const rawHosts = Array.isArray(input.hosts)
    ? input.hosts
    : (input.host ? String(input.host).split(',') : []);
  const hosts = [];
  rawHosts.forEach((item) => {
    const host = String(item || '').trim();
    if (host && hosts.indexOf(host) < 0) { hosts.push(host); }
  });

  if (!user) { throw authError('auth.needUser'); }
  if (!USER_RE.test(user)) { throw authError('auth.badUser'); }
  if (!hosts.length) { throw authError('auth.needHost'); }
  hosts.forEach((host) => {
    if (!HOST_RE.test(host)) { throw authError('auth.badHost', { host }); }
  });
  if (includeCreate && !password) { throw authError('auth.needPassword'); }
  if (!database) { throw authError('auth.needDb'); }

  // 渲染层可基于场景预设逐项勾选/取消：传入集合按白名单过滤并保持固定顺序，
  // 未传（旧配置）时回落到场景预设；传了空数组说明用户取消了全部权限，直接拒绝生成空 GRANT
  const requested = Array.isArray(input.permissions)
    ? ALL_PERMISSIONS.filter((item) => input.permissions.indexOf(item) >= 0)
    : PRESETS[preset];
  if (!requested.length) { throw authError('auth.needPermission'); }
  const permissions = requested;
  const db = '`' + database.replace(/`/g, '``') + '`';
  const statements = [];
  hosts.forEach((host) => {
    const account = "'" + user + "'@'" + host + "'";
    if (includeCreate) {
      statements.push('CREATE USER IF NOT EXISTS ' + account + ' IDENTIFIED BY ' + mysql.escape(password));
    }
    // GRANT 在 MySQL 5.7/8.0 即时生效，不执行 FLUSH PRIVILEGES，避免额外依赖 RELOAD 权限
    statements.push('GRANT ' + permissions.join(', ') + ' ON ' + db + '.* TO ' + account);
  });

  return {
    preset,
    permissions: permissions.slice(),
    hosts,
    statements
  };
}

module.exports = { buildGrantSql, PRESETS, ALL_PERMISSIONS };