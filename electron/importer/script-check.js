/**
 * 自定义 SQL 脚本的静态检查与语句拆分。
 *
 * <p>数据来源：第三步填写的脚本原文；处理：先抹掉注释与引号内容再找客户端命令行与
 * USE 语句，行号按原文本计算；结果去向：命中时由调用方阻止导入并提示行号。</p>
 *
 * <p>目的不是校验 SQL 语法，而是拦住两类必然误用：把 mysql 命令行当 SQL 提交
 * （服务端报 1064，后面的语句一条都不会执行），以及用 USE 把脚本作用到导入目标之外
 * ——工具在执行脚本前已经切到目标库，USE 只会静默改库。</p>
 *
 * <p>另提供 {@link splitStatements} 供自定义脚本逐条执行与逐条输出日志。</p>
 *
 * <p>纯函数：不连接数据库、不修改任何状态。</p>
 */

// 客户端命令：只有命令行工具认识，服务端一律当语法错误
const CLIENT_COMMANDS = [
  { code: 'mysql', re: /^\s*mysql(?:\s|$)/i },
  { code: 'delimiter', re: /^\s*delimiter(?:\s|$)/i }
];

/**
 * 把注释与引号内容替换成等长空白（保留换行），使后续匹配的行号与原文本一致。
 *
 * <p>处理顺序：块注释 → 引号内容（'' / "" / ``）→ 行注释。
 * 先抹引号再抹行注释，避免字符串里的 {@code --} 把同一行后半句吞掉。</p>
 */
function stripLiterals(text) {
  const blank = (match) => match.replace(/[^\n]/g, ' ');
  return String(text || '')
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/'(?:[^'\\]|\\.|'')*'/g, blank)
    .replace(/"(?:[^"\\]|\\.|"")*"/g, blank)
    .replace(/`(?:[^`]|``)*`/g, blank)
    .replace(/--[^\n]*/g, blank)
    .replace(/#[^\n]*/g, blank);
}

/**
 * 在文本中按行查找首个命中，返回 1 起的行号；未命中返回 0。
 */
function findLine(text, regex) {
  const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    if (regex.test(lines[i])) {
      return i + 1;
    }
  }
  return 0;
}

/**
 * 检查脚本是否包含客户端命令或 USE 语句。
 *
 * @param {string} script 脚本原文
 * @returns {{ok:boolean, code?:string, line?:number}} 命中时 code 为
 *   mysql / delimiter / use，line 为 1 起的行号
 */
function checkScript(script) {
  const text = String(script || '');
  if (!text.trim()) {
    return { ok: true };
  }

  const stripped = stripLiterals(text);
  for (const command of CLIENT_COMMANDS) {
    const line = findLine(stripped, command.re);
    if (line) {
      return { ok: false, code: command.code, line };
    }
  }

  // 语句开头或分号之后的 USE；字符串与注释已抹成空白，不会误伤参数值
  const useLine = findLine(stripped, /(^|[;\s])use\s+/i);
  if (useLine) {
    return { ok: false, code: 'use', line: useLine };
  }

  return { ok: true };
}

/**
 * 判断一段语句是否包含可执行内容（忽略空白与注释）。
 *
 * <p>MySQL 条件注释（以 {@code /*!} 开头的块注释）会被服务端执行，
 * 即使其余部分只有注释也保留该片段。</p>
 */
function hasExecutableContent(chunk) {
  let i = 0;
  const len = chunk.length;
  while (i < len) {
    const ch = chunk[i];
    const next = chunk[i + 1];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { i += 1; continue; }
    if (ch === '-' && next === '-' && (i + 2 >= len || /\s/.test(chunk[i + 2]))) {
      const nl = chunk.indexOf('\n', i + 2);
      if (nl < 0) { break; }
      i = nl + 1;
      continue;
    }
    if (ch === '#') {
      const nl = chunk.indexOf('\n', i + 1);
      if (nl < 0) { break; }
      i = nl + 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      if (chunk[i + 2] === '!') { return true; }
      const end = chunk.indexOf('*/', i + 2);
      if (end < 0) { break; }
      i = end + 2;
      continue;
    }
    return true;
  }
  return false;
}

/**
 * 按分号把 SQL 脚本切成逐条语句，忽略字符串、反引号与注释内部的分号。
 *
 * <p>数据来源：自定义脚本原文；处理：按引号/反引号/行注释/块注释状态扫描，
 * 仅在最外层分号处切分，并丢掉纯空白或纯注释片段；结果去向：由
 * {@link runPostScript} 逐条执行并逐条输出日志。</p>
 *
 * @param {string} script 脚本原文
 * @returns {string[]} 按原文顺序排列的非空语句（不含末尾分号）
 */
function splitStatements(script) {
  const text = String(script || '');
  const statements = [];
  let start = 0;
  let quote = '';
  let inLineComment = false;
  let inBlockComment = false;

  const push = (end) => {
    const stmt = text.slice(start, end).trim();
    if (stmt && hasExecutableContent(stmt)) { statements.push(stmt); }
    start = end + 1;
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inLineComment) {
      if (ch === '\n') { inLineComment = false; }
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') { inBlockComment = false; i += 1; }
      continue;
    }
    if (quote) {
      if (quote !== '`' && ch === '\\') { i += 1; continue; }
      if (ch === quote) {
        if (next === quote) { i += 1; continue; }
        quote = '';
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '-' && next === '-' && (text[i + 2] === undefined || /\s/.test(text[i + 2]))) {
      inLineComment = true; i += 1; continue;
    }
    if (ch === '#') { inLineComment = true; continue; }
    if (ch === '/' && next === '*') { inBlockComment = true; i += 1; continue; }
    if (ch === ';') { push(i); }
  }
  const tail = text.slice(start).trim();
  if (tail && hasExecutableContent(tail)) { statements.push(tail); }
  return statements;
}

module.exports = { checkScript, stripLiterals, splitStatements };