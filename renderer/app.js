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
  var verifyChk = document.getElementById('verifyChk');
  var aggrEl = document.getElementById('aggr');
  var aggrBox = document.getElementById('aggrBox');
  var aggrHint = document.getElementById('aggrHint');
  var aggrTable = document.getElementById('aggrTable');
  var aggrAuth = document.getElementById('aggrAuth');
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
  var langBtn = document.getElementById('langBtn');
  var repoBtn = document.getElementById('repoBtn');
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
    if (scriptEditor) { scriptEditor.setValue(text); }
    else { scriptText.value = text; }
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

  function log(msg, level) {
    var now = new Date();
    var ts = String(now.getHours()).padStart(2, '0') + ':' +
      String(now.getMinutes()).padStart(2, '0') + ':' +
      String(now.getSeconds()).padStart(2, '0');
    var line = document.createElement('div');
    var time = document.createElement('span');
    time.className = 't';
    time.textContent = ts;
    var body = document.createElement('span');
    body.className = level || '';
    body.textContent = msg;
    line.appendChild(time);
    line.appendChild(body);
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function setProgress(ratio) {
    var pct = Math.min(100, Math.max(0, ratio * 100));
    bigFill.style.width = pct + '%';
    pctEl.textContent = pct.toFixed(1) + '%';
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
    for (var i = 0; i < workerState.length; i++) {
      var w = workerState[i];
      var pct = w && w.total ? Math.min(100, Math.round(w.done / w.total * 100)) : 0;
      var row = document.createElement('div');
      row.className = 'worker';

      var name = document.createElement('div');
      name.className = 'wn';
      name.textContent = 'worker ' + (i + 1);

      var track = document.createElement('div');
      track.className = 'wt';
      var fill = document.createElement('div');
      fill.className = 'wf' + (pct >= 100 ? ' done' : '');
      fill.style.width = pct + '%';
      track.appendChild(fill);

      var text = document.createElement('div');
      text.className = 'ws';
      text.textContent = w ? pct + '%' : t('workers.pending');

      var duration = document.createElement('div');
      duration.className = 'wd';
      duration.textContent = workerTimes[i] ? fmtDuration(workerTimes[i].ms) : '';

      row.appendChild(name);
      row.appendChild(track);
      row.appendChild(text);
      row.appendChild(duration);
      workersEl.appendChild(row);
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
      aggressive: aggrEl.checked,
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
      aggrEl.checked = !!s.aggressive;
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
   * 读取宿主机资源推荐值：在下拉框标注推荐项，未保存过选项时直接选中推荐值。
   *
   * <p>数据来源：主进程读取的 CPU 核数与内存；结果去向：worker/提交阈值下拉与依据说明。</p>
   */
  async function loadRecommend(applyDefaults) {
    if (!api || !api.getRecommend) { return; }
    try {
      recommend = await api.getRecommend();
    } catch (err) {
      return;
    }
    if (!recommend) { return; }

    [workerSel, commitSel].forEach(function (sel, selIndex) {
      var target = selIndex === 0 ? recommend.workers : recommend.commitMB;
      for (var i = 0; i < sel.options.length; i++) {
        var value = Number(sel.options[i].value);
        sel.options[i].textContent = sel.options[i].value + (value === target ? t('opt.recommendSuffix') : '');
      }
    });

    optNote.hidden = false;
    optNote.textContent = t('opt.recommendNote', {
      w: recommend.workers,
      c: recommend.commitMB,
      cpu: recommend.cpus,
      mem: recommend.totalGB,
      free: recommend.freeGB
    });

    if (applyDefaults) {
      workerSel.value = String(recommend.workers);
      commitSel.value = String(recommend.commitMB);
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

  var SQL_KEYWORDS = /^(CREATE|USER|IF|NOT|EXISTS|IDENTIFIED|BY|GRANT|ON|TO|SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|INDEX|VIEW|TRIGGER|REFERENCES|EXECUTE|LOCK|TABLES|ROUTINE|EVENT|TEMPORARY|PRIVILEGES|ALL)$/i;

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
    for (var i = 0; i < stepButtons.length; i++) {
      var index = Number(stepButtons[i].getAttribute('data-step'));
      stepButtons[i].classList.toggle('on', step === index);
      stepButtons[i].classList.toggle('done', typeof step === 'number' && index < step);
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
      footNote.textContent = importing ? '' : t('foot.done');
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
      var blocked = (aggrEl.checked && (!probed || !aggrAuth.checked)) ||
        authBlocked || grantBlocked || resetBlocked || scriptBlocked;
      nextBtn.disabled = importing || !scanResult || blocked;
      if (resetBlocked) {
        footNote.textContent = resetChosen ? t('reset.needConfirm') : t('reset.needSelection');
      } else if (scriptMissing) {
        footNote.textContent = t('script.needText');
      } else if (scriptBlocked) {
        footNote.textContent = t('script.needConfirm');
      } else if ((authBlocked || grantBlocked) && !(aggrEl.checked && !probed)) {
        if (permMissing) { footNote.textContent = t('auth.needPermission'); }
        else if (authIncomplete) { footNote.textContent = t('auth.needComplete'); }
        else if (authEnable.checked && !authConfirm.checked) { footNote.textContent = t('auth.needConfirm'); }
        else if (grantMissing) { footNote.textContent = t('grant.needUser'); }
        else { footNote.textContent = t('grant.needConfirm'); }
      } else {
        footNote.textContent = aggrEl.checked && !probed
          ? t('foot.aggrProbe')
          : (aggrEl.checked && !aggrAuth.checked ? t('foot.aggrAuth') : '');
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
      if (step === 2) { updateSummary(); }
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
        verify: verifyChk.checked ? t('state.on') : t('state.off'),
        aggr: aggrEl.checked ? t('state.on') : t('state.off'),
        reset: resetEnable.checked ? t('state.on') : t('state.off'),
        script: scriptEnable.checked ? t('state.on') : t('state.off')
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
   * 渲染激进模式预览：每项参数当前值、目标值与是否可执行。
   */
  function renderAggr() {
    aggrBox.hidden = !aggrEl.checked;
    if (!aggrEl.checked) { return; }

    aggrTable.textContent = '';
    if (!probed) {
      aggrHint.textContent = t('aggr.hintNoProbe');
      return;
    }

    aggrHint.textContent = t('aggr.hint');

    var head = document.createElement('tr');
    [t('aggr.param'), t('aggr.current'), t('aggr.target'), t('aggr.note')].forEach(function (text) {
      var th = document.createElement('th');
      th.textContent = text;
      head.appendChild(th);
    });
    aggrTable.appendChild(head);

    (probed.aggressive || []).forEach(function (item) {
      var tr = document.createElement('tr');
      var name = document.createElement('td');
      name.className = 'mono';
      name.textContent = item.name;

      var current = document.createElement('td');
      current.className = 'mono';
      current.textContent = item.current === null ? '—' : formatAggrValue(item.name, item.current);

      var target = document.createElement('td');
      target.className = 'mono' + (item.available ? '' : ' na');
      target.textContent = item.available ? formatAggrValue(item.name, item.target) : t('aggr.na');

      var note = document.createElement('td');
      note.className = item.available ? 'note' : 'note na';
      note.textContent = item.available ? t(item.noteKey) : t('aggr.naNote');

      tr.appendChild(name);
      tr.appendChild(current);
      tr.appendChild(target);
      tr.appendChild(note);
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
    if (!resetPreviewHasSql) { resetSql.textContent = t('reset.previewEmpty'); }
  }

  /**
   * 取当前勾选的待删除数据库，顺序沿清单显示顺序。
   */
  function selectedResetDbs() {
    return resetSchemaList.filter(function (name) { return resetSelected[name]; });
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
      resetSql.textContent = t('reset.previewEmpty');
      resetConfirm.checked = false;
      renderResetSchemas();
      updateFooter();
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
    if (scriptEditor) { scriptEditor.refresh(); }
  }

  /**
   * 预览「删除与收回授权」将执行的语句。
   *
   * <p>数据来源：主进程只读查询目标实例的库级与表级授权；结果去向：预览区展示语句。
   * 实际执行时主进程会重新枚举，这里展示的文本不参与执行。</p>
   */
  async function previewResetSql() {
    if (!api || !api.previewReset) { return; }
    var connection = collectConnection();
    if (!connection.user) {
      resetSql.textContent = t('auth.needConnection');
      return;
    }
    var databases = selectedResetDbs();
    if (!databases.length) {
      resetPreviewHasSql = false;
      resetSql.textContent = t('reset.needSelection');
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
        log(t(item.key, item.params), 'warn');
      });
    } catch (err) {
      resetPreviewHasSql = false;
      resetSql.textContent = t('reset.previewFailed', { msg: err.message });
    } finally {
      resetPreviewBtn.disabled = false;
      resetPreviewBtn.textContent = t('reset.preview');
    }
  }

  function renderVerify(verify) {
    lastVerify = verify;
    verifyBox.hidden = false;
    verifyList.textContent = '';
    statVerify.className = '';
    // 每次渲染先回到中性基类，避免上一轮成功的 .ok 颜色残留到失败文案上
    verifySummary.className = 'verify-h';

    if (!verify) {
      statVerify.textContent = t('verify.none');
      verifyBox.hidden = true;
      return;
    }

    if (!verify.mismatches.length) {
      statVerify.textContent = t('verify.ok', { n: verify.total, rows: verify.actualTotal.toLocaleString() });
      statVerify.className = 'good';
      verifySummary.className = 'verify-h ok';
      verifySummary.textContent = t('verify.okDetail', { n: verify.total, rows: verify.actualTotal });
      return;
    }

    statVerify.textContent = t('verify.bad', { n: verify.mismatches.length });
    statVerify.className = 'bad';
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
  [workerSel, commitSel].forEach(function (el) {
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
  aggrEl.addEventListener('change', function () {
    scheduleSave();
    renderAggr();
    updateFooter();
    if (step === 2) { updateSummary(); }
  });
  aggrAuth.addEventListener('change', updateFooter);

  resetEnable.addEventListener('change', function () {
    if (!resetEnable.checked) { resetConfirm.checked = false; }
    renderReset();
    scheduleSave();
    updateFooter();
    if (step === 2) { updateSummary(); }
  });
  resetRevoke.addEventListener('change', function () {
    // 收回范围变了，旧预览与实际语句不再对应，确认也需重新做
    resetPreviewHasSql = false;
    resetSql.textContent = t('reset.previewEmpty');
    resetConfirm.checked = false;
    scheduleSave();
    updateFooter();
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
    log(data.message, data.level === 'warn' ? 'warn' :
      data.level === 'error' ? 'error' :
        data.level === 'ok' ? 'ok' : '');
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
    statState.textContent = t('scan.scanning');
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

    var aggressive = aggrEl.checked;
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
    workerState = [];
    workerTimes = [];
    renderWorkers();
    setProgress(0);
    statState.textContent = t('run.preparing');
    statVerify.textContent = '—';
    statVerify.className = '';
    verifyBox.hidden = true;
    logEl.textContent = '';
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
          workerCount: Number(workerSel.value) || 1,
          aggressive: aggressive,
          aggrAuthorized: aggressive && aggrAuth.checked,
          verify: verifyChk.checked,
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
        statState.textContent = (result.stopped ? t('run.stopped') : t('run.done')) + durationText;
        log(t('log.done', { workers: result.workerCount, inserts: result.inserts }) + durationText +
          (result.stopped ? t('log.stoppedSuffix') : ''), 'ok');
        for (var i = 0; i < workerState.length; i++) {
          if (workerState[i]) { workerState[i].done = workerState[i].total; }
        }
        renderWorkers();
        renderVerify(result.verify);
      } else {
        statState.textContent = t('run.failed');
        workerState = [];
        renderWorkers();
        log(t('log.failed', { msg: result.message }), 'error');
      }
    } catch (err) {
      statState.textContent = t('run.failed');
      log(t('log.failed', { msg: err.message }), 'error');
    } finally {
      importing = false;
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
    langBtn.textContent = next === 'zh' ? 'EN' : '中文';
    document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
    renderTableList();
    updateSummary();
    updateFooter();
    renderWorkers();
    if (probed) { renderProbe(probed); }
    renderAggr();
    renderReset();
    renderScript();
    renderVerify(lastVerify);
    renderAuthAccounts(collectAuthAccounts());
    renderGrantPreset();
    renderGrantUsers();
    refreshGrantPreview();
    loadRecommend(false);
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
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !aboutModal.hidden) { aboutModal.hidden = true; }
  });

  langBtn.addEventListener('click', function () {
    switchLocale(window.i18n.getLocale() === 'zh' ? 'en' : 'zh');
  });

  window.i18n.applyStatic();
  renderGrantPreset();
  langBtn.textContent = window.i18n.getLocale() === 'zh' ? 'EN' : '中文';
  initSettings().then(function (saved) {
    // 首次使用（没有保存过 worker 选项）时直接采用本机推荐值
    loadRecommend(!(saved && saved.workerCount));
  });
  showStep(0);
})();