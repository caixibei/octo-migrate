/**
 * 自定义 SQL 脚本的静态检查。
 *
 * <p>数据来源：第三步填写的脚本原文；处理：先抹掉注释与引号内容再找客户端命令行与
 * USE 语句，行号按原文本计算；结果去向：命中时由调用方阻止导入并提示行号。</p>
 *
 * <p>目的不是校验 SQL 语法，而是拦住两类必然误用：把 mysql 命令行当 SQL 提交
 * （服务端报 1064，后面的语句一条都不会执行），以及用 USE 把脚本作用到导入目标之外
 * ——工具在执行脚本前已经切到目标库，USE 只会静默改库。</p>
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

module.exports = { checkScript, stripLiterals };