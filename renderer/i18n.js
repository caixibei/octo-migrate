(function () {
  var api = window.api;
  var dict = {};
  var locale = 'zh';

  function init() {
    if (api && api.getMessages) {
      try {
        locale = api.getLocale() || 'zh';
        dict = api.getMessages() || {};
      } catch (err) {
        dict = {};
      }
    }
  }

  /**
   * 取当前语言文案并替换 `{name}` 占位符；缺失键返回键名，便于发现漏翻。
   */
  function t(key, params) {
    var text = dict[key];
    if (typeof text !== 'string') {
      text = key;
    }
    if (params) {
      Object.keys(params).forEach(function (name) {
        text = text.split('{' + name + '}').join(String(params[name]));
      });
    }
    return text;
  }

  /**
   * 把 `data-i18n` 与 `data-i18n-placeholder` 标注的静态文案替换为当前语言。
   */
  function applyStatic(root) {
    var scope = root || document;
    var nodes = scope.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = t(nodes[i].getAttribute('data-i18n'));
    }
    var placeholders = scope.querySelectorAll('[data-i18n-placeholder]');
    for (var j = 0; j < placeholders.length; j++) {
      placeholders[j].setAttribute('placeholder', t(placeholders[j].getAttribute('data-i18n-placeholder')));
    }
    // 图标按钮没有可见文本，title 作为悬停标签单独翻译
    var titled = scope.querySelectorAll('[data-i18n-title]');
    for (var k = 0; k < titled.length; k++) {
      titled[k].setAttribute('title', t(titled[k].getAttribute('data-i18n-title')));
    }
  }

  function setMessages(nextLocale, messages) {
    locale = nextLocale;
    dict = messages || {};
  }

  init();

  window.i18n = {
    t: t,
    applyStatic: applyStatic,
    setMessages: setMessages,
    getLocale: function () { return locale; }
  };
})();