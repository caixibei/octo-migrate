const zh = require('./locales/zh.json');
const en = require('./locales/en.json');

const dictionaries = { zh, en };
let current = 'zh';

/**
 * 把任意 locale 归一为 zh 或 en。
 *
 * <p>系统 locale 可能是 zh-CN、en-US 等；无法识别的一律回退到英文。</p>
 */
function normalize(locale) {
  return String(locale || '').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
}

function setLocale(locale) {
  current = normalize(locale);
  return current;
}

function getLocale() {
  return current;
}

/**
 * 取当前语言的文案并替换占位符。
 *
 * <p>占位符格式 `{name}`；缺失的键直接返回键名，便于发现漏翻。</p>
 */
function t(key, params) {
  let text = dictionaries[current][key];
  if (typeof text !== 'string') {
    text = key;
  }
  if (params) {
    Object.keys(params).forEach((name) => {
      text = text.split('{' + name + '}').join(String(params[name]));
    });
  }
  return text;
}

function messages() {
  return dictionaries[current];
}

module.exports = { setLocale, getLocale, t, messages, normalize };