(function () {
  var api = window.api || null;
  var t = window.i18n ? window.i18n.t : function (key) { return key; };
  // 场景预设来自主进程 grant.js，渲染层不再另存一份权限表
  var authPresets = (api && api.authPresets) ? api.authPresets() : {};

  var pickBtn = document.getElementById('dropEmpty');
  var fileRow = document.getElementById('fileRow');
  var repick = document.getElementById('repick');
  var fiName = document.getElementById('fiName');
  var fiMeta = document.getElementById('fiMeta');
  var scanStateEl = document.getElementById('scanState');
  var tableToolbar = document.getElementById('tableToolbar');
  var tableSearch = document.getElementById('tableSearch');
  var selectAll = document.getElementById('selectAll');
  var invertBtn = document.getElementById('invertBtn');
  var selCount = document.getElementById('selCount');
  var tableWrap = document.getElementById('tableWrap');
  var tableBody = document.getElementById('tableBody');

  var hostEl = document.getElementById('host');
  var portEl = document.getElementById('port');
  var userEl = document.getElementById('user');
  var passwordEl = document.getElementById('password');
  var databaseEl = document.getElementById('database');
  var probeBtn = document.getElementById('probeBtn');
  var probeBox = document.getElementById('probeBox');

  var workerSel = document.getElementById('workerSel');
  var commitSel = document.getElementById('commitSel');
  var splitSel = document.getElementById('splitSel');
  var verifyChk = document.getElementById('verifyChk');
  // 详细日志开关已迁入全局设置弹窗（settingsModal 内 detailLogSwitch）
  // 逐项独立的激进开关：容器内每个 <input class="aggr-item"> 对应一个实例级参数项
  var aggrBox = document.getElementById('aggrBox');
  var aggrHint = document.getElementById('aggrHint');
  var aggrTable = document.getElementById('aggrTable');
  var aggrAuth = document.getElementById('aggrAuth');
  // 逐项独立开关的勾选集合（item id 数组）；只在探测后渲染开关、保存时写回配置
  var aggrSelection = [];
  // 旧版本配置只有 aggressive=true 时，等探测结果回来再展开为全选可用项
  var aggrLegacyAll = false;
  var resetEnable = document.getElementById('resetEnable');
  var resetBox = document.getElementById('resetBox');
  var resetLoadBtn = document.getElementById('resetLoad');
  var resetRevoke = document.getElementById('resetRevoke');
  var resetPreviewBtn = document.getElementById('resetPreview');
  var resetSchemasEl = document.getElementById('resetSchemas');
  var resetCount = document.getElementById('resetCount');
  var resetSql = document.getElementById('resetSql');
  var resetConfirm = document.getElementById('resetConfirm');
  var scriptEnable = document.getElementById('scriptEnable');
  var scriptBox = document.getElementById('scriptBox');
  var scriptText = document.getElementById('scriptText');
  var scriptRemember = document.getElementById('scriptRemember');
  var scriptConfirm = document.getElementById('scriptConfirm');
  var scriptError = document.getElementById('scriptError');
  var authEnable = document.getElementById('authEnable');
  var authBox = document.getElementById('authBox');
  var authListEl = document.getElementById('authList');
  var authAddBtn = document.getElementById('authAdd');
  var authPerms = document.getElementById('authPerms');
  var authSql = document.getElementById('authSql');
  var authConfirm = document.getElementById('authConfirm');
  var authProdHint = document.getElementById('authProdHint');
  var grantEnable = document.getElementById('grantEnable');
  var grantBox = document.getElementById('grantBox');
  var grantQueryBtn = document.getElementById('grantQuery');
  var grantPresetSel = document.getElementById('grantPreset');
  var grantSearchEl = document.getElementById('grantSearch');
  var grantUsersEl = document.getElementById('grantUsers');
  var grantPerms = document.getElementById('grantPerms');
  var grantSql = document.getElementById('grantSql');
  var grantConfirm = document.getElementById('grantConfirm');
  var summaryEl = document.getElementById('summary');
  var optNote = document.getElementById('optNote');

  var pctEl = document.getElementById('pct');
  var bigFill = document.getElementById('bigFill');
  var statSize = document.getElementById('statSize');
  var statTables = document.getElementById('statTables');
  var statInserts = document.getElementById('statInserts');
  var statState = document.getElementById('statState');
  var statVerify = document.getElementById('statVerify');
  var verifyBox = document.getElementById('verifyBox');
  var verifySummary = document.getElementById('verifySummary');
  var verifyList = document.getElementById('verifyList');
  var workersEl = document.getElementById('workers');
  var logEl = document.getElementById('log');

  var prevBtn = document.getElementById('prevBtn');
  var nextBtn = document.getElementById('nextBtn');
  var stopBtn = document.getElementById('stopBtn');
  var closeBtn = document.getElementById('closeBtn');
  var footNote = document.getElementById('footNote');
  var stepButtons = document.querySelectorAll('.step');
  var panes = document.querySelectorAll('.pane');
  var repoBtn = document.getElementById('repoBtn');
  var settingsBtn = document.getElementById('settingsBtn');
  var settingsModal = document.getElementById('settingsModal');
  var settingsClose = document.getElementById('settingsClose');
  var themeSeg = document.getElementById('themeSeg');
  var langSeg = document.getElementById('langSeg');
  var uiFontSel = document.getElementById('uiFontSel');
  var uiSizeSel = document.getElementById('uiSizeSel');
  var codeFontSel = document.getElementById('codeFontSel');
  var codeSizeSel = document.getElementById('codeSizeSel');
  var detailLogSwitch = document.getElementById('detailLogSwitch');
  var advancedSwitch = document.getElementById('advancedSwitch');
  var aggrOffNote = document.getElementById('aggrOffNote');
  var aggrOpenSettings = document.getElementById('aggrOpenSettings');
  var aboutBtn = document.getElementById('aboutBtn');
  var aboutModal = document.getElementById('aboutModal');
  var aboutClose = document.getElementById('aboutClose');
  var aboutName = document.getElementById('aboutName');
  var aboutDesc = document.getElementById('aboutDesc');
  var aboutRepo = document.getElementById('aboutRepo');
  var aboutReleases = document.getElementById('aboutReleases');
  var aboutLicense = document.getElementById('aboutLicense');
  var aboutEnv = document.getElementById('aboutEnv');
  var updateCheck = document.getElementById('updateCheck');
  var updateStatus = document.getElementById('updateStatus');
  var appLicenseText = document.getElementById('appLicenseText');
  var licenseText = document.getElementById('licenseText');

  // SQL 输入用内置的 CodeMirror 5（renderer/vendor 下随包分发，无外部依赖）：
  // 第三方资源缺失或初始化失败时退回原生 textarea，下方读写统一走
  // scriptValue / setScriptValue，两种形态行为一致
  var scriptEditor = null;
  if (window.CodeMirror) {
    try {
      scriptEditor = window.CodeMirror.fromTextArea(scriptText, {
        mode: 'text/x-mysql',
        lineNumbers: true,
        lineWrapping: true,
        indentUnit: 2,
        tabSize: 2,
        viewportMargin: Infinity
      });
    } catch (err) {
      scriptEditor = null;
      log(t('log.editorFallback', { msg: err.message }), 'warn');
    }
  }

  /**
   * 读脚本内容：编辑器存在时以编辑器为准，否则读原生 textarea。
   */
  function scriptValue() {
    return scriptEditor ? scriptEditor.getValue() : scriptText.value;
  }

  /**
   * 写脚本内容：主进程回填「记住的脚本」时走这里，保证两种形态一致。
   */
  function setScriptValue(value) {
    var text = typeof value === 'string' ? value : '';
    if (scriptEditor) { scriptEditor.setValue(text); scheduleScriptEditorHeight(); }
    else { scriptText.value = text; }
  }

  // 脚本编辑器高度随内容自适应：上下限写在 style.css 的 .script-box .CodeMirror（固定 12~20 行），
  // 20 行以内 SQL 在框内整段展开，超过 20 行由编辑器自身滚动承接
  var scriptHeightFrame = 0;
  var scriptHeightTimer = 0;

  /**
   * 同步脚本编辑器高度：按已渲染内容（含自动折行）计算，并限制在 CSS 的最小/最大高度之间。
   */
  function syncScriptEditorHeight() {
    if (!scriptEditor || scriptBox.offsetParent === null) { return; }
    var wrapper = scriptEditor.getWrapperElement();
    var style = window.getComputedStyle(wrapper);
    var lines = wrapper.querySelector('.CodeMirror-lines');
    if (!lines) { return; }
    // CodeMirror 以 viewportMargin: Infinity 渲染全部行，行容器高度即完整 SQL 的渲染高度
    var chrome = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0)
      + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
    var minHeight = parseFloat(style.minHeight) || 0;
    var maxHeight = parseFloat(style.maxHeight) || Infinity;
    var height = Math.max(minHeight, Math.min(maxHeight, Math.ceil(lines.offsetHeight + chrome)));
    // 高度必须写成内联值：height: auto 碰到 max-height 时编辑器会裁切内容且内部滚动失效
    if (parseFloat(wrapper.style.height) !== height) {
      scriptEditor.setSize(null, height);
    }
  }

  /**
   * 合并同一帧内的高度同步请求：change 事件触发时行容器还是旧高度，延后一帧按新内容测量。
   */
  function scheduleScriptEditorHeight() {
    if (scriptHeightFrame) { return; }
    scriptHeightFrame = window.requestAnimationFrame(function () {
      scriptHeightFrame = 0;
      syncScriptEditorHeight();
    });
  }

  /**
   * 字体/字号变化后刷新脚本编辑器的测量缓存。
   *
   * <p>CodeMirror 会缓存字符宽度与行高（cachedTextHeight / cachedCharWidth / 行测量），
   * 只改 CSS 变量不会触发重新测量：文字已按新字号渲染，光标与选区坐标仍按旧字号计算，
   * 光标会出现错位（下一次编辑触发重测后才恢复对齐）。样式变更生效后在这里强制
   * refresh 并重新同步高度；编辑器处于隐藏状态时不测量，等 renderScript / showStep 再刷新。</p>
   */
  function refreshScriptEditorMetrics() {
    if (!scriptEditor || !scriptBox || scriptBox.hidden || scriptBox.offsetParent === null) { return; }
    scriptEditor.refresh();
    scheduleScriptEditorHeight();
  }

  /**
   * 把主进程返回的脚本检查结果翻成当前语言文案（含行号）。
   */
  function scriptBlockText(check) {
    var keys = { mysql: 'script.blockMysql', delimiter: 'script.blockDelimiter', use: 'script.blockUse' };
    return t(keys[check.code] || 'script.blockUnknown', { line: check.line || 0 });
  }

  /**
   * 显示或清除编辑器下方的脚本检查错误。
   */
  function showScriptError(check) {
    if (!check) {
      scriptError.hidden = true;
      scriptError.textContent = '';
      return;
    }
    scriptError.hidden = false;
    scriptError.textContent = scriptBlockText(check);
  }

  var step = 0;
  var scanning = false;
  var importing = false;
  // 导入计时起点与每秒刷新定时器：运行页左下角展示已用时，导入结束后停止
  var importStartedAt = 0;
  var importTimer = null;
  var selectedFile = null;
  var scanResult = null;
  var selectedTables = new Set();
  var visibleTables = [];
  var probed = null;
  var workerState = [];
  var workerTimes = [];
  var lastVerify = null;
  var saveTimer = null;
  var sortKeys = [];
  var recommend = null;
  // 重置预览区当前展示的是语句（true）还是提示文案（false）：切语言时只有提示文案需要重译
  var resetPreviewHasSql = false;
  // 可删除库清单与勾选状态：清单来自目标实例的只读查询，勾选只存在本次会话，
  // 不写配置——库名与环境相关，持久化后误删风险大于便利
  var resetSchemaList = [];
  var resetSelected = {};
  // 删库预览的防抖定时器与请求序号：勾选变化后自动预览，序号用于丢弃过期响应，
  // 避免连续勾选时先发后到的旧结果覆盖当前选择
  var resetPreviewTimer = null;
  var resetPreviewSeq = 0;

  /* ===== 全局设置：外观（主题/字体/字号）与导入行为偏好 ===== */

  /* 界面字号以基准 px 枚举：五个字号变量按标准档比例从基准值推导，
     基准 12.5px = style.css 现值；下拉枚举 11–15px，0.5 步进 */
  var UI_SIZE_BASE_STANDARD = 12.5;
  var UI_SIZE_RATIOS = { xs: 0.92, sm: 0.96, md: 1, base: 1.04, btn: 1.08, lg: 1.2 };
  /* 界面字号枚举档位（px）：与设置下拉选项一一对应 */
  var UI_SIZE_OPTIONS = [11, 11.5, 12, 12.5, 13, 13.5, 14, 15];
  /* 界面字体栈回退段：内置字体置于首位，回退链保持原栈序保证缺字形时降级一致 */
  var SANS_FALLBACK = ', system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif';
  var MONO_FALLBACK = ', "HarmonyOS Sans SC", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  /* 外观偏好默认值：与 style.css 现值一致；旧配置缺项时按默认补齐。
     uiSize 为基准 px 数值字符串（'12.5'），codeSize 为 px 数值字符串（'10'），
     应用时统一加 px 单位 */
  var appearance = {
    theme: 'light',
    uiFont: 'HarmonyOS Sans SC',
    uiSize: '12.5',
    codeFont: 'Anthropic Mono',
    codeSize: '10'
  };
  /* 激进导入参数总开关：独立于逐项勾选集合；advancedOnSet 标记配置里是否存在
     该字段——旧配置（只有 aggrSelected）首次迁移时按「勾选非空」推导一次初值，
     用户显式切换过后以开关为准，勾选集合只存第三步的逐项选择 */
  var advancedOn = false;
  var advancedOnSet = false;
  /* 系统字体枚举缓存：queryLocalFonts 结果按打开弹窗时刷新，避免每次打开重复扫描；
     monospace 检测用 canvas 逐字体测量，结果同样缓存 */
  var systemFonts = null;
  var monospaceFonts = null;
  var fontsLoading = false;
  /* 界面字体下拉的固定内置项：始终置顶，系统字体列表追加在后 */
  var BUILTIN_UI_FONT = 'HarmonyOS Sans SC';
  var BUILTIN_MONO_FONT = 'Anthropic Mono';
  /* 界面字体常见候选：系统字体全量列表可能上千项，置顶这些高频中英文界面字体便于直达 */
  var PREFERRED_UI_FONTS = ['Microsoft YaHei', 'Segoe UI', 'system-ui', 'PingFang SC', 'SimSun', 'SimHei', 'DengXian', 'KaiTi'];
  var PREFERRED_MONO_FONTS = ['Consolas', 'Cascadia Mono', 'Cascadia Code', 'Courier New', 'Sarasa Mono SC', 'JetBrains Mono', 'Source Code Pro', 'Menlo'];

  /**
   * 检测字体是否等宽：用 canvas 分别测量「i」与「W」的宽度，同宽即等宽。
   *
   * <p>检测只在字体加载后进行；测量失败（字体名非法等）按非等宽处理，
   * 不进代码字体下拉。12px 足以区分等宽与比例字体。</p>
   */
  function isMonospace(fontName) {
    try {
      var canvas = document.createElement('canvas');
      var ctx = canvas.getContext('2d');
      var font = '12px "' + fontName + '"';
      ctx.font = font;
      var w1 = ctx.measureText('i').width;
      var w2 = ctx.measureText('W').width;
      var w3 = ctx.measureText('iiiii').width;
      // i 与 W 同宽，且 5 个 i 总宽 = 5 倍单 i 宽，双重校验排除测量毛刺
      return w1 > 0 && w1 === w2 && Math.abs(w3 - w1 * 5) < 0.5;
    } catch (err) {
      return false;
    }
  }

  /**
   * 枚举本机系统字体（queryLocalFonts），并逐个检测等宽属性。
   *
   * <p>需要 local-fonts 权限（主进程已放行）+ 用户激活；失败（权限拒绝、
   * API 缺失）时回退到常见候选名单，设置功能不因枚举失败不可用。
   * 结果缓存到本会话，弹窗反复打开不重复扫描。</p>
   */
  async function loadSystemFonts() {
    if (systemFonts || fontsLoading) { return; }
    if (!window.queryLocalFonts) { applyFontOptions(); return; }
    fontsLoading = true;
    try {
      var fonts = await window.queryLocalFonts();
      // 同一 family 可能有多条（不同 PostScript 名），按 full_name 去重保序
      var seen = {};
      var names = [];
      for (var i = 0; i < fonts.length; i++) {
        var name = fonts[i].full_name || fonts[i].family;
        if (name && !seen[name]) { seen[name] = true; names.push(name); }
      }
      systemFonts = names;
      monospaceFonts = names.filter(isMonospace);
    } catch (err) {
      // 权限被拒或枚举失败：回退常见候选名单，功能不阻断
      systemFonts = null;
      monospaceFonts = null;
    } finally {
      fontsLoading = false;
      applyFontOptions();
    }
  }

  /**
   * 按枚举结果填充界面/代码字体下拉：内置项置顶，其后为高频候选与系统全量列表。
   *
   * <p>代码字体只列等宽子集；枚举失败时回退内置项 + 常见候选（候选须在
   * queryLocalFonts 缺失时仍可用——浏览器会按需回退渲染，选中后生效与否
   * 以系统实际安装为准）。</p>
   */
  function applyFontOptions() {
    if (!uiFontSel || !codeFontSel) { return; }
    var previousUi = appearance.uiFont;
    var previousCode = appearance.codeFont;

    function fill(sel, builtin, preferred, allNames) {
      sel.textContent = '';
      function addOption(value, label) {
        var opt = document.createElement('option');
        opt.value = value;
        opt.textContent = label;
        sel.appendChild(opt);
      }
      addOption(builtin, builtin + (window.i18n.getLocale() === 'zh' ? '（内置）' : ' (built-in)'));
      // 高频候选去重后置于全量列表之前
      var listed = {};
      listed[builtin] = true;
      preferred.forEach(function (name) {
        if (!listed[name] && (!allNames || allNames.indexOf(name) >= 0 || name === 'system-ui')) {
          listed[name] = true;
          addOption(name, name);
        }
      });
      (allNames || []).forEach(function (name) {
        if (!listed[name]) { listed[name] = true; addOption(name, name); }
      });
      // 当前偏好不在列表中（枚举失败或字体已卸载）时补一项保住回显
      var values = Array.prototype.map.call(sel.options, function (o) { return o.value; });
      if (values.indexOf(sel === uiFontSel ? previousUi : previousCode) < 0) {
        addOption(sel === uiFontSel ? previousUi : previousCode,
          sel === uiFontSel ? previousUi : previousCode);
      }
      sel.value = sel === uiFontSel ? previousUi : previousCode;
    }

    fill(uiFontSel, BUILTIN_UI_FONT, PREFERRED_UI_FONTS, systemFonts);
    fill(codeFontSel, BUILTIN_MONO_FONT, PREFERRED_MONO_FONTS, monospaceFonts);
  }

  /**
   * 把外观偏好应用到文档根：主题走 data-theme 属性切换变量面，
   * 字体/字号重写对应 CSS 变量。
   *
   * <p>界面字号：基准 px 值按标准档比例推导五个字号变量（四舍五入到 0.1px）；
   * 代码字号独立于界面字号，直接加 px 单位。旧配置的 'standard' 三档值或
   * 无单位代码字号在此归一化，保证 CSS 变量始终合法。</p>
   */
  function applyAppearance() {
    document.documentElement.setAttribute('data-theme', appearance.theme);
    var root = document.documentElement.style;
    var base = parseFloat(appearance.uiSize);
    if (isNaN(base)) { base = UI_SIZE_BASE_STANDARD; }
    Object.keys(UI_SIZE_RATIOS).forEach(function (key) {
      root.setProperty('--fs-' + key, (Math.round(base * UI_SIZE_RATIOS[key] * 10) / 10) + 'px');
    });
    root.setProperty('--sans', '"' + appearance.uiFont + '"' + SANS_FALLBACK);
    root.setProperty('--mono', '"' + appearance.codeFont + '"' + MONO_FALLBACK);
    var codeSize = parseFloat(appearance.codeSize);
    if (isNaN(codeSize)) { codeSize = 10; }
    root.setProperty('--code-fs', codeSize + 'px');
    // 代码字体/字号变化后 CodeMirror 的测量缓存会失效，必须重测否则光标错位
    refreshScriptEditorMetrics();
  }

  // 内置字体通过 @font-face 异步加载：加载完成后字宽与初始测量不同，重新测量编辑器
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { refreshScriptEditorMetrics(); });
  }

  /**
   * 把设置弹窗各控件的选中态同步为当前偏好（打开弹窗或切语言后调用）。
   */
  function syncSettingsControls() {
    function syncSeg(seg, value) {
      if (!seg) { return; }
      var buttons = seg.querySelectorAll('button');
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].classList.toggle('on', buttons[i].getAttribute('data-v') === value);
      }
    }
    syncSeg(themeSeg, appearance.theme);
    syncSeg(langSeg, window.i18n.getLocale());
    if (uiFontSel) { uiFontSel.value = appearance.uiFont; }
    if (uiSizeSel) { uiSizeSel.value = appearance.uiSize; }
    if (codeFontSel) { codeFontSel.value = appearance.codeFont; }
    if (codeSizeSel) { codeSizeSel.value = appearance.codeSize; }
    // 详细日志开关选中态就是其当前值，无需回填
    // 激进总开关回显独立状态 advancedOn（旧配置只有勾选集合时按勾选非空推导）
    if (advancedSwitch) { advancedSwitch.checked = advancedOn; }
  }

  /**
   * 激进模式是否启用：独立总开关状态；旧配置迁移场景（无开关但有勾选）按勾选非空判定。
   *
   * <p>导入请求与第三步 UI 门控都必须走这里判定，保证「开关关了即使有勾选也不执行」
   * 的一致语义；开关打开但未探测时表现为第三步的「去开启」反向提示与空表格。</p>
   */
  function advancedEnabled() {
    return advancedOn || (!advancedOnSet && aggrSelection.length > 0);
  }

  /**
   * 第三步激进区的收放：总开关关闭时整块收起为一行提示；开启后表格显隐交给
   * renderAggr（未探测时同样收起，由提示行引导先「测试连接」）。
   */
  function renderAdvancedState() {
    var on = advancedEnabled();
    if (aggrOffNote) { aggrOffNote.hidden = on; }
    if (!on) {
      aggrBox.hidden = true;
    } else {
      renderAggr();
    }
    updateFooter();
    if (step === 2) { updateSummary(); }
  }

  function fmtSize(bytes) {
    if (!bytes) { return '—'; }
    var gb = bytes / (1024 * 1024 * 1024);
    if (gb >= 1) { return gb.toFixed(2) + ' GB'; }
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function fmtDuration(ms) {
    var total = Math.max(0, Math.round(Number(ms || 0) / 1000));
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m > 0 ? t('run.durMinSec', { m: m, s: s }) : t('run.durSec', { s: s });
  }

  /**
   * 把已用毫秒数格式化为 时:分:秒（如 00:12:34），供运行页左下角导入计时实时展示。
   */
  function formatElapsed(ms) {
    var total = Math.max(0, Math.floor(Number(ms || 0) / 1000));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return String(h).padStart(2, '0') + ':' +
      String(m).padStart(2, '0') + ':' +
      String(s).padStart(2, '0');
  }

  // 日志级别归一化：主进程发送 info/ok/warn/error，本地调用同样使用这四种；
  // 未显式给级别的本地提示按 info 处理，保证信息日志与成功/告警/错误四色分明
  var LOG_LEVELS = { info: true, ok: true, warn: true, error: true };

  function normalizeLogLevel(level) {
    return LOG_LEVELS[level] ? level : 'info';
  }

  function formatLogTime(now) {
    return String(now.getHours()).padStart(2, '0') + ':' +
      String(now.getMinutes()).padStart(2, '0') + ':' +
      String(now.getSeconds()).padStart(2, '0');
  }

  function buildLogLine(msg, normalized, ts) {
    var line = document.createElement('div');
    line.className = 'log-entry ' + normalized;
    var time = document.createElement('span');
    time.className = 't';
    time.textContent = ts;
    var body = document.createElement('span');
    body.className = 'm';
    // worker 编号前缀单独用等宽字体渲染：比例字体下空格比数字窄，补位空格无法让冒号对齐
    var prefix = /^(worker\s+\d+\s*)([\s\S]*)$/.exec(msg);
    if (prefix) {
      var wk = document.createElement('span');
      wk.className = 'wk';
      wk.textContent = prefix[1];
      body.appendChild(wk);
      body.appendChild(document.createTextNode(prefix[2]));
    } else {
      body.textContent = msg;
    }
    line.appendChild(time);
    line.appendChild(body);
    return line;
  }

  // 日志面板按帧批量渲染：详细日志开启时单条 INSERT SQL 可达数 MB，逐条 append 并强制
  // 滚动会反复触发整页布局。每条只保留显示所需前缀（主进程已裁剪，这里防御其他超长文本），
  // 队列每帧限量渲染，已渲染行按字符与行数预算从最旧行淘汰，保证渲染进程内存与布局有界。
  var LOG_ENTRY_MAX_CHARS = 4096;
  var LOG_FRAME_MAX_CHARS = 2 * 1024 * 1024;
  var LOG_FRAME_MAX_ROWS = 200;
  var LOG_PANEL_MAX_CHARS = 16 * 1024 * 1024;
  var LOG_PANEL_MAX_ROWS = 3000;
  var LOG_QUEUE_MAX_CHARS = 16 * 1024 * 1024;
  var logQueue = [];
  var logQueueChars = 0;
  var logFrameHandle = 0;
  var logEntries = [];
  var logEntryChars = 0;
  var logTrimNoticeAdded = false;
  var logTrimNoticePending = false;
  // 日志是否跟随最新：用户向上滚动查看历史时暂停自动触底，滚回底部后自动恢复
  var logFollowTail = true;

  function clearLogPanel() {
    if (logFrameHandle) {
      cancelAnimationFrame(logFrameHandle);
      logFrameHandle = 0;
    }
    logQueue = [];
    logQueueChars = 0;
    logEntries = [];
    logEntryChars = 0;
    logTrimNoticeAdded = false;
    logTrimNoticePending = false;
    logFollowTail = true;
    logEl.textContent = '';
  }

  function appendLogTrimNotice() {
    var notice = buildLogLine(t('log.trimmed'), 'warn', formatLogTime(new Date()));
    logEl.appendChild(notice);
    logEntries.push({ el: notice, chars: 0 });
    logTrimNoticeAdded = true;
    logTrimNoticePending = false;
  }

  function flushLogQueue() {
    logFrameHandle = 0;
    if (!logQueue.length) { return; }
    var frag = document.createDocumentFragment();
    var frameChars = 0;
    var frameRows = 0;
    while (logQueue.length && (frameRows === 0 || (frameChars < LOG_FRAME_MAX_CHARS && frameRows < LOG_FRAME_MAX_ROWS))) {
      var item = logQueue.shift();
      logQueueChars -= item.chars;
      frameChars += item.chars;
      frameRows += 1;
      var line = buildLogLine(item.msg, item.level, item.ts);
      frag.appendChild(line);
      logEntries.push({ el: line, chars: item.chars });
      logEntryChars += item.chars;
    }
    logEl.appendChild(frag);
    while ((logEntryChars > LOG_PANEL_MAX_CHARS || logEntries.length > LOG_PANEL_MAX_ROWS) && logEntries.length > 1) {
      var oldest = logEntries.shift();
      logEntryChars -= oldest.chars;
      if (oldest.el.parentNode === logEl) { logEl.removeChild(oldest.el); }
      if (!logTrimNoticeAdded) { logTrimNoticePending = true; }
    }
    if (logTrimNoticePending) { appendLogTrimNotice(); }
    // 跟随最新时在追加后滚动到底；布局或滚动锚定可能把位置拉回，因此再确认一次
    if (logFollowTail) {
      logEl.scrollTop = logEl.scrollHeight;
      if (logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight > 1) {
        logEl.scrollTop = logEl.scrollHeight;
      }
    }
    if (logQueue.length) {
      logFrameHandle = requestAnimationFrame(flushLogQueue);
    }
  }

  // 用户滚动时更新跟随状态：只有滚回底部附近才恢复自动触底，向上查看历史时不被新日志打断
  logEl.addEventListener('scroll', function () {
    logFollowTail = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 24;
  }, { passive: true });

  // 窗口尺寸变化会改变日志面板高度，处于跟随状态时保持贴底
  window.addEventListener('resize', function () {
    if (logFollowTail) { logEl.scrollTop = logEl.scrollHeight; }
  });

  function log(msg, level) {
    var text = msg == null ? '' : String(msg);
    // 单行显示：换行符替换为空格（white-space: pre 会保留换行，避免日志行被拆成多行）
    text = text.replace(/\r?\n/g, ' ');
    // 超长文本只保留显示所需前缀，避免单行省略行在 DOM 中仍按整段文本测量宽度
    if (text.length > LOG_ENTRY_MAX_CHARS) {
      text = text.slice(0, LOG_ENTRY_MAX_CHARS) + '…';
    }
    var chars = text.length + 24;
    logQueue.push({
      msg: text,
      level: normalizeLogLevel(level),
      ts: formatLogTime(new Date()),
      chars: chars
    });
    logQueueChars += chars;
    // 队列积压超过预算时丢弃最早的待渲染日志，保证渲染进程内存有界
    while (logQueueChars > LOG_QUEUE_MAX_CHARS && logQueue.length > 1) {
      var dropped = logQueue.shift();
      logQueueChars -= dropped.chars;
      if (!logTrimNoticeAdded) { logTrimNoticePending = true; }
    }
    if (!logFrameHandle) {
      logFrameHandle = requestAnimationFrame(flushLogQueue);
    }
  }

  // 完成度六档配色阈值（30% / 50% / 80% / 90% / 100%）：
  // 低于 30% 红、30% 起橙、50% 起黄、80% 起黄绿、90% 起绿、100% 完成翠绿（完成度越低越红、越高越绿），
  // 返回的阶段键供总进度条与 worker 细条的六档渐变、大数字的阶段色使用
  function progressStageClass(pct) {
    if (pct >= 100) { return 'p5'; }
    if (pct >= 90) { return 'p4'; }
    if (pct >= 80) { return 'p3'; }
    if (pct >= 50) { return 'p2'; }
    if (pct >= 30) { return 'p1'; }
    return 'p0';
  }

  function setProgress(ratio) {
    var pct = Math.min(100, Math.max(0, ratio * 100));
    bigFill.className = progressStageClass(pct);
    bigFill.style.width = pct + '%';
    pctEl.className = 'pct ' + progressStageClass(pct);
    pctEl.textContent = pct.toFixed(1) + '%';
  }

  // 运行状态胶囊的文案与色调：进行中沿用默认主色，完成/停止/失败切换 ok/warn/danger
  function setRunState(text, tone) {
    statState.className = 'state-pill' + (tone ? ' ' + tone : '');
    statState.textContent = text;
  }

  function renderWorkers() {
    workersEl.innerHTML = '';
    if (!workerState.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = t('workers.waiting');
      workersEl.appendChild(empty);
      return;
    }
    // 两列排布：左列前半、右列后半，8 并发一次看全 4 行；12–32 并发由 .workers 的 max-height 触发整块纵向滚动
    var half = Math.ceil(workerState.length / 2);
    var columns = workerState.length > 1
      ? [workerState.slice(0, half), workerState.slice(half)]
      : [workerState];
    for (var c = 0; c < columns.length; c++) {
      var col = document.createElement('div');
      col.className = 'wcol';
      for (var j = 0; j < columns[c].length; j++) {
        var index = c === 0 ? j : half + j;
        var w = columns[c][j];
        var pct = w && w.total ? Math.min(100, Math.round(w.done / w.total * 100)) : 0;
        // 已完成的 worker 强调百分比，未开始的用 pending 弱化占位
        var row = document.createElement('div');
        row.className = 'worker' + (!w ? ' pending' : (w.total && w.done >= w.total ? ' done' : ''));

        var name = document.createElement('div');
        name.className = 'wn';
        name.textContent = 'worker ' + (index + 1);

        var track = document.createElement('div');
        track.className = 'wt';
        var fill = document.createElement('div');
        fill.className = 'wf ' + progressStageClass(pct);
        fill.style.width = pct + '%';
        track.appendChild(fill);

        var text = document.createElement('div');
        text.className = 'ws';
        text.textContent = w ? pct + '%' : t('workers.pending');

        var duration = document.createElement('div');
        duration.className = 'wd';
        duration.textContent = workerTimes[index] ? fmtDuration(workerTimes[index].ms) : '';

        row.appendChild(name);
        row.appendChild(track);
        row.appendChild(text);
        row.appendChild(duration);
        col.appendChild(row);
      }
      workersEl.appendChild(col);
    }
  }

  /**
   * 比较两张表：按 sortKeys 顺序逐列比较，前一层相等时才看下一层。
   *
   * <p>数据来源：表清单上的 name/bytes/rows/stmts；数值列按原始数值比较，
   * 表名按本地化字典序；结果去向：visibleTables 的渲染顺序。</p>
   */
  function compareTables(a, b) {
    for (var i = 0; i < sortKeys.length; i++) {
      var key = sortKeys[i].key;
      var diff = key === 'name'
        ? String(a.name).localeCompare(String(b.name))
        : Number(a[key] || 0) - Number(b[key] || 0);
      if (diff) { return diff * sortKeys[i].dir; }
    }
    return 0;
  }

  /**
   * 点击表头切换排序：单击为单列升/降/取消三态，Shift+单击追加或切换次级排序键。
   */
  function onSortClick(event) {
    var th = event.target.closest ? event.target.closest('th[data-sort]') : null;
    if (!th) { return; }
    var key = th.getAttribute('data-sort');
    var index = -1;
    for (var i = 0; i < sortKeys.length; i++) {
      if (sortKeys[i].key === key) { index = i; break; }
    }

    if (event.shiftKey) {
      if (index >= 0) {
        if (sortKeys[index].dir === 1) { sortKeys[index].dir = -1; }
        else { sortKeys.splice(index, 1); }
      } else {
        sortKeys.push({ key: key, dir: key === 'name' ? 1 : -1 });
      }
    } else if (sortKeys.length === 1 && index === 0) {
      if (sortKeys[0].dir === 1) { sortKeys[0].dir = -1; }
      else { sortKeys = []; }
    } else {
      sortKeys = [{ key: key, dir: key === 'name' ? 1 : -1 }];
    }

    renderTableList();
  }

  /**
   * 更新表头箭头：单列只显示方向，多列时同时显示排序优先级序号。
   */
  function renderSortIndicators() {
    var ths = tableWrap.querySelectorAll('th[data-sort]');
    for (var i = 0; i < ths.length; i++) {
      var th = ths[i];
      var key = th.getAttribute('data-sort');
      var index = -1;
      for (var j = 0; j < sortKeys.length; j++) {
        if (sortKeys[j].key === key) { index = j; break; }
      }
      var arrow = th.querySelector('.arrow');
      th.title = t('table.sortHint');
      if (index >= 0) {
        th.classList.add('sorted');
        arrow.textContent = (sortKeys[index].dir === 1 ? '↑' : '↓') +
          (sortKeys.length > 1 ? String(index + 1) : '');
      } else {
        th.classList.remove('sorted');
        arrow.textContent = '';
      }
    }
  }

  /**
   * 渲染扫描出的表清单。
   *
   * <p>数据来源：扫描结果里每张表的字节数、预估行数与 INSERT 语句数；
   * 结果去向：勾选的表名集合用于过滤导入数据区间，未勾选的表只建结构不灌数据。</p>
   */
  function renderTableList() {
    if (!scanResult || !scanResult.tableList) {
      tableToolbar.hidden = true;
      tableWrap.hidden = true;
      return;
    }

    var keyword = tableSearch.value.trim().toLowerCase();
    var list = scanResult.tableList;
    tableBody.textContent = '';
    var fragment = document.createDocumentFragment();
    visibleTables = [];

    for (var i = 0; i < list.length; i++) {
      if (keyword && list[i].name.toLowerCase().indexOf(keyword) < 0) {
        continue;
      }
      visibleTables.push(list[i]);
    }

    // 组合排序：按用户点击的列顺序逐级比较，未设置排序时保持扫描顺序
    visibleTables.sort(compareTables);

    for (var r = 0; r < visibleTables.length; r++) {
      var table = visibleTables[r];
      var tr = document.createElement('tr');

      var tdCheck = document.createElement('td');
      tdCheck.className = 'c-check';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = selectedTables.has(table.name);
      box.setAttribute('data-table', table.name);
      box.addEventListener('change', onTableToggle);
      tdCheck.appendChild(box);

      var tdName = document.createElement('td');
      tdName.className = 'name';
      tdName.textContent = table.name;

      var tdBytes = document.createElement('td');
      tdBytes.className = 'c-num';
      tdBytes.textContent = fmtSize(table.bytes);

      var tdRows = document.createElement('td');
      tdRows.className = 'c-num';
      tdRows.textContent = Number(table.rows || 0).toLocaleString();

      var tdStmts = document.createElement('td');
      tdStmts.className = 'c-num';
      tdStmts.textContent = Number(table.stmts || 0).toLocaleString();

      tr.appendChild(tdCheck);
      tr.appendChild(tdName);
      tr.appendChild(tdBytes);
      tr.appendChild(tdRows);
      tr.appendChild(tdStmts);
      fragment.appendChild(tr);
    }

    if (!visibleTables.length) {
      var empty = document.createElement('tr');
      var cell = document.createElement('td');
      cell.colSpan = 5;
      cell.className = 'empty-row';
      cell.textContent = t('table.empty');
      empty.appendChild(cell);
      fragment.appendChild(empty);
    }

    tableBody.appendChild(fragment);
    updateSelCount();
    renderSortIndicators();
  }

  /**
   * 同步「已选 X / Y 张表」与全选框状态（部分选中时显示为不确定态）。
   */
  function updateSelCount() {
    var total = scanResult && scanResult.tableList ? scanResult.tableList.length : 0;
    var selectedVisible = 0;
    for (var i = 0; i < visibleTables.length; i++) {
      if (selectedTables.has(visibleTables[i].name)) {
        selectedVisible += 1;
      }
    }
    selCount.textContent = t('table.selected', { n: selectedTables.size, t: total });
    selectAll.checked = visibleTables.length > 0 && selectedVisible === visibleTables.length;
    selectAll.indeterminate = selectedVisible > 0 && selectedVisible < visibleTables.length;
  }

  function onTableToggle(event) {
    var name = event.target.getAttribute('data-table');
    if (event.target.checked) {
      selectedTables.add(name);
    } else {
      selectedTables.delete(name);
    }
    updateSelCount();
    updateFooter();
  }

  function collectConnection() {
    return {
      host: hostEl.value.trim() || '127.0.0.1',
      port: portEl.value.trim() || '3306',
      user: userEl.value.trim(),
      password: passwordEl.value,
      database: databaseEl.value.trim()
    };
  }

  function collectSettings() {
    var connection = collectConnection();
    return {
      host: connection.host,
      port: connection.port,
      user: connection.user,
      password: connection.password,
      database: connection.database,
      workerCount: workerSel.value,
      commitMB: commitSel.value,
      splitMB: splitSel.value,
      aggressive: advancedEnabled() && aggrSelected().length > 0,
      aggrSelected: aggrSelected(),
      // 激进总开关独立持久化：下次启动按开关回显，不再从勾选集合推导
      advancedOn: advancedOn,
      // 外观偏好随主配置一起落盘：主题/字体/字号在设置弹窗修改后即时生效
      theme: appearance.theme,
      uiFont: appearance.uiFont,
      uiSize: appearance.uiSize,
      codeFont: appearance.codeFont,
      codeSize: appearance.codeSize,
      detailLog: detailLogSwitch.checked,
      authEnabled: authEnable.checked,
      grantEnabled: grantEnable.checked,
      grantPreset: grantPresetSel.value,
      resetDb: resetEnable.checked,
      resetRevoke: resetRevoke.checked,
      postScriptEnabled: scriptEnable.checked,
      // 只有勾选「记住」才把脚本写进配置；否则输入内容只留在本次会话内存里
      postScript: scriptRemember.checked ? scriptValue() : '',
      // 只保存账号的身份、场景与权限勾选，密码不落盘；未填用户名的空行不写入
      authAccounts: collectAuthAccounts()
        .filter(function (account) { return account.user; })
        .map(function (account) {
          return {
            user: account.user,
            preset: account.preset,
            hosts: account.hosts.join(','),
            permissions: account.permissions
          };
        })
    };
  }

  function scheduleSave() {
    if (!api || !api.saveSettings) { return; }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      api.saveSettings(collectSettings());
    }, 500);
  }

  async function initSettings() {
    if (!api || !api.loadSettings) { return; }
    try {
      var s = await api.loadSettings();
      if (!s) { renderAuthAccounts([]); return null; }

      // 历史配置里可能残留非法档位（例如带「推荐」后缀的文本），只采用下拉框中存在的值
      function accepts(sel, value) {
        for (var i = 0; i < sel.options.length; i++) {
          if (sel.options[i].value === String(value)) { return true; }
        }
        return false;
      }
      if (s.host) { hostEl.value = s.host; }
      if (s.port) { portEl.value = s.port; }
      if (s.user) { userEl.value = s.user; }
      if (s.password) { passwordEl.value = s.password; }
      if (s.database) { databaseEl.value = s.database; }
      if (s.workerCount && accepts(workerSel, s.workerCount)) { workerSel.value = s.workerCount; }
      else { s.workerCount = ''; }
      if (s.commitMB && accepts(commitSel, s.commitMB)) { commitSel.value = s.commitMB; }
      else { s.commitMB = ''; }
      if (s.splitMB && accepts(splitSel, s.splitMB)) { splitSel.value = s.splitMB; }
      else { s.splitMB = ''; }
      // 激进模式逐项开关：新配置读 aggrSelected；旧版本只有 aggressive 布尔值时，
      // 先记住兼容标记，等探测到参数清单后再展开为「全选可用项」
      if (Array.isArray(s.aggrSelected)) {
        aggrSelection = s.aggrSelected.slice();
      } else if (s.aggressive) {
        aggrLegacyAll = true;
      }
      // 激进总开关：新配置有 advancedOn 字段则直接采用；旧配置无字段时按
      // 「勾选非空或旧 aggressive=true」推导一次初值，此后以开关为准
      if (typeof s.advancedOn === 'boolean') {
        advancedOn = s.advancedOn;
        advancedOnSet = true;
      } else if (s.aggressive) {
        advancedOn = true;
        advancedOnSet = true;
      }
      // 详细日志开关已迁入全局设置弹窗，从配置恢复勾选状态
      if (detailLogSwitch) { detailLogSwitch.checked = !!s.detailLog; }
      // 外观偏好回填：旧配置缺项时保持默认值，不覆盖
      if (s.theme === 'dark' || s.theme === 'light') { appearance.theme = s.theme; }
      if (typeof s.uiFont === 'string' && s.uiFont) { appearance.uiFont = s.uiFont; }
      // 界面字号回填：新配置为基准 px 数值字符串；旧配置的 small/standard/large
      // 三档映射回标准档基准值，非法值保持默认
      if (/^\d+(\.\d+)?$/.test(String(s.uiSize || '')) && UI_SIZE_OPTIONS.indexOf(parseFloat(s.uiSize)) >= 0) {
        appearance.uiSize = String(parseFloat(s.uiSize));
      } else if (s.uiSize === 'small') { appearance.uiSize = '11.5'; }
      else if (s.uiSize === 'standard') { appearance.uiSize = '12.5'; }
      else if (s.uiSize === 'large') { appearance.uiSize = '14'; }
      if (typeof s.codeFont === 'string' && s.codeFont) { appearance.codeFont = s.codeFont; }
      // 代码字号回填：归一为无单位数值字符串（旧配置可能是 '10px'）；非法值保持默认
      if (/^\d+(\.\d+)?(px)?$/.test(String(s.codeSize || ''))) {
        appearance.codeSize = String(parseFloat(s.codeSize));
      }
      applyAppearance();
      renderAdvancedState();
      renderAggr();
      authEnable.checked = !!s.authEnabled;
      grantEnable.checked = !!s.grantEnabled;
      if (s.grantPreset && accepts(grantPresetSel, s.grantPreset)) { grantPresetSel.value = s.grantPreset; }

      // 删除数据库与自定义脚本：确认勾选不落盘，每次导入都要重新确认
      resetEnable.checked = !!s.resetDb;
      resetRevoke.checked = s.resetRevoke !== false;
      renderReset();
      scriptEnable.checked = !!s.postScriptEnabled;
      if (typeof s.postScript === 'string' && s.postScript.trim()) {
        setScriptValue(s.postScript);
        // 配置里存在脚本即说明上次勾选过「记住」，回填时一并恢复勾选
        scriptRemember.checked = true;
      }
      renderScript();

      // 授权账号从配置恢复：新结构读 authAccounts，旧结构（单账号字段）迁移成一条
      var savedAccounts = [];
      if (Array.isArray(s.authAccounts) && s.authAccounts.length) {
        savedAccounts = s.authAccounts.map(function (account) {
          return {
            user: account.user || '',
            preset: account.preset === 'prod' ? 'prodOps' : (account.preset || 'dev'),
            hosts: String(account.hosts || 'localhost').split(',').filter(Boolean),
            password: '',
            permissions: Array.isArray(account.permissions) ? account.permissions : null
          };
        });
      } else if (s.authUser) {
        savedAccounts = [{
          user: s.authUser,
          preset: s.authPreset === 'prod' ? 'prodOps' : (s.authPreset || 'dev'),
          hosts: String(s.authHosts || s.authHost || 'localhost').split(',').filter(Boolean),
          password: ''
        }];
      }
      renderAuthAccounts(savedAccounts);
      return s;
    } catch (err) {
      log(t('log.settingsFailed', { msg: err.message }), 'warn');
      return null;
    }
  }

  /**
   * 读取宿主机资源推荐值：在三个下拉框标注推荐项，未保存过选项时直接选中推荐值。
   *
   * <p>数据来源：主进程读取的 CPU 核数与内存；结果去向：worker/提交阈值/分片大小下拉与依据说明。</p>
   */
  async function loadRecommend(applyDefaults) {
    if (!api || !api.getRecommend) { return; }
    try {
      recommend = await api.getRecommend();
    } catch (err) {
      return;
    }
    if (!recommend) { return; }

    [
      { sel: workerSel, target: recommend.workers },
      { sel: commitSel, target: recommend.commitMB },
      { sel: splitSel, target: recommend.splitMB }
    ].forEach(function (item) {
      var sel = item.sel;
      for (var i = 0; i < sel.options.length; i++) {
        var raw = sel.options[i].value;
        // 「自动」选项保留本地化文案，其余档位直接显示数值
        var label = raw === '0' ? t('opt.splitAuto') : raw;
        sel.options[i].textContent = label + (Number(raw) === item.target ? t('opt.recommendSuffix') : '');
      }
    });

    optNote.hidden = false;
    optNote.textContent = t('opt.recommendNote', {
      w: recommend.workers,
      c: recommend.commitMB,
      s: recommend.splitMB,
      cpu: recommend.cpus,
      mem: recommend.totalGB,
      free: recommend.freeGB
    });

    if (applyDefaults) {
      workerSel.value = String(recommend.workers);
      commitSel.value = String(recommend.commitMB);
      splitSel.value = String(recommend.splitMB);
      updateSummary();
    }
  }

  /**
   * 生成 16 位随机密码：排除容易混淆的字符，使用加密随机数。
   */
  function randomPassword() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#%^*-_';
    var bytes = new Uint32Array(16);
    window.crypto.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += chars.charAt(bytes[i] % chars.length);
    }
    return out;
  }

  var HOST_CHOICES = ['localhost', '%', '127.0.0.1'];
  var PRESET_VALUES = ['dev', 'test', 'prodOps', 'prodApp'];
  var PRESET_KEYS = {
    dev: 'auth.presetDev',
    test: 'auth.presetTest',
    prodOps: 'auth.presetProdOps',
    prodApp: 'auth.presetProdApp'
  };
  // 权限分组只影响展示顺序；可勾选值以主进程预设中的权限为准
  var PERM_GROUPS = [
    { key: 'auth.groupData', perms: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] },
    { key: 'auth.groupSchema', perms: ['CREATE', 'DROP', 'ALTER', 'INDEX', 'CREATE TEMPORARY TABLES'] },
    { key: 'auth.groupObject', perms: ['CREATE VIEW', 'SHOW VIEW', 'TRIGGER', 'REFERENCES'] },
    { key: 'auth.groupExec', perms: ['EXECUTE', 'LOCK TABLES', 'CREATE ROUTINE', 'ALTER ROUTINE', 'EVENT'] }
  ];

  function emptyAccount() {
    return { user: '', preset: 'dev', hosts: ['localhost'], password: '' };
  }

  /**
   * 收集账号列表的当前填写值（含密码，仅用于本次预览与导入）。
   */
  function collectAuthAccounts() {
    var items = authListEl.querySelectorAll('.auth-item');
    var result = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var user = item.querySelector('.auth-user');
      var preset = item.querySelector('.auth-preset');
      var pass = item.querySelector('.auth-pass');
      var hosts = [];
      var boxes = item.querySelectorAll('.auth-host');
      for (var j = 0; j < boxes.length; j++) {
        if (boxes[j].checked) { hosts.push(boxes[j].value); }
      }
      var permBoxes = item.querySelectorAll('.auth-perm');
      var permissions = [];
      for (var k = 0; k < permBoxes.length; k++) {
        if (permBoxes[k].checked) { permissions.push(permBoxes[k].value); }
      }
      result.push({
        user: user ? user.value.trim() : '',
        preset: preset ? preset.value : 'dev',
        hosts: hosts,
        password: pass ? pass.value : '',
        permissions: permissions
      });
    }
    if (!result.length) { result.push(emptyAccount()); }
    return result;
  }

  /**
   * 构建一个账号的权限勾选区。
   *
   * <p>数据来源：场景预设（主进程 grant.js）或配置里保存的自定义勾选；
   * 结果去向：collectAuthAccounts 读取 .auth-perm 的勾选状态，随预览与导入一起提交。</p>
   */
  function buildPermissionChecks(block, preset, selected) {
    var presetList = authPresets[preset] || authPresets.dev || [];
    var current = Array.isArray(selected) ? selected : presetList;
    PERM_GROUPS.forEach(function (group) {
      var row = document.createElement('div');
      row.className = 'auth-perm-row';
      var tag = document.createElement('span');
      tag.className = 'auth-perm-group';
      tag.textContent = t(group.key);
      row.appendChild(tag);
      group.perms.forEach(function (perm) {
        var wrap = document.createElement('label');
        wrap.className = 'check inline auth-perm-item';
        var box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'auth-perm';
        box.value = perm;
        box.checked = current.indexOf(perm) >= 0;
        wrap.appendChild(box);
        wrap.appendChild(document.createTextNode(' ' + perm));
        row.appendChild(wrap);
      });
      block.appendChild(row);
    });
  }

  /**
   * 切换场景时按新预设重建权限勾选，用户可在此基础上继续取消。
   */
  function resetPermissionBlock(item, preset) {
    var old = item ? item.querySelector('.auth-perm-block') : null;
    if (!old) { return; }
    var block = document.createElement('div');
    block.className = 'auth-perm-block';
    var title = document.createElement('div');
    title.className = 'auth-perm-title';
    title.textContent = t('auth.permsTitle');
    block.appendChild(title);
    buildPermissionChecks(block, preset, null);
    old.replaceWith(block);
  }

  /**
   * 构建单个账号的编辑区块：用户名、使用场景、来源主机（多选）、密码、权限勾选。
   */
  function buildAuthItem(account, index, total) {
    var item = document.createElement('div');
    item.className = 'auth-item';

    var head = document.createElement('div');
    head.className = 'auth-item-head';
    var title = document.createElement('span');
    title.className = 'auth-item-title';
    title.textContent = t('auth.account', { n: index + 1 });
    head.appendChild(title);
    if (total > 1) {
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'mini-btn auth-remove';
      remove.setAttribute('data-index', String(index));
      remove.textContent = t('auth.remove');
      head.appendChild(remove);
    }
    item.appendChild(head);

    var grid = document.createElement('div');
    grid.className = 'auth-grid';

    var userField = document.createElement('label');
    userField.className = 'auth-field';
    var userLabel = document.createElement('span');
    userLabel.textContent = t('auth.user');
    var userInput = document.createElement('input');
    userInput.className = 'auth-user';
    userInput.value = account.user || '';
    userInput.placeholder = 'bp-lims';
    userInput.setAttribute('autocomplete', 'off');
    userField.appendChild(userLabel);
    userField.appendChild(userInput);
    grid.appendChild(userField);

    var presetField = document.createElement('label');
    presetField.className = 'auth-field';
    var presetLabel = document.createElement('span');
    presetLabel.textContent = t('auth.preset');
    var presetSelect = document.createElement('select');
    presetSelect.className = 'auth-preset';
    PRESET_VALUES.forEach(function (value) {
      var option = document.createElement('option');
      option.value = value;
      option.textContent = t(PRESET_KEYS[value]);
      if (value === account.preset) { option.selected = true; }
      presetSelect.appendChild(option);
    });
    presetField.appendChild(presetLabel);
    presetField.appendChild(presetSelect);
    grid.appendChild(presetField);

    var hostField = document.createElement('label');
    hostField.className = 'auth-field';
    var hostLabel = document.createElement('span');
    hostLabel.textContent = t('auth.host');
    var hostsBox = document.createElement('span');
    hostsBox.className = 'auth-hosts';
    HOST_CHOICES.forEach(function (host) {
      var wrap = document.createElement('label');
      wrap.className = 'check inline';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'auth-host';
      box.value = host;
      box.checked = (account.hosts || []).indexOf(host) >= 0;
      wrap.appendChild(box);
      wrap.appendChild(document.createTextNode(' ' + host));
      hostsBox.appendChild(wrap);
    });
    hostField.appendChild(hostLabel);
    hostField.appendChild(hostsBox);
    grid.appendChild(hostField);

    var passField = document.createElement('label');
    passField.className = 'auth-field';
    var passLabel = document.createElement('span');
    passLabel.textContent = t('auth.password');
    var passRow = document.createElement('span');
    passRow.className = 'auth-pass-row';
    var passInput = document.createElement('input');
    passInput.type = 'password';
    passInput.className = 'auth-pass';
    passInput.value = account.password || '';
    passInput.setAttribute('autocomplete', 'new-password');
    var genBtn = document.createElement('button');
    genBtn.type = 'button';
    genBtn.className = 'mini-btn auth-gen';
    genBtn.textContent = t('auth.generate');
    passRow.appendChild(passInput);
    passRow.appendChild(genBtn);
    passField.appendChild(passLabel);
    passField.appendChild(passRow);
    grid.appendChild(passField);

    item.appendChild(grid);

    // 权限勾选按场景预选，用户可逐项取消；切换场景时由 resetPermissionBlock 重建
    var permBlock = document.createElement('div');
    permBlock.className = 'auth-perm-block';
    var permTitle = document.createElement('div');
    permTitle.className = 'auth-perm-title';
    permTitle.textContent = t('auth.permsTitle');
    permBlock.appendChild(permTitle);
    buildPermissionChecks(permBlock, account.preset, account.permissions);
    item.appendChild(permBlock);

    return item;
  }

  /**
   * 渲染账号列表：至少保留一个空账号，密码只存在于当前页面内存。
   */
  function renderAuthAccounts(accounts) {
    authListEl.textContent = '';
    var list = accounts && accounts.length ? accounts : [emptyAccount()];
    for (var i = 0; i < list.length; i++) {
      authListEl.appendChild(buildAuthItem(list[i], i, list.length));
    }
    refreshAuthPreview();
    updateFooter();
  }

  /**
   * 读取授权表单。
   *
   * <p>数据来源：第三步账号列表的输入；结果去向：预览请求与导入 payload，
   * 密码只随本次操作传递，不写入配置。</p>
   */
  function authPayload() {
    return {
      enabled: authEnable.checked,
      accounts: collectAuthAccounts()
    };
  }

  /**
   * 授权已有账号的表单数据：只携带选中的 user@host 与场景，不涉及密码。
   */
  function grantPayload() {
    return {
      enabled: grantEnable.checked,
      preset: grantPresetSel.value,
      users: selectedGrantUsers().map(function (item) {
        return { user: item.user, host: item.host };
      })
    };
  }

  // 授权已有账号：查询结果只存在内存，勾选状态按 user@host 记录
  var grantDirectory = [];
  var grantSelected = {};

  function grantKey(item) { return item.user + '@' + item.host; }

  function renderGrantPreset() {
    var current = grantPresetSel.value || 'dev';
    grantPresetSel.textContent = '';
    PRESET_VALUES.forEach(function (value) {
      var option = document.createElement('option');
      option.value = value;
      option.textContent = t(PRESET_KEYS[value]);
      grantPresetSel.appendChild(option);
    });
    // 切换语言时保留已选场景，避免重建选项把值重置回第一项
    if (PRESET_VALUES.indexOf(current) >= 0) { grantPresetSel.value = current; }
  }

  function selectedGrantUsers() {
    return grantDirectory.filter(function (item) { return grantSelected[grantKey(item)]; });
  }

  var authPreviewTimer = null;

  // SQL 高亮只用于授权语句预览：账号名与库名来自用户输入，先做 HTML 转义再着色
  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var SQL_KEYWORDS = /^(CREATE|USER|IF|NOT|EXISTS|IDENTIFIED|BY|GRANT|REVOKE|FROM|ON|TO|SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|INDEX|VIEW|TRIGGER|REFERENCES|EXECUTE|LOCK|TABLES|ROUTINE|EVENT|TEMPORARY|PRIVILEGES|ALL|OPTION)$/i;

  /**
   * 把一段 SQL 渲染成带颜色的 HTML。
   *
   * <p>处理顺序：注释、字符串、反引号标识符与数字先于关键字匹配，
   * 避免字符串或库名内部被拆开着色；结果去向：写入预览区 innerHTML。</p>
   */
  function highlightSql(text) {
    return escapeHtml(text).replace(
      /(--[^\n]*)|('(?:[^'\\]|\\.)*')|(`(?:[^`]|``)*`)|(\b\d+\b)|([A-Za-z_]+)/g,
      function (all, comment, str, ident, num, word) {
        if (comment) { return '<span class="tok-cmt">' + comment + '</span>'; }
        if (str) { return '<span class="tok-str">' + str + '</span>'; }
        if (ident) { return '<span class="tok-id">' + ident + '</span>'; }
        if (num) { return '<span class="tok-num">' + num + '</span>'; }
        if (word && SQL_KEYWORDS.test(word)) { return '<span class="tok-kw">' + word + '</span>'; }
        return all;
      }
    );
  }

  /**
   * 刷新授权预览：语句与权限按账号逐个生成，界面只展示结果。
   */
  async function refreshAuthPreview() {
    authBox.hidden = !authEnable.checked;
    var accounts = collectAuthAccounts();
    // 任一账号选到生产场景时提示运维与业务系统的分工
    authProdHint.hidden = !(authEnable.checked && accounts.some(function (account) {
      return String(account.preset).indexOf('prod') === 0;
    }));
    if (!authEnable.checked) { return; }
    if (!api || !api.previewAuth) { return; }

    var result = await api.previewAuth({ accounts: accounts, database: databaseEl.value.trim() });
    if (!result) { return; }
    if (!result.ok) {
      authPerms.textContent = '';
      authSql.textContent = t('auth.accountError', {
        n: (typeof result.failedIndex === 'number' ? result.failedIndex : 0) + 1,
        msg: result.message
      });
      return;
    }
    // 权限已在账号卡里逐项展示，这里只保留数量汇总，避免长串权限挤在一起
    authPerms.textContent = result.details.map(function (detail, index) {
      return t('auth.permsCount', {
        n: index + 1,
        user: accounts[index].user,
        count: detail.permissions.length
      });
    }).join('\n');
    // 预览区渲染高亮 HTML；上面的错误分支仍用 textContent，保持纯文本
    authSql.innerHTML = highlightSql(result.statements.join(';\n') + ';');
  }

  function scheduleAuthPreview() {
    if (authPreviewTimer) { clearTimeout(authPreviewTimer); }
    authPreviewTimer = setTimeout(refreshAuthPreview, 300);
  }

  /**
   * 渲染已有账号列表：搜索只过滤展示，不清除已勾选状态。
   */
  function renderGrantUsers() {
    var keyword = grantSearchEl.value.trim().toLowerCase();
    grantUsersEl.textContent = '';
    var visible = grantDirectory.filter(function (item) {
      return !keyword || grantKey(item).toLowerCase().indexOf(keyword) >= 0;
    });
    if (!visible.length) {
      var empty = document.createElement('div');
      empty.className = 'grant-empty';
      empty.textContent = grantDirectory.length ? t('grant.empty') : t('grant.noQuery');
      grantUsersEl.appendChild(empty);
      return;
    }
    visible.forEach(function (item) {
      var key = grantKey(item);
      var label = document.createElement('label');
      label.className = 'check inline grant-user';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'grant-user-box';
      box.value = key;
      box.checked = !!grantSelected[key];
      label.appendChild(box);
      label.appendChild(document.createTextNode(' ' + key));
      grantUsersEl.appendChild(label);
    });
  }

  /**
   * 刷新已有账号的授权预览：只生成 GRANT，库名取第二步填写的目标库。
   */
  async function refreshGrantPreview() {
    grantBox.hidden = !grantEnable.checked;
    if (!grantEnable.checked) { return; }
    var users = selectedGrantUsers();
    grantPerms.textContent = users.length ? t('grant.count', { n: users.length }) : '';
    if (!users.length) { grantSql.textContent = ''; return; }
    if (!api || !api.previewGrant) { return; }

    var result = await api.previewGrant({
      users: users.map(function (item) { return { user: item.user, host: item.host }; }),
      preset: grantPresetSel.value,
      database: databaseEl.value.trim()
    });
    if (!result) { return; }
    if (!result.ok) {
      grantSql.textContent = result.message;
      return;
    }
    grantSql.innerHTML = highlightSql(result.statements.join(';\n') + ';');
  }

  /**
   * 查询目标库已有账号：使用当前连接表单的凭据，只读 mysql.user。
   */
  async function queryGrantUsers() {
    if (!api || !api.listAuthUsers) { return; }
    grantQueryBtn.disabled = true;
    grantQueryBtn.textContent = t('grant.loading');
    try {
      var result = await api.listAuthUsers({ connection: collectConnection() });
      if (!result || !result.ok) {
        grantDirectory = [];
        renderGrantUsers();
        grantSql.textContent = t('grant.queryFailed', { msg: result ? result.message : '' });
        return;
      }
      // 重新查询后只保留仍然存在的勾选，避免把过期账号带进授权
      var next = {};
      grantDirectory = result.users || [];
      grantDirectory.forEach(function (item) {
        var key = grantKey(item);
        if (grantSelected[key]) { next[key] = true; }
      });
      grantSelected = next;
      renderGrantUsers();
      refreshGrantPreview();
    } finally {
      grantQueryBtn.disabled = false;
      grantQueryBtn.textContent = t('grant.query');
    }
  }

  function updateSteps() {
    // 运行视图对应第三步：前两步标记为已完成、第三步置为当前，避免 step='run' 时三步全部失去状态
    var active = step === 'run' ? 2 : step;
    for (var i = 0; i < stepButtons.length; i++) {
      var index = Number(stepButtons[i].getAttribute('data-step'));
      stepButtons[i].classList.toggle('on', index === active);
      stepButtons[i].classList.toggle('done', typeof active === 'number' && index < active);
      stepButtons[i].disabled = importing;
    }
  }

  function updateFooter() {
    var cur = step;
    var running = cur === 'run';

    prevBtn.hidden = running || cur === 0;
    nextBtn.hidden = running && importing;
    stopBtn.hidden = !running || !importing;
    // 关闭入口只在导入结束后出现；运行中由「停止」承担，完成后由「关闭任务」退出
    closeBtn.hidden = !running || importing;

    if (running) {
      stopBtn.className = 'ghost danger';
      if (!importing) {
        nextBtn.textContent = t('nav.restart');
        nextBtn.disabled = false;
      }
      footNote.textContent = importing
        ? t('foot.elapsed', { t: formatElapsed(Date.now() - importStartedAt) })
        : t('foot.done');
      return;
    }

    if (cur === 0) {
      nextBtn.textContent = t('nav.next');
      nextBtn.disabled = scanning || !scanResult || selectedTables.size === 0;
      footNote.textContent = scanning
        ? t('foot.scanning')
        : (scanResult && selectedTables.size === 0 ? t('foot.selectOne') : '');
    } else if (cur === 1) {
      nextBtn.textContent = t('nav.next');
      nextBtn.disabled = !userEl.value.trim() || !databaseEl.value.trim();
      footNote.textContent = probed ? t('foot.server', { v: probed.version }) : '';
    } else {
      nextBtn.textContent = t('nav.start');
      var authAccountsNow = authEnable.checked ? collectAuthAccounts() : [];
      // 权限可以在预设基础上全部取消，此时无法生成 GRANT，必须阻断并单独提示
      var permMissing = authAccountsNow.some(function (account) { return !account.permissions.length; });
      var authIncomplete = authEnable.checked && authAccountsNow.some(function (account) {
        return !account.user || !account.hosts.length || !account.password;
      });
      var authBlocked = authIncomplete || permMissing || (authEnable.checked && !authConfirm.checked);
      // 授权已有账号必须至少选一个用户，并确认执行
      var grantMissing = grantEnable.checked && !selectedGrantUsers().length;
      var grantBlocked = grantMissing || (grantEnable.checked && !grantConfirm.checked);
      // 删除数据库与自定义脚本都是写操作：勾选后必须再勾确认，删库还必须有选中项、脚本必须有内容
      var resetChosen = selectedResetDbs().length;
      var resetBlocked = resetEnable.checked && (!resetConfirm.checked || !resetChosen);
      var scriptMissing = scriptEnable.checked && !scriptValue().trim();
      var scriptBlocked = scriptMissing || (scriptEnable.checked && !scriptConfirm.checked);
      // 逐项开关：总开关开启且勾了任一项，就必须先探测（拿到当前值）并勾选授权；
      // 总开关关闭时勾选集合不参与阻断，导入按原参数执行
      var aggrPicked = advancedEnabled() && aggrSelected().length > 0;
      var aggrBlocked = aggrPicked && (!probed || !aggrAuth.checked);
      var blocked = aggrBlocked || authBlocked || grantBlocked || resetBlocked || scriptBlocked;
      nextBtn.disabled = importing || !scanResult || blocked;
      if (resetBlocked) {
        footNote.textContent = resetChosen ? t('reset.needConfirm') : t('reset.needSelection');
      } else if (scriptMissing) {
        footNote.textContent = t('script.needText');
      } else if (scriptBlocked) {
        footNote.textContent = t('script.needConfirm');
      } else if ((authBlocked || grantBlocked) && !(aggrPicked && !probed)) {
        if (permMissing) { footNote.textContent = t('auth.needPermission'); }
        else if (authIncomplete) { footNote.textContent = t('auth.needComplete'); }
        else if (authEnable.checked && !authConfirm.checked) { footNote.textContent = t('auth.needConfirm'); }
        else if (grantMissing) { footNote.textContent = t('grant.needUser'); }
        else { footNote.textContent = t('grant.needConfirm'); }
      } else {
        footNote.textContent = aggrPicked && !probed
          ? t('foot.aggrProbe')
          : (aggrPicked && !aggrAuth.checked ? t('foot.aggrAuth') : '');
      }
    }
  }

  function showStep(target) {
    if (importing && target !== 'run') { return; }

    if (target === 'run') {
      step = 'run';
      for (var i = 0; i < panes.length; i++) {
        panes[i].classList.toggle('on', panes[i].getAttribute('data-pane') === 'run');
      }
    } else {
      step = Math.max(0, Math.min(2, target));
      for (var j = 0; j < panes.length; j++) {
        panes[j].classList.toggle('on', Number(panes[j].getAttribute('data-pane')) === step);
      }
      if (step === 2) {
        updateSummary();
        // 第三步可见后再刷新编辑器：恢复的脚本在隐藏状态下量不到行高，需要此时展开
        if (scriptEditor && scriptEnable.checked) {
          scriptEditor.refresh();
          scheduleScriptEditorHeight();
        }
      }
    }

    updateSteps();
    updateFooter();
  }

  function updateSummary() {
    var db = databaseEl.value.trim();
    var total = scanResult && scanResult.tableList ? scanResult.tableList.length : 0;
    var cells = [
      [t('summary.file'), selectedFile ? selectedFile.name : '—'],
      [t('summary.db'), (db || '—') + ' @ ' + (hostEl.value.trim() || '127.0.0.1') + ':' + (portEl.value.trim() || '3306')],
      [t('summary.tables'), t('summary.tablesValue', { n: selectedTables.size, t: total })],
      [t('summary.options'), t('summary.optionsValue', {
        w: workerSel.value,
        c: commitSel.value,
        split: splitSel.value === '0' ? t('opt.splitAuto') : splitSel.value + ' MB',
        verify: verifyChk.checked ? t('state.on') : t('state.off'),
        aggr: aggrSelected().length ? t('summary.aggrCount', { n: aggrSelected().length }) : t('state.off'),
        reset: resetEnable.checked ? t('state.on') : t('state.off'),
        script: scriptEnable.checked ? t('state.on') : t('state.off'),
        detail: detailLogSwitch.checked ? t('state.on') : t('state.off')
      })]
    ];
    summaryEl.innerHTML = cells.map(function (cell) {
      return '<div class="srow"><span class="k">' + escapeHtml(cell[0]) +
        '</span><span class="v">' + escapeHtml(cell[1]) + '</span></div>';
    }).join('');
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /**
   * 渲染服务端探测结果：版本、字符集与各初始化项的实际可用性。
   */
  function renderProbe(result) {
    probeBox.hidden = false;
    probeBox.textContent = '';

    var versionLine = document.createElement('div');
    versionLine.className = 'pv';
    versionLine.textContent = 'MySQL ' + result.version;
    probeBox.appendChild(versionLine);

    var grid = document.createElement('div');
    grid.className = 'probe-grid';

    function row(label, value, skip) {
      var div = document.createElement('div');
      div.className = 'prow' + (skip ? ' skip' : '');
      var key = document.createElement('b');
      key.textContent = label;
      var val = document.createElement('span');
      val.textContent = value;
      div.appendChild(key);
      div.appendChild(val);
      grid.appendChild(div);
    }

    row(t('probe.charset'),
      result.caps.utf8mb4 ? t('probe.charsetUtf8mb4') : t('probe.charsetUtf8'),
      !result.caps.utf8mb4);
    row(t('probe.strict'),
      result.caps.innodbStrictMode ? t('probe.strictOn') : t('probe.strictOff'),
      !result.caps.innodbStrictMode);
    row(t('probe.fileFormat'),
      result.caps.innodbFileFormat ? t('probe.fileFormatOn') : t('probe.fileFormatOff'),
      !result.caps.innodbFileFormat);
    row(t('probe.largePrefix'),
      result.caps.innodbLargePrefix ? t('probe.largePrefixOn') : t('probe.largePrefixOff'),
      !result.caps.innodbLargePrefix);
    row(t('probe.filePerTable'),
      result.caps.innodbFilePerTable ? t('probe.filePerTableOn') : t('probe.filePerTableOff'),
      !result.caps.innodbFilePerTable);

    var usable = (result.aggressive || []).filter(function (item) { return item.available; }).length;
    row(t('probe.aggr'),
      t('probe.aggrValue', { n: usable, t: (result.aggressive || []).length }),
      usable === 0);

    probeBox.appendChild(grid);
  }

  // 参数值与业务含义的对应：布尔参数显示 ON/OFF，档位参数标出各自语义，
  // 读数的人不需要再去查参数文档；未登记的值原样显示
  var AGGR_VALUE_KEYS = {
    innodb_flush_log_at_trx_commit: {
      '0': 'aggr.valFlush0',
      '1': 'aggr.valFlush1',
      '2': 'aggr.valFlush2'
    },
    sync_binlog: {
      '0': 'aggr.valSync0',
      '1': 'aggr.valSync1'
    },
    innodb_doublewrite: {
      ON: 'aggr.valOn',
      '1': 'aggr.valOn',
      OFF: 'aggr.valOff',
      '0': 'aggr.valOff'
    }
  };

  /**
   * 把参数原始值转成「原始值（含义）」，例如 ON（开启）、2（每秒刷盘）。
   */
  function formatAggrValue(name, value) {
    var keys = AGGR_VALUE_KEYS[name];
    if (!keys) { return String(value); }
    var raw = String(value);
    var key = keys[raw.toUpperCase()] || keys[raw];
    return key ? t(key) : raw;
  }

  /**
   * 读取当前勾选的激进参数项 id（逐项独立开关，未勾选即完全不生效）。
   */
  function aggrSelected() {
    var inputs = aggrTable.querySelectorAll('input.aggr-item');
    // 尚未探测时表格里还没有开关：返回已保存的集合，避免其它字段触发的保存把选择清空
    if (!inputs.length) { return aggrSelection.slice(); }
    var list = [];
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].checked && !inputs[i].disabled) { list.push(inputs[i].getAttribute('data-id')); }
    }
    return list;
  }

  /**
   * 渲染激进模式预览：每项参数一个独立开关，并写明开启后的作用与代价。
   *
   * <p>数据来源：第二步「测试连接」探测到的参数当前值与可执行性、已保存的勾选集合；
   * 处理：每行是「开关 + 参数名 + 当前值 → 导入值 + 作用 + 代价」；不可执行项开关禁用。
   * 双写缓冲按当前值两态展示：已关闭时开关固定选中（该优化已生效、导入期间保持原值），
   * 开启时保持未选中；两种状态开关均不可操作，不参与勾选集合，风险与导入后建议写在
   * 「代价与风险」列；结果去向：勾选集合参与保存、底部阻断判断与导入请求。</p>
   */
  function renderAggr() {
    aggrTable.textContent = '';

    if (!probed) {
      aggrHint.textContent = t('aggr.hintNoProbe');
      // 总开关关闭时收起整块（renderAdvancedState 已处理提示行显隐）；开启但未探测时
      // 由提示行说明需要先「测试连接」，aggrBox 保持收起
      aggrBox.hidden = !advancedEnabled();
      return;
    }
    aggrBox.hidden = false;
    aggrHint.textContent = t('aggr.hint');

    var items = probed.aggressive || [];
    // 旧版本只有 aggressive=true、没有逐项集合：探测结果回来后才展开为全选可用项
    if (aggrLegacyAll && !aggrSelection.length) {
      aggrSelection = items.filter(function (item) { return item.available; })
        .map(function (item) { return item.id; });
    }
    aggrLegacyAll = false;
    // 把已保存的选择映射到新渲染的开关上；未勾过的项保持不勾（默认全关）
    var chosen = {};
    aggrSelection.forEach(function (id) { chosen[id] = true; });

    var head = document.createElement('tr');
    [t('aggr.enable'), t('aggr.param'), t('aggr.value'), t('aggr.effect'), t('aggr.impact')].forEach(function (text) {
      var th = document.createElement('th');
      th.textContent = text;
      head.appendChild(th);
    });
    aggrTable.appendChild(head);

    items.forEach(function (item) {
      var tr = document.createElement('tr');
      // 双写缓冲按当前值两态展示：官方禁止在线在开启态与 OFF 间切换，本工具不执行该项；
      // 已关闭时开关固定选中表示「优化已生效」，开启时保持未选中；两种状态均不可操作
      var dwFixedOn = !item.available && item.id === 'doublewrite'
        && item.current !== null && String(item.current).toUpperCase() === 'OFF';

      var toggle = document.createElement('td');
      toggle.className = 'toggle';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'aggr-item';
      box.setAttribute('data-id', item.id);
      box.checked = dwFixedOn || !!chosen[item.id];
      box.disabled = !item.available;
      toggle.appendChild(box);

      var name = document.createElement('td');
      name.className = 'mono';
      name.textContent = item.name;

      var value = document.createElement('td');
      value.className = 'mono' + (item.available ? '' : ' na');
      var currentText = item.current === null ? '—' : formatAggrValue(item.name, item.current);
      value.textContent = item.available
        ? currentText + ' → ' + formatAggrValue(item.name, item.target)
        : currentText;

      var effect = document.createElement('td');
      effect.className = 'note';
      effect.textContent = t(item.effectKey);

      var impact = document.createElement('td');
      impact.className = 'note';
      // 双写缓冲的风险说明按当前值区分：已关闭写保持原状与导入后建议，
      // 开启态写官方禁止在线关闭与 my.ini 停机改法的建议
      impact.textContent = item.available
        ? t(item.impactKey)
        : (dwFixedOn ? t('aggr.dwOffImpact') : t(item.skipNoteKey || 'aggr.naNote'));

      tr.appendChild(toggle);
      tr.appendChild(name);
      tr.appendChild(value);
      tr.appendChild(effect);
      tr.appendChild(impact);
      aggrTable.appendChild(tr);
    });
  }

  /**
   * 渲染「导入前删除数据库」配置块：勾选后展开，未预览时给出操作提示。
   *
   * <p>数据来源：第三步开关、已读取的库清单与上一次预览结果；
   * 结果去向：勾选与确认状态共同参与开始导入的阻断判断。</p>
   */
  function renderReset() {
    resetBox.hidden = !resetEnable.checked;
    if (!resetEnable.checked) { return; }
    renderResetSchemas();
    // 防抖等待自动预览期间保留「读取授权中」提示，切语言不打断
    if (!resetPreviewHasSql && !resetPreviewTimer) { resetSql.textContent = t('reset.previewEmpty'); }
  }

  /**
   * 取当前勾选的待删除数据库，顺序沿清单显示顺序。
   */
  function selectedResetDbs() {
    return resetSchemaList.filter(function (name) { return resetSelected[name]; });
  }

  /**
   * 取消尚未触发的自动预览并让在途请求结果失效。
   */
  function cancelResetPreview() {
    if (resetPreviewTimer) {
      clearTimeout(resetPreviewTimer);
      resetPreviewTimer = null;
    }
    resetPreviewSeq += 1;
  }

  /**
   * 防抖触发自动预览：连续勾选多个库时只发最后一次请求，
   * 实际请求由 {@link previewResetSql} 按序号丢弃过期响应。
   */
  function scheduleResetPreview() {
    if (resetPreviewTimer) { clearTimeout(resetPreviewTimer); }
    resetPreviewTimer = setTimeout(function () {
      resetPreviewTimer = null;
      previewResetSql();
    }, 250);
  }

  /**
   * 渲染可删除数据库清单。
   *
   * <p>数据来源：`db:listSchemas` 的只读查询结果；结果去向：勾选集合决定本次删库范围。
   * 与本次导入目标同名的项加后缀标注，避免误删正在导入的库。</p>
   */
  function renderResetSchemas() {
    var target = databaseEl.value.trim();
    resetSchemasEl.textContent = '';
    if (!resetSchemaList.length) {
      var empty = document.createElement('div');
      empty.className = 'grant-empty';
      empty.textContent = t('reset.noQuery');
      resetSchemasEl.appendChild(empty);
      updateResetCount();
      return;
    }
    resetSchemaList.forEach(function (name) {
      var label = document.createElement('label');
      label.className = 'check inline grant-user';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'reset-schema-box';
      box.value = name;
      box.checked = !!resetSelected[name];
      label.appendChild(box);
      label.appendChild(document.createTextNode(
        ' ' + name + (name === target ? ' ' + t('reset.targetMark') : '')
      ));
      resetSchemasEl.appendChild(label);
    });
    updateResetCount();
  }

  function updateResetCount() {
    resetCount.textContent = t('reset.selected', { n: selectedResetDbs().length });
  }

  /**
   * 从目标实例读取数据库清单：连接信息取自第二步表单，只读查询后可反复刷新。
   */
  async function loadResetSchemas() {
    if (!api || !api.listSchemas) { return; }
    // 重新读取清单时先取消在途的自动预览，避免旧响应覆盖读取结果
    cancelResetPreview();
    var connection = collectConnection();
    if (!connection.user) {
      resetSql.textContent = t('auth.needConnection');
      return;
    }

    resetLoadBtn.disabled = true;
    resetLoadBtn.textContent = t('reset.loading');
    try {
      var result = await api.listSchemas({ connection: connection });
      if (!result || !result.ok) {
        resetSql.textContent = t('reset.previewFailed', { msg: result ? result.message : '' });
        return;
      }
      // 重新读取后只保留仍然存在的勾选，避免把已删除的库带进本次删除
      var next = {};
      resetSchemaList = result.databases || [];
      resetSchemaList.forEach(function (name) {
        if (resetSelected[name]) { next[name] = true; }
      });
      resetSelected = next;
      resetPreviewHasSql = false;
      resetConfirm.checked = false;
      renderResetSchemas();
      updateFooter();
      // 保留的勾选仍需展示对应语句，自动重新生成预览
      if (selectedResetDbs().length) {
        resetSql.textContent = t('reset.previewing');
        scheduleResetPreview();
      } else {
        resetSql.textContent = t('reset.previewEmpty');
      }
    } catch (err) {
      resetSql.textContent = t('reset.previewFailed', { msg: err.message });
    } finally {
      resetLoadBtn.disabled = false;
      resetLoadBtn.textContent = t('reset.refresh');
    }
  }

  /**
   * 渲染「导入后自定义脚本」配置块：只控制显隐，内容由 textarea 自身维护。
   */
  function renderScript() {
    scriptBox.hidden = !scriptEnable.checked;
    if (!scriptEnable.checked) { return; }
    // 容器由隐藏变可见后 CodeMirror 需要重新测量，否则只渲染一行高度
    if (scriptEditor) {
      scriptEditor.refresh();
      scheduleScriptEditorHeight();
    }
  }

  /**
   * 预览「删除与收回授权」将执行的语句。
   *
   * <p>数据来源：主进程只读查询目标实例的库级与表级授权；结果去向：预览区展示语句。
   * 实际执行时主进程会重新枚举，这里展示的文本不参与执行。
   * 勾选变化后由 {@link scheduleResetPreview} 自动触发；连续勾选时用请求序号丢弃过期响应。</p>
   */
  async function previewResetSql() {
    if (!api || !api.previewReset) { return; }
    if (resetPreviewTimer) {
      clearTimeout(resetPreviewTimer);
      resetPreviewTimer = null;
    }
    var seq = ++resetPreviewSeq;
    var connection = collectConnection();
    if (!connection.user) {
      resetPreviewHasSql = false;
      resetSql.textContent = t('auth.needConnection');
      resetPreviewBtn.disabled = false;
      resetPreviewBtn.textContent = t('reset.preview');
      return;
    }
    var databases = selectedResetDbs();
    if (!databases.length) {
      resetPreviewHasSql = false;
      resetSql.textContent = t('reset.needSelection');
      resetPreviewBtn.disabled = false;
      resetPreviewBtn.textContent = t('reset.preview');
      return;
    }

    resetPreviewBtn.disabled = true;
    resetPreviewBtn.textContent = t('reset.previewing');
    try {
      var result = await api.previewReset({
        connection: connection,
        databases: databases,
        revoke: resetRevoke.checked
      });
      // 期间勾选又变化时旧响应已过期，丢弃避免覆盖当前选择的预览
      if (seq !== resetPreviewSeq) { return; }
      if (!result || !result.ok) {
        resetPreviewHasSql = false;
        resetSql.textContent = t('reset.previewFailed', { msg: result ? result.message : '' });
        return;
      }
      if (!result.statements || !result.statements.length) {
        resetPreviewHasSql = false;
        var skipped = (result.skipped || []).join('，');
        resetSql.textContent = skipped
          ? t('reset.previewNone', { names: skipped })
          : t('reset.previewEmpty');
        return;
      }
      resetPreviewHasSql = true;
      resetSql.innerHTML = highlightSql(result.statements.join(';\n') + ';');
      // 跳过不存在的库与读不全的授权都要显性提示，避免把不完整清单当成全部
      if (result.skipped && result.skipped.length) {
        log(t('reset.skippedNote', { names: result.skipped.join('，') }), 'warn');
      }
      (result.warnings || []).forEach(function (item) {
        log(t(item.key, item.params), item.level || 'warn');
      });
    } catch (err) {
      if (seq !== resetPreviewSeq) { return; }
      resetPreviewHasSql = false;
      resetSql.textContent = t('reset.previewFailed', { msg: err.message });
    } finally {
      if (seq === resetPreviewSeq) {
        resetPreviewBtn.disabled = false;
        resetPreviewBtn.textContent = t('reset.preview');
      }
    }
  }

  function renderVerify(verify) {
    lastVerify = verify;
    verifyBox.hidden = false;
    verifyList.textContent = '';
    statVerify.className = 'v';
    // 每次渲染先回到中性基类，避免上一轮成功的 .ok 颜色残留到失败文案上
    verifySummary.className = 'verify-h';

    if (!verify) {
      statVerify.textContent = t('verify.none');
      verifyBox.hidden = true;
      return;
    }

    if (!verify.mismatches.length) {
      statVerify.textContent = t('verify.ok', { n: verify.total, rows: verify.actualTotal.toLocaleString() });
      statVerify.className = 'v good';
      verifySummary.className = 'verify-h ok';
      verifySummary.textContent = t('verify.okDetail', { n: verify.total, rows: verify.actualTotal });
      return;
    }

    statVerify.textContent = t('verify.bad', { n: verify.mismatches.length });
    statVerify.className = 'v bad';
    verifySummary.textContent = t('verify.badDetail', { n: verify.mismatches.length });

    verify.mismatches.slice(0, 50).forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'row';
      var name = document.createElement('span');
      name.textContent = item.table;
      var expected = document.createElement('span');
      expected.textContent = t('verify.expected', { n: item.expected });
      var actual = document.createElement('span');
      actual.textContent = item.actual === null
        ? t('verify.queryFailed')
        : t('verify.actual', { n: item.actual });
      row.appendChild(name);
      row.appendChild(expected);
      row.appendChild(actual);
      verifyList.appendChild(row);
    });
  }

  if (!api) {
    scanStateEl.textContent = t('log.browserOnly');
    pickBtn.addEventListener('click', function () {
      log(t('log.browserNoFs'), 'warn');
    });
    return;
  }

  [hostEl, portEl, userEl, passwordEl, databaseEl].forEach(function (el) {
    el.addEventListener('input', function () {
      scheduleSave();
      probed = null;
      probeBox.hidden = true;
      // 连接信息或库名变了：已读取的库清单与旧预览都对应别的实例/目标，一并清掉
      cancelResetPreview();
      resetSchemaList = [];
      resetSelected = {};
      resetPreviewHasSql = false;
      resetSql.textContent = t('reset.previewEmpty');
      resetConfirm.checked = false;
      renderResetSchemas();
      renderAggr();
      updateFooter();
    });
    el.addEventListener('change', scheduleSave);
  });
  [workerSel, commitSel, splitSel].forEach(function (el) {
    // 选项变化后同步摘要，避免停留在进入第三步时的旧值
    el.addEventListener('change', function () {
      scheduleSave();
      if (step === 2) { updateSummary(); }
    });
  });
  selectAll.addEventListener('change', function () {
    if (!visibleTables.length) { return; }
    var wantSelect = selectAll.checked;
    visibleTables.forEach(function (table) {
      if (wantSelect) { selectedTables.add(table.name); }
      else { selectedTables.delete(table.name); }
    });
    renderTableList();
    updateFooter();
  });
  invertBtn.addEventListener('click', function () {
    if (!visibleTables.length) { return; }
    visibleTables.forEach(function (table) {
      if (selectedTables.has(table.name)) { selectedTables.delete(table.name); }
      else { selectedTables.add(table.name); }
    });
    renderTableList();
    updateFooter();
  });
  tableSearch.addEventListener('input', renderTableList);
  tableWrap.addEventListener('click', onSortClick);
  // 逐项开关变化：勾选集合写入 aggrSelection 并保存，再刷新按钮态与摘要
  aggrTable.addEventListener('change', function (event) {
    if (!event.target || event.target.className.indexOf('aggr-item') < 0) { return; }
    aggrSelection = aggrSelected();
    if (!aggrSelection.length) { aggrAuth.checked = false; }
    scheduleSave();
    updateFooter();
    if (step === 2) { updateSummary(); }
  });
  aggrAuth.addEventListener('change', updateFooter);

  resetEnable.addEventListener('change', function () {
    if (!resetEnable.checked) {
      resetConfirm.checked = false;
      cancelResetPreview();
    }
    renderReset();
    scheduleSave();
    updateFooter();
    if (step === 2) { updateSummary(); }
    // 重新打开开关时，若之前读取的库仍有勾选，自动生成对应预览
    if (resetEnable.checked && selectedResetDbs().length) {
      resetSql.textContent = t('reset.previewing');
      scheduleResetPreview();
    }
  });
  resetRevoke.addEventListener('change', function () {
    // 收回范围变了，旧预览与实际语句不再对应，确认也需重新做
    resetPreviewHasSql = false;
    resetSql.textContent = t('reset.previewEmpty');
    resetConfirm.checked = false;
    scheduleSave();
    updateFooter();
    // 已勾选数据库时按新的收回范围自动重新预览
    if (resetEnable.checked && selectedResetDbs().length) {
      resetSql.textContent = t('reset.previewing');
      scheduleResetPreview();
    }
  });
  resetLoadBtn.addEventListener('click', loadResetSchemas);
  resetSchemasEl.addEventListener('change', function (event) {
    if (String(event.target.className || '').indexOf('reset-schema-box') < 0) { return; }
    var name = event.target.value;
    if (event.target.checked) { resetSelected[name] = true; }
    else { delete resetSelected[name]; }
    // 选择变了，旧预览与实际语句不再对应，确认需重做
    resetPreviewHasSql = false;
    resetSql.textContent = t('reset.previewEmpty');
    resetConfirm.checked = false;
    updateResetCount();
    updateFooter();
    // 勾选变化后自动预览；仍有勾选时显示读取中提示，空选择回到提示文案
    if (selectedResetDbs().length) {
      resetSql.textContent = t('reset.previewing');
      scheduleResetPreview();
    } else {
      cancelResetPreview();
      resetPreviewBtn.disabled = false;
      resetPreviewBtn.textContent = t('reset.preview');
    }
  });
  resetPreviewBtn.addEventListener('click', previewResetSql);
  resetConfirm.addEventListener('change', updateFooter);

  scriptEnable.addEventListener('change', function () {
    if (!scriptEnable.checked) {
      scriptConfirm.checked = false;
      showScriptError(null);
    }
    renderScript();
    scheduleSave();
    updateFooter();
    if (step === 2) { updateSummary(); }
  });
  // 编辑器与原生 textarea 的事件名不同，但都归结为同一组「保存 + 重算按钮态」动作
  if (scriptEditor) {
    scriptEditor.on('change', function () {
      showScriptError(null);
      scheduleScriptEditorHeight();
      scheduleSave();
      updateFooter();
      if (step === 2) { updateSummary(); }
    });
  } else {
    scriptText.addEventListener('input', function () {
      showScriptError(null);
      scheduleSave();
      updateFooter();
      if (step === 2) { updateSummary(); }
    });
  }
  scriptRemember.addEventListener('change', scheduleSave);
  scriptConfirm.addEventListener('change', updateFooter);
  // 窗口宽度变化会改变长 SQL 的折行行数：等 CodeMirror 自身完成 resize 刷新后再同步高度
  window.addEventListener('resize', function () {
    if (!scriptEditor || !scriptEnable.checked) { return; }
    clearTimeout(scriptHeightTimer);
    scriptHeightTimer = setTimeout(function () {
      scriptEditor.refresh();
      syncScriptEditorHeight();
    }, 160);
  });

  authEnable.addEventListener('change', function () {
    if (!authEnable.checked) { authConfirm.checked = false; }
    refreshAuthPreview();
    scheduleSave();
    updateFooter();
  });
  authListEl.addEventListener('input', function (event) {
    var cls = String(event.target.className || '');
    if (cls.indexOf('auth-user') < 0 && cls.indexOf('auth-pass') < 0) { return; }
    scheduleSave();
    scheduleAuthPreview();
    updateFooter();
  });
  authListEl.addEventListener('change', function (event) {
    var cls = String(event.target.className || '');
    var isPerm = cls.indexOf('auth-perm') >= 0;
    if (!isPerm && cls.indexOf('auth-preset') < 0 && cls.indexOf('auth-host') < 0) { return; }
    // 切换场景即回到该场景的预设勾选；权限或主机变化不动场景与预设
    if (cls.indexOf('auth-preset') >= 0) {
      resetPermissionBlock(event.target.closest('.auth-item'), event.target.value);
    }
    scheduleSave();
    scheduleAuthPreview();
    updateFooter();
  });
  authListEl.addEventListener('click', function (event) {
    var cls = String(event.target.className || '');
    if (cls.indexOf('auth-gen') >= 0) {
      var pass = event.target.parentNode.querySelector('.auth-pass');
      if (pass) { pass.value = randomPassword(); }
      scheduleAuthPreview();
      updateFooter();
      return;
    }
    if (cls.indexOf('auth-remove') >= 0) {
      var accounts = collectAuthAccounts();
      accounts.splice(Number(event.target.getAttribute('data-index')), 1);
      renderAuthAccounts(accounts);
      scheduleSave();
    }
  });
  authAddBtn.addEventListener('click', function () {
    var accounts = collectAuthAccounts();
    accounts.push(emptyAccount());
    renderAuthAccounts(accounts);
    scheduleSave();
  });
  authConfirm.addEventListener('change', updateFooter);

  grantEnable.addEventListener('change', function () {
    if (!grantEnable.checked) { grantConfirm.checked = false; }
    refreshGrantPreview();
    scheduleSave();
    updateFooter();
  });
  grantQueryBtn.addEventListener('click', queryGrantUsers);
  grantSearchEl.addEventListener('input', renderGrantUsers);
  grantPresetSel.addEventListener('change', function () {
    scheduleSave();
    refreshGrantPreview();
  });
  grantConfirm.addEventListener('change', updateFooter);
  grantUsersEl.addEventListener('change', function (event) {
    if (String(event.target.className || '').indexOf('grant-user-box') < 0) { return; }
    var key = event.target.value;
    if (event.target.checked) { grantSelected[key] = true; }
    else { delete grantSelected[key]; }
    refreshGrantPreview();
    updateFooter();
  });
  verifyChk.addEventListener('change', function () {
    if (step === 2) { updateSummary(); }
  });
  // 详细日志开关已迁入全局设置弹窗：切换后同步保存并刷新摘要
  if (detailLogSwitch) {
    detailLogSwitch.addEventListener('change', function () {
      scheduleSave();
      if (step === 2) { updateSummary(); }
    });
  }

  /* ===== 全局设置弹窗：事件绑定 ===== */

  /**
   * 打开设置弹窗：控件选中态先同步为当前偏好，再展示；
   * 同时触发系统字体枚举（queryLocalFonts 需要用户激活，点击事件内调用正合适），
   * 枚举完成后异步填充字体下拉，首开先显示内置项与常见候选。
   */
  function openSettings() {
    syncSettingsControls();
    settingsModal.hidden = false;
    loadSystemFonts();
  }

  function closeSettings() {
    settingsModal.hidden = true;
  }

  if (settingsBtn) { settingsBtn.addEventListener('click', openSettings); }
  if (settingsClose) { settingsClose.addEventListener('click', closeSettings); }
  if (settingsModal) {
    settingsModal.addEventListener('click', function (event) {
      if (event.target === settingsModal) { closeSettings(); }
    });
  }
  // Esc 关闭：与关于弹窗共用同一个按键监听入口，此处补充本弹窗分支
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && settingsModal && !settingsModal.hidden) { closeSettings(); }
  });

  // 主题切换：立即应用并落盘；切主题不改任何导入参数
  if (themeSeg) {
    themeSeg.addEventListener('click', function (event) {
      var value = event.target.getAttribute && event.target.getAttribute('data-v');
      if (!value) { return; }
      appearance.theme = value;
      applyAppearance();
      syncSettingsControls();
      scheduleSave();
    });
  }
  // 语言切换：复用现有 switchLocale，同时同步本弹窗的分段选中态
  if (langSeg) {
    langSeg.addEventListener('click', function (event) {
      var value = event.target.getAttribute && event.target.getAttribute('data-v');
      if (!value || value === window.i18n.getLocale()) { return; }
      switchLocale(value).then(syncSettingsControls);
    });
  }
  if (uiFontSel) {
    uiFontSel.addEventListener('change', function () {
      appearance.uiFont = uiFontSel.value;
      applyAppearance();
      scheduleSave();
    });
  }
  if (uiSizeSel) {
    uiSizeSel.addEventListener('change', function () {
      appearance.uiSize = uiSizeSel.value;
      applyAppearance();
      scheduleSave();
    });
  }
  if (codeFontSel) {
    codeFontSel.addEventListener('change', function () {
      appearance.codeFont = codeFontSel.value;
      applyAppearance();
      scheduleSave();
    });
  }
  if (codeSizeSel) {
    codeSizeSel.addEventListener('change', function () {
      // 下拉枚举值即最终 px 数值，直接采用；applyAppearance 统一加单位
      appearance.codeSize = String(parseFloat(codeSizeSel.value) || 10);
      applyAppearance();
      scheduleSave();
    });
  }
  // 激进参数总开关：开启/关闭第三步的逐项配置区；关闭只隐藏入口，不清已保存勾选
  if (advancedSwitch) {
    advancedSwitch.addEventListener('change', function () {
      advancedOn = advancedSwitch.checked;
      advancedOnSet = true;
      if (advancedSwitch.checked) {
        if (aggrOffNote) { aggrOffNote.hidden = true; }
        renderAggr();
        updateFooter();
        if (step === 2) { updateSummary(); }
      } else {
        renderAdvancedState();
      }
      scheduleSave();
    });
  }
  // 第三步「去开启」入口：直接打开设置弹窗并触发字体枚举
  if (aggrOpenSettings) {
    aggrOpenSettings.addEventListener('click', openSettings);
  }

  for (var s = 0; s < stepButtons.length; s++) {
    stepButtons[s].addEventListener('click', function () {
      if (importing) { return; }
      var target = Number(this.getAttribute('data-step'));
      if (target > 0 && !scanResult) { return; }
      showStep(target);
    });
  }

  prevBtn.addEventListener('click', function () {
    if (typeof step === 'number' && step > 0) { showStep(step - 1); }
  });

  nextBtn.addEventListener('click', function () {
    if (step === 'run') {
      if (!importing) { showStep(0); }
      return;
    }
    if (step < 2) { showStep(step + 1); return; }
    startImport();
  });

  // 导入完成后的退出入口：关闭窗口后由 window-all-closed 退出应用
  closeBtn.addEventListener('click', function () {
    window.close();
  });

  api.onScanProgress(function (p) {
    if (!scanning) { return; }
    setProgress(p.bytesRead / p.total);
    statTables.textContent = p.tables;
    statInserts.textContent = p.inserts.toLocaleString();
    scanStateEl.textContent = t('scan.scanning') + ' ' + pctEl.textContent;
  });

  api.onImportProgress(function (p) {
    if (!importing && step !== 'run') { return; }

    if (p.phase === 'VERIFY') {
      statState.textContent = t('run.verify');
      return;
    }

    // 索引补建阶段：进度沿用已 100% 的灌数结果，只切换状态文案
    if (p.phase === 'INDEX') {
      statState.textContent = t('run.index');
      return;
    }

    if (p.phase === 'DDL') {
      var ddlRatio = p.total ? p.done / p.total : 0;
      setProgress(ddlRatio);
      statState.textContent = t('run.ddl');
      return;
    }

    workerState[p.workerIndex] = { done: p.workerProcessed, total: p.workerTotal };
    renderWorkers();

    var done = 0;
    var total = 0;
    for (var i = 0; i < workerState.length; i++) {
      if (workerState[i]) {
        done += workerState[i].done;
        total += workerState[i].total;
      }
    }
    setProgress(total ? done / total : 0);
    statState.textContent = t('run.data');
  });

  api.onImportWorkers(function (list) {
    workerTimes = list || [];
    renderWorkers();
  });

  api.onImportLog(function (data) {
    // 主进程日志级别映射：info、ok、warn、error 各自对应独立颜色类，未知级别归入 info
    log(data && data.message, data && data.level);
  });

  pickBtn.addEventListener('click', async function () {
    if (scanning || importing) { return; }

    var file = await api.selectFile();
    if (!file) { return; }
    if (file.error) {
      log(file.error, 'warn');
      return;
    }

    selectedFile = file;
    scanResult = null;
    selectedTables = new Set();
    pickBtn.hidden = true;
    fileRow.hidden = false;
    fiName.textContent = file.name;
    fiMeta.textContent = fmtSize(file.size) + ' · ' + t('scan.scanning');
    tableToolbar.hidden = true;
    tableWrap.hidden = true;
    tableBody.textContent = '';
    tableSearch.value = '';
    statSize.textContent = fmtSize(file.size);
    setRunState(t('scan.scanning'));
    scanStateEl.hidden = false;
    scanStateEl.textContent = t('scan.scanning');
    setProgress(0);
    scanning = true;
    updateFooter();
    log(t('log.selectedFile', { name: file.name, size: fmtSize(file.size) }));

    try {
      var result = await api.scanFile(file.filePath);
      scanResult = result;
      selectedTables = new Set(result.tableList.map(function (t) { return t.name; }));
      setProgress(1);
      statTables.textContent = result.tables;
      statInserts.textContent = result.inserts.toLocaleString();
      fiMeta.textContent = t('file.meta', {
        size: fmtSize(result.total),
        tables: result.tables,
        inserts: result.inserts.toLocaleString()
      });
      scanStateEl.hidden = true;
      tableToolbar.hidden = false;
      tableWrap.hidden = false;
      renderTableList();
      log(t('log.scanDone', { tables: result.tables, inserts: result.inserts.toLocaleString() }), 'ok');
    } catch (err) {
      fiMeta.textContent = fmtSize(file.size) + ' · ' + t('scan.failed');
      scanStateEl.hidden = false;
      scanStateEl.textContent = err.message;
      log(t('log.scanFailed', { msg: err.message }), 'error');
    } finally {
      scanning = false;
      updateFooter();
    }
  });

  probeBtn.addEventListener('click', async function () {
    if (importing) { return; }
    var connection = collectConnection();
    if (!connection.user) {
      probeBox.hidden = false;
      probeBox.textContent = t('conn.needUser');
      return;
    }

    probeBtn.disabled = true;
    probeBtn.textContent = t('conn.testing');
    probeBox.hidden = false;
    probeBox.textContent = t('conn.testing');

    try {
      var result = await api.probeServer(connection);
      if (!result.ok) {
        probeBox.textContent = '';
        var err = document.createElement('span');
        err.className = 'err';
        err.textContent = t('conn.failed', { msg: result.message });
        probeBox.appendChild(err);
        probed = null;
      } else {
        probed = result;
        renderProbe(result);
      }
      // 重渲染前先收下用户在当前开关上的勾选；首次探测时表格还是空的，保留已保存的集合
      if (aggrTable.querySelector('input.aggr-item')) {
        aggrSelection = aggrSelected();
      }
      renderAggr();
      updateFooter();
    } catch (err) {
      probeBox.textContent = t('conn.failed', { msg: err.message });
      probed = null;
    } finally {
      probeBtn.disabled = false;
      probeBtn.textContent = t('conn.test');
    }
  });

  async function startImport() {
    if (importing || !selectedFile || !scanResult || selectedTables.size === 0) { return; }

    var connection = collectConnection();
    if (!connection.user || !connection.database) {
      log(t('log.needConn'), 'warn');
      showStep(1);
      return;
    }

    var aggrPicked = aggrSelected();
    // 激进模式生效条件：总开关开启（advancedEnabled）且有勾选项；开关关闭时
    // 即使残留勾选集合也不执行任何 SET GLOBAL，避免「以为关了还在改实例参数」
    var aggressive = advancedEnabled() && aggrPicked.length > 0;
    if (aggressive) {
      if (!probed) {
        log(t('log.aggrProbe'), 'warn');
        showStep(1);
        return;
      }
      if (!aggrAuth.checked) {
        log(t('log.aggrAuth'), 'warn');
        return;
      }
    }

    if (authEnable.checked) {
      var pendingAccounts = collectAuthAccounts();
      var incompleteAccount = pendingAccounts.some(function (account) {
        return !account.user || !account.hosts.length || !account.password;
      });
      var noPermission = pendingAccounts.some(function (account) { return !account.permissions.length; });
      if (incompleteAccount) { log(t('auth.needComplete'), 'warn'); showStep(2); return; }
      if (noPermission) { log(t('auth.needPermission'), 'warn'); showStep(2); return; }
      if (!authConfirm.checked) { log(t('auth.needConfirm'), 'warn'); showStep(2); return; }
    }

    if (grantEnable.checked) {
      if (!selectedGrantUsers().length) { log(t('grant.needUser'), 'warn'); showStep(2); return; }
      if (!grantConfirm.checked) { log(t('grant.needConfirm'), 'warn'); showStep(2); return; }
    }

    if (resetEnable.checked) {
      if (!selectedResetDbs().length) { log(t('reset.needSelection'), 'warn'); showStep(2); return; }
      if (!resetConfirm.checked) { log(t('reset.needConfirm'), 'warn'); showStep(2); return; }
    }

    if (scriptEnable.checked) {
      if (!scriptValue().trim()) { log(t('script.needText'), 'warn'); showStep(2); return; }
      if (!scriptConfirm.checked) { log(t('script.needConfirm'), 'warn'); showStep(2); return; }
      // 客户端命令与 USE 在这里拦下：实际执行前主进程还会再校验一次
      if (api && api.checkScript) {
        var scriptCheck = await api.checkScript({ script: scriptValue() });
        if (scriptCheck && !scriptCheck.ok) {
          showScriptError(scriptCheck);
          log(scriptBlockText(scriptCheck), 'warn');
          showStep(2);
          return;
        }
      }
    }
    showScriptError(null);

    api.saveSettings(collectSettings());

    importing = true;
    // 运行页左下角实时显示已用时：每秒刷新一次，导入结束或失败时由 finally 停止
    importStartedAt = Date.now();
    if (importTimer) { clearInterval(importTimer); }
    importTimer = setInterval(function () {
      if (!importing) { return; }
      footNote.textContent = t('foot.elapsed', { t: formatElapsed(Date.now() - importStartedAt) });
    }, 1000);
    workerState = [];
    workerTimes = [];
    renderWorkers();
    setProgress(0);
    setRunState(t('run.preparing'));
    statVerify.textContent = '—';
    statVerify.className = 'v';
    verifyBox.hidden = true;
    clearLogPanel();
    showStep('run');
    log(t('log.start', { file: selectedFile.name, db: connection.database }));

    try {
      var result = await api.startImport({
        filePath: selectedFile.filePath,
        connection: connection,
        tables: Array.from(selectedTables),
        auth: authPayload(),
        grant: grantPayload(),
        options: {
          commitMB: Number(commitSel.value) || 100,
          splitMB: Number(splitSel.value) || 0,
          workerCount: Number(workerSel.value) || 1,
          aggressive: aggressive,
          // 逐项独立开关：总开关开启时才提交勾选集合，主进程只对命中的项执行 SET GLOBAL；
          // 开关关闭提交空集合，双保险防止主进程侧残留执行路径
          aggrSelected: aggressive ? aggrPicked : [],
          aggrAuthorized: aggressive && aggrAuth.checked,
          verify: verifyChk.checked,
          detailLog: detailLogSwitch.checked,
          // 确认状态随本次请求一起提交：主进程据此判断是否允许执行写操作
          resetDb: resetEnable.checked,
          resetRevoke: resetRevoke.checked,
          resetDbs: selectedResetDbs(),
          resetAuthorized: resetEnable.checked && resetConfirm.checked,
          postScript: scriptEnable.checked ? scriptValue() : '',
          postScriptAuthorized: scriptEnable.checked && scriptConfirm.checked
        }
      });

      if (result.ok) {
        setProgress(1);
        var durationText = result.durationMs ? ' · ' + t('run.total', { t: fmtDuration(result.durationMs) }) : '';
        setRunState((result.stopped ? t('run.stopped') : t('run.done')) + durationText, result.stopped ? 'warn' : 'ok');
        log(t('log.done', { workers: result.workerCount, inserts: result.inserts }) + durationText +
          (result.stopped ? t('log.stoppedSuffix') : ''), 'ok');
        for (var i = 0; i < workerState.length; i++) {
          if (workerState[i]) { workerState[i].done = workerState[i].total; }
        }
        renderWorkers();
        renderVerify(result.verify);
      } else {
        setRunState(t('run.failed'), 'danger');
        workerState = [];
        renderWorkers();
        log(t('log.failed', { msg: result.message }), 'error');
      }
    } catch (err) {
      setRunState(t('run.failed'), 'danger');
      log(t('log.failed', { msg: err.message }), 'error');
    } finally {
      importing = false;
      if (importTimer) { clearInterval(importTimer); importTimer = null; }
      updateSteps();
      updateFooter();
    }
  }

  stopBtn.addEventListener('click', async function () {
    if (!importing) { return; }
    log(t('log.stopRequested'), 'warn');
    try {
      await api.stopImport();
    } catch (err) {
      log(t('log.stopFailed', { msg: err.message }), 'warn');
    }
  });

  repick.addEventListener('click', function () { pickBtn.click(); });

  /**
   * 切换界面语言：同步主进程 locale、重译静态文案，并重渲染所有动态区域。
   */
  async function switchLocale(next) {
    await api.setLocale(next);
    window.i18n.setMessages(next, api.getMessages());
    window.i18n.applyStatic();
    document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
    renderTableList();
    updateSummary();
    updateFooter();
    renderWorkers();
    if (probed) { renderProbe(probed); }
    renderAggr();
    // 激进总开关关闭时的提示行文案随语言重译
    if (aggrOffNote && aggrOffNote.hidden === false) { renderAdvancedState(); }
    renderReset();
    renderScript();
    renderVerify(lastVerify);
    renderAuthAccounts(collectAuthAccounts());
    renderGrantPreset();
    renderGrantUsers();
    refreshGrantPreview();
    loadRecommend(false);
    // 设置弹窗若正打开，分段选中态与控件文案随语言刷新
    if (settingsModal && !settingsModal.hidden) { syncSettingsControls(); }
    // 关于弹窗若正打开，随语言切换重译其字段；更新状态行由事件驱动，不在此重置
    if (!aboutModal.hidden) { openAbout(); }
  }

  /**
   * 关于弹窗的应用信息缓存与更新状态。
   *
   * <p>aboutInfo 首次打开弹窗时取一次并复用；updateState 记录本次检查的分发形态、
   * 最新版本与下载页地址，供状态文字点击时决定「打开下载页」还是「立即安装」。</p>
   */
  var aboutInfo = null;
  var updateState = { mode: '', latest: '', url: '', state: '' };

  /**
   * 取应用信息：版本、简介、仓库与发布页地址、运行环境版本与两份协议原文。
   *
   * <p>数据来源：主进程 app:about；失败时返回 null，弹窗按缺失提示展示，不阻断打开。</p>
   */
  async function loadAbout() {
    if (!aboutInfo && api && api.getAbout) {
      try { aboutInfo = await api.getAbout(); } catch (err) { aboutInfo = null; }
    }
    return aboutInfo;
  }

  /**
   * 更新状态行的展示：文字与语义级别（ok 表示可点击的后续动作，warn 表示失败）。
   */
  function setUpdateStatus(text, level) {
    updateStatus.textContent = text || '';
    updateStatus.className = 'about-status' + (level ? ' ' + level : '');
  }

  /**
   * 打开关于弹窗：展示版本、简介、仓库与许可、运行环境、更新入口与两份协议全文。
   *
   * <p>数据来源：主进程 app:about；结果去向：弹窗各字段与两个折叠区。
   * 协议文件缺失时显示对应缺失提示，其余信息照常展示。</p>
   */
  async function openAbout() {
    await loadAbout();
    aboutName.textContent = t('app.name') + (aboutInfo && aboutInfo.version ? ' ' + aboutInfo.version : '');
    aboutDesc.textContent = aboutInfo && aboutInfo.description ? aboutInfo.description : '';
    aboutRepo.textContent = t('about.repo');
    aboutReleases.textContent = t('about.releases');
    aboutLicense.textContent = aboutInfo && aboutInfo.license
      ? t('about.licenseName', { license: aboutInfo.license })
      : '';
    aboutEnv.textContent = aboutInfo && aboutInfo.versions
      ? t('about.env', {
        electron: aboutInfo.versions.electron,
        chrome: aboutInfo.versions.chrome,
        node: aboutInfo.versions.node
      })
      : '';
    appLicenseText.textContent = aboutInfo && aboutInfo.appLicense
      ? aboutInfo.appLicense
      : t('about.licenseMissing');
    licenseText.textContent = aboutInfo && aboutInfo.fontLicense
      ? aboutInfo.fontLicense
      : t('about.licenseMissing');
    aboutModal.hidden = false;
  }

  /**
   * 打开外部链接：地址由主进程校验域名，失败时只提示，不影响当前弹窗。
   */
  async function openExternal(url) {
    if (!url || !api || !api.openExternal) { return; }
    try {
      var result = await api.openExternal(url);
      if (result && !result.ok) { log(t('about.openFailed'), 'warn'); }
    } catch (err) {
      log(t('about.openFailed'), 'warn');
    }
  }

  /**
   * 检查更新：便携版直接比对远端版本并给出去下载页的入口；
   * 安装版交给主进程后台下载，进度与就绪状态经 update:event 推送。
   */
  async function runUpdateCheck() {
    if (!api || !api.checkUpdate) {
      setUpdateStatus(t('about.updateUnsupported'), 'warn');
      return;
    }
    updateCheck.disabled = true;
    setUpdateStatus(t('about.checking'), '');
    try {
      var result = await api.checkUpdate();
      if (!result || !result.ok) {
        if (result && result.reason === 'devMode') {
          setUpdateStatus(t('about.devMode'), 'warn');
        } else {
          setUpdateStatus(t('about.checkFailed', {
            msg: (result && (result.message || result.reason)) || ''
          }), 'warn');
        }
        return;
      }
      if (result.mode === 'installer') {
        updateState = { mode: 'installer', latest: '', url: '', state: 'checking' };
        return;
      }
      updateState = {
        mode: 'portable',
        latest: result.latest || '',
        url: result.url || '',
        state: result.hasUpdate ? 'found' : 'none'
      };
      setUpdateStatus(
        result.hasUpdate
          ? t('about.updateFound', { version: result.latest || '' })
          : t('about.upToDate'),
        result.hasUpdate ? 'ok' : ''
      );
    } catch (err) {
      setUpdateStatus(t('about.checkFailed', { msg: err.message || '' }), 'warn');
    } finally {
      updateCheck.disabled = false;
    }
  }

  aboutBtn.addEventListener('click', openAbout);
  repoBtn.addEventListener('click', async function () {
    var info = await loadAbout();
    await openExternal(info && info.repoUrl);
  });
  aboutRepo.addEventListener('click', function () { openExternal(aboutInfo && aboutInfo.repoUrl); });
  aboutReleases.addEventListener('click', function () { openExternal(aboutInfo && aboutInfo.releasesUrl); });
  updateCheck.addEventListener('click', runUpdateCheck);
  // 状态文字承担后续动作：便携版发现新版本时打开下载页，安装版就绪且导入已结束时可立即安装
  updateStatus.addEventListener('click', async function () {
    if (updateState.mode === 'portable' && updateState.url) {
      await openExternal(updateState.url);
      return;
    }
    if (updateState.mode === 'installer' && updateState.state === 'ready-busy' && api && api.installUpdate) {
      var result = await api.installUpdate();
      if (!result || !result.ok) {
        setUpdateStatus(
          result && result.reason === 'busy'
            ? t('about.updateBusy')
            : t('about.updateFailed', { msg: (result && (result.message || result.reason)) || '' }),
          'warn'
        );
      }
    }
  });
  // 安装版下载进度与就绪状态由主进程推送，这里只负责展示
  if (api && api.onUpdateEvent) {
    api.onUpdateEvent(function (payload) {
      var state = payload && payload.state ? payload.state : '';
      updateState.state = state;
      if (state === 'available') {
        setUpdateStatus(t('about.updateAvailable', { version: payload.version || '' }), '');
      } else if (state === 'downloading') {
        setUpdateStatus(t('about.updateDownloading', { percent: payload.percent || 0 }), '');
      } else if (state === 'none') {
        setUpdateStatus(t('about.upToDate'), '');
      } else if (state === 'ready') {
        setUpdateStatus(t('about.updateReady'), 'ok');
      } else if (state === 'ready-busy') {
        setUpdateStatus(t('about.updateReadyBusy'), 'ok');
      } else if (state === 'error') {
        setUpdateStatus(t('about.updateFailed', { msg: payload.message || '' }), 'warn');
      }
    });
  }
  aboutClose.addEventListener('click', function () { aboutModal.hidden = true; });
  aboutModal.addEventListener('click', function (event) {
    if (event.target === aboutModal) { aboutModal.hidden = true; }
  });
  // 设置弹窗的 Esc 关闭在上方事件绑定段注册；此处保留关于弹窗分支

  window.i18n.applyStatic();
  renderGrantPreset();
  initSettings().then(function (saved) {
    // 首次使用（没有保存过 worker 选项）时直接采用本机推荐值
    loadRecommend(!(saved && saved.workerCount));
  });
  showStep(0);
})();