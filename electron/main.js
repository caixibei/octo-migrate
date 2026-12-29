const { app, BrowserWindow, ipcMain, dialog, screen, safeStorage, shell, Tray, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { scanDump, mergeRanges } = require('./importer/scanner');
const {
  openConnection,
  probeServer,
  probeSplitSafeTables,
  createImportConnection,
  applyAggressive,
  restoreGlobals,
  listSchemas,
  previewReset,
  resetDatabase,
  runPostScript
} = require('./importer/mysql');
const { runDDL, runWorkerSlice, rebuildIndexes } = require('./importer/runner');
const { buildPlan, splitShards } = require('./importer/planner');
const scanCacheStore = require('./importer/scan-cache');
const { verifyTablesParallel } = require('./importer/verify');
const { buildGrantSql, PRESETS } = require('./importer/grant');
const { checkEnvironment, checkImportHealth } = require('./importer/env-check');
const { checkScript, splitStatements } = require('./importer/script-check');
const i18n = require('./i18n');
const updater = require('./updater');
// 关于弹窗展示的简介直接取自 package.json，避免文案在两处维护
const pkg = require('../package.json');

const t = (key, params) => i18n.t(key, params);

// 主进程要处理 7.9GB 文件的解析与执行，默认约 4GB 的 V8 堆不够，提高到 8GB
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=8192');

let mainWindow = null;
// 托盘实例与退出标记：closingToTray 区分「隐藏到托盘」与「真正退出」两条路径，
// 只有用托盘菜单「退出应用」或 before-quit 时才置 quitting，关闭窗口不再退出应用
let tray = null;
let quitting = false;
// 托盘图标路径：优先用多尺寸 ICO（Windows 托盘在 100%/125%/150% DPI 下分别取
// 16/20/24 逻辑档，多档位避免小尺寸模糊）；开发模式 ICO 与 PNG 均在 build/ 下
function trayIconPath() {
  const ico = path.join(__dirname, '..', 'build', 'icon.ico');
  if (fs.existsSync(ico)) {
    return ico;
  }
  return path.join(__dirname, '..', 'build', 'icon.png');
}
// 文件路径 -> { size, mtimeMs, result }：内存缓存带文件指纹，
// 同一进程内文件被替换时也会失效，不会拿旧区间去导新文件
const scanCache = new Map();

function scanCacheFile() {
  return path.join(app.getPath('userData'), 'scan-cache.json');
}

/**
 * 创建主窗口。
 *
 * <p>窗口尺寸按主显示器工作区的 88% 计算并限制上下限，避免小屏出现整体滚动条；
 * 渲染层只通过 preload 暴露的 window.api 访问主进程能力，
 * 开启 contextIsolation 且关闭 nodeIntegration，避免页面拿到 Node 权限。</p>
 */
function createWindow() {
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  // 初始尺寸较早期版本各调大一档：宽 76%→82%、高 78%→84%，上下限同步放宽，
  // 给第三步参数表与运行页概览留出更多横向空间；仍按工作区占比计算并设上限防小屏溢出
  const width = Math.max(980, Math.min(1120, Math.round(workArea.width * 0.82)));
  const height = Math.max(680, Math.min(860, Math.round(workArea.height * 0.84)));

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 900,
    minHeight: 620,
    center: true,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    title: 'OctoMigrate For MySQL',
    backgroundColor: '#eef1f5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // 关窗即常驻：导入任务在后台继续跑；真正退出只走托盘菜单「退出应用」
  mainWindow.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

/**
 * 创建托盘图标与右键菜单。
 *
 * <p>菜单三项：打开应用（显示并聚焦主窗口）、重启应用（app.relaunch + 退出，
 * 导入进行中先确认，避免重启打断后台任务）、退出应用（置退出标记后 quit）。
 * 左键/双击托盘图标同样打开应用；文案跟随界面语言，语言切换时由 i18n:set 重建菜单。</p>
 */
function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: t('tray.showApp'), click: showMainWindow },
    { label: t('tray.restart'), click: restartApp },
    { type: 'separator' },
    { label: t('tray.exit'), click: quitApp }
  ]);
}

function createTray() {
  tray = new Tray(trayIconPath());
  tray.setToolTip(pkg.productName || 'OctoMigrate For MySQL');
  tray.setContextMenu(buildTrayMenu());

  // 左键单击与双击都打开应用：Windows 用户对托盘图标的第一直觉是点开主窗口
  tray.on('click', showMainWindow);
  tray.on('double-click', showMainWindow);
}

/**
 * 显示并聚焦主窗口；窗口已被销毁时（如崩溃后）重建。
 */
function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

/**
 * 通过托盘菜单重启应用：app.relaunch 只安排新实例，还需退出当前实例才生效。
 *
 * <p>导入进行中先弹确认：导入写入目标库过程中强退会留下半导入状态，
 * 用户确认后才执行。重启走 before-quit 置标记，托盘与窗口销毁路径一致。</p>
 */
function restartApp() {
  if (pendingImport) {
    const choice = dialog.showMessageBoxSync({
      type: 'warning',
      title: t('tray.restartConfirmTitle'),
      message: t('tray.restartConfirm'),
      buttons: [t('tray.restartConfirmOk'), t('tray.restartConfirmCancel')],
      cancelId: 1,
      defaultId: 1
    });
    if (choice !== 0) {
      return;
    }
  }
  app.relaunch();
  quitting = true;
  app.exit(0);
}

/**
 * 通过托盘菜单退出应用：置退出标记后正常 quit，触发窗口 close 放行与 before-quit。
 */
function quitApp() {
  quitting = true;
  app.quit();
}

app.whenReady().then(() => {
  const saved = loadSettings();
  i18n.setLocale(saved.locale || i18n.normalize(app.getLocale()));
  createWindow();
  createTray();
  // 全局设置的系统字体枚举走 Chromium queryLocalFonts：需要放行 local-fonts 权限，
  // 枚举结果只留在渲染层用于下拉展示，不上传不落盘
  const { session } = require('electron');
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(permission === 'local-fonts');
  });
  // 安装版升级事件在窗口创建后注册：下载完成时由这里判断是否有导入任务在跑，
  // 决定立即静默重启安装还是留给退出时安装
  updater.initInstaller({
    isBusy: () => Boolean(pendingImport),
    send: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:event', payload);
      }
    }
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// 关窗后应用常驻托盘：window-all-closed 不再退出（Windows/Linux），
// 退出统一走托盘菜单「退出应用」，由 quitApp 置标记后触发本事件
app.on('window-all-closed', () => {
  if (process.platform === 'darwin' || quitting) {
    app.quit();
  }
});

app.on('before-quit', () => {
  // 任何来源的退出（含升级安装 quitAndInstall）都置标记，放行窗口 close，
  // 避免升级重启时窗口被 hide 拦截卡在隐藏态
  quitting = true;
});

app.on('will-quit', () => {
  // 托盘图标随进程销毁前显式释放，避免 Windows 通知区残留幽灵图标
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

/**
 * 选择 SQL 文件。
 *
 * <p>数据来源：系统文件选择对话框；结果用途：返回给渲染层展示文件名与大小，
 * 供后续扫描与导入计划使用。用户取消时返回 null。</p>
 */
ipcMain.handle('dialog:selectFile', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: t('dialog.selectTitle'),
    properties: ['openFile'],
    filters: [
      { name: t('dialog.sqlFiles'), extensions: ['sql'] },
      { name: t('dialog.allFiles'), extensions: ['*'] }
    ]
  });

  if (result.canceled || !result.filePaths.length) {
    return null;
  }

  const filePath = result.filePaths[0];
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (err) {
    return { error: t('dialog.readFailed', { msg: err.message }) };
  }

  return {
    filePath,
    name: path.basename(filePath),
    size: stat.size
  };
});

/**
 * 把扫描结果裁剪成渲染层需要的摘要。
 *
 * <p>数据来源：scanDump 或缓存中的完整结果；结果去向：界面表格只展示表名、
 * 数据字节、预期行数与 INSERT 条数，完整区间留在主进程供导入使用。</p>
 */
function scanSummary(result) {
  return {
    total: result.total,
    tables: result.tables,
    inserts: result.inserts,
    tableList: result.tableList.map((table) => ({
      name: table.name,
      bytes: table.bytes,
      rows: table.expectedRows,
      stmts: table.insertStatements
    }))
  };
}

/**
 * 查扫描缓存：先内存、再磁盘，路径与文件指纹都一致才算命中。
 *
 * <p>数据来源：本次选择的文件 stat 与上次扫描结果；结果去向：命中时直接复用，
 * 未命中返回 null 由调用方重新扫描。指纹不一致的条目视为失效，不会复用。</p>
 *
 * @param {string} filePath
 * @returns {Promise<Object|null>}
 */
async function findCachedScan(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (err) {
    // 文件不可读时交给 scanDump 抛出带上下文的错误，这里不阻断后续流程
    return null;
  }

  const local = scanCache.get(filePath);
  if (local && local.size === stat.size && local.mtimeMs === stat.mtimeMs) {
    return local.result;
  }

  const fromDisk = await scanCacheStore.read(scanCacheFile(), filePath, stat);
  if (fromDisk) {
    scanCache.set(filePath, { size: stat.size, mtimeMs: stat.mtimeMs, result: fromDisk });
    return fromDisk;
  }
  return null;
}

/**
 * 记录扫描结果并异步落盘，供下次打开同一文件时复用。
 *
 * <p>内存缓存立即生效；磁盘写入不阻塞界面，失败只通过 notify 告警，
 * 不影响本次扫描与导入。</p>
 *
 * @param {string} filePath
 * @param {Object} result
 * @param {(data:{level:string,message:string})=>void} [notify] 日志回调
 */
function rememberScan(filePath, result, notify) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (err) {
    // 扫描刚完成却取不到 stat，属于文件被移动或权限变化；只提示缓存未写入
    if (notify) {
      notify({ level: 'warn', message: t('main.scanCacheWriteFailed', { msg: err.message }) });
    }
    return;
  }

  scanCache.set(filePath, { size: stat.size, mtimeMs: stat.mtimeMs, result });
  scanCacheStore.write(scanCacheFile(), filePath, stat, result)
    .then((outcome) => {
      if (!outcome.ok && notify) {
        notify({ level: 'warn', message: t('main.scanCacheWriteFailed', { msg: outcome.error }) });
      }
    })
    .catch((err) => {
      if (notify) {
        notify({ level: 'warn', message: t('main.scanCacheWriteFailed', { msg: err.message }) });
      }
    });
}

/**
 * 扫描文件并缓存完整计划。
 *
 * <p>数据来源：用户选择的 dump 文件；结果用途：向渲染层返回规模统计，
 * 同时把表区间与结构语句区间缓存到主进程与 userData，供导入时直接生成分片计划。
 * 文件指纹未变化时直接复用上次结果，跳过整份重扫。</p>
 */
ipcMain.handle('file:scan', async (event, filePath) => {
  const sender = event.sender;
  let lastReport = 0;

  const notify = (data) => {
    if (!sender.isDestroyed()) {
      sender.send('import:log', data);
    }
  };

  // 命中缓存时进度按 100% 回传，并在日志里说明来源，避免用户以为扫描被跳过
  const cached = await findCachedScan(filePath);
  if (cached) {
    if (!sender.isDestroyed()) {
      sender.send('file:scanProgress', {
        bytesRead: cached.total,
        total: cached.total,
        tables: cached.tables,
        inserts: cached.inserts
      });
    }
    notify({ level: 'info', message: t('main.scanCacheHit', { file: path.basename(filePath) }) });
    return scanSummary(cached);
  }

  const result = await scanDump(filePath, (bytesRead, total, tables, inserts) => {
    const now = Date.now();
    if (now - lastReport < 300) {
      return;
    }
    lastReport = now;
    if (!sender.isDestroyed()) {
      sender.send('file:scanProgress', { bytesRead, total, tables, inserts });
    }
  });

  rememberScan(filePath, result, notify);

  return scanSummary(result);
});

/**
 * 取扫描结果：内存或磁盘缓存命中时直接复用，否则重新扫描一次。
 *
 * <p>缓存按路径与文件指纹（大小、修改时间）校验，指纹不一致视为失效，
 * 不会用旧区间导入被替换过的文件。</p>
 *
 * @param {string} filePath
 * @param {(data:{level:string,message:string})=>void} [notify] 日志回调
 */
async function getScan(filePath, notify) {
  const cached = await findCachedScan(filePath);
  if (cached) {
    if (notify) {
      notify({ level: 'info', message: t('main.scanCacheHit', { file: path.basename(filePath) }) });
    }
    return cached;
  }
  const result = await scanDump(filePath);
  rememberScan(filePath, result, notify);
  return result;
}

let pendingImport = null;

/**
 * 把连接/执行异常转成可读提示。
 *
 * <p>mysql2 的连接失败常只有 code，message 可能为空或晦涩；这里把最常见的
 * ECONNREFUSED 翻译成“服务未启动/端口不对”，避免界面出现「导入失败：」空提示。</p>
 */
function describeError(err) {
  if (!err) {
    return t('main.unknown');
  }
  if (err.i18nKey) {
    return t(err.i18nKey, err.params);
  }
  if (err.code === 'ECONNREFUSED') {
    return t('main.connRefused', { addr: err.address || '', port: err.port || '' });
  }
  return err.message || err.code || String(err);
}

/**
 * 把脚本日志中的账号密码替换为掩码。
 *
 * <p>数据来源：CREATE USER ... IDENTIFIED BY 等实际执行的语句；处理：替换
 * IDENTIFIED BY 后的单/双引号字面量；结果去向：运行日志展示文本。</p>
 *
 * <p>只处理日志展示，不改变真实执行的语句，避免明文密码出现在日志面板中。</p>
 */
function maskScriptSql(sql) {
  return String(sql || '').trim().replace(
    /IDENTIFIED\s+BY\s+(?:'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*")/gi,
    "IDENTIFIED BY '******'"
  );
}

/**
 * 把耗时毫秒数格式化为日志用时长文本（分/秒），与界面 worker 耗时的显示口径一致。
 */
function formatDurationText(ms) {
  const total = Math.max(0, Math.round(Number(ms || 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? t('run.durMinSec', { m, s }) : t('run.durSec', { s });
}

/**
 * 把字节数格式化为日志用大小文本（MB/GB），与界面大小展示口径一致。
 */
function formatBytesText(bytes) {
  const n = Number(bytes) || 0;
  const gb = n / (1024 * 1024 * 1024);
  if (gb >= 1) { return gb.toFixed(2) + ' GB'; }
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}

/**
 * 启动导入：结构串行 + 数据分片并行。
 *
 * <p>数据来源：渲染层传入的文件路径、连接配置与参数；处理：先用一条连接执行
 * 全部结构语句，再按分片计划为每个 worker 建立独立连接并并发执行其负责的区间；
 * 结果去向：写入目标库，进度与告警通过 IPC 回传。同一时间只允许一个导入任务。</p>
 */
ipcMain.handle('import:start', async (event, payload) => {
  if (pendingImport) {
    return { ok: false, message: t('main.busy') };
  }

  const sender = event.sender;
  // 总时长从点击开始导入计时，覆盖建表、灌数、校验与参数恢复
  const importStartedAt = Date.now();
  const state = { stopRequested: false };
  pendingImport = state;

  // 各阶段耗时：用于定位导入总时长花在哪一阶段，导入结束（成功或失败）时汇总输出
  const phaseTimings = [];
  let phaseAt = importStartedAt;

  function lapPhase(key) {
    const now = Date.now();
    phaseTimings.push({ key, ms: now - phaseAt });
    phaseAt = now;
  }

  function logPhaseSummary() {
    if (!phaseTimings.length) { return; }
    const total = phaseTimings.reduce((sum, item) => sum + item.ms, 0);
    const items = phaseTimings.map((item) => t('main.phaseItem', {
      name: t(item.key),
      dur: formatDurationText(item.ms)
    })).join(' · ');
    send('import:log', {
      level: 'info',
      message: t('main.phaseSummary', { items, total: formatDurationText(total) })
    });
  }

  const connections = [];
  let lastProgress = 0;
  let savedGlobals = null;
  let globalConn = null;

  function send(channel, data) {
    if (!sender.isDestroyed()) {
      sender.send(channel, data);
    }
  }

  function emitProgress(data) {
    const now = Date.now();
    if (now - lastProgress < 300) {
      return;
    }
    lastProgress = now;
    send('import:progress', data);
  }

  /**
   * 输出一条脚本语句执行成功日志；密码先经 {@link maskScriptSql} 脱敏。
   *
   * @param {string} sql 实际执行的语句
   * @param {string} [detail] 结果摘要（如影响行数/返回行数），无则不附
   */
  function logScriptStatementOk(sql, detail) {
    const text = maskScriptSql(sql);
    send('import:log', {
      level: 'ok',
      message: detail
        ? t('main.scriptStmtOkDetail', { sql: text, detail })
        : t('main.scriptStmtOk', { sql: text })
    });
  }

  /**
   * 输出脚本语句失败日志（error 级），保留失败 SQL 与原始错误信息。
   */
  function logScriptStatementFailed(sql, err) {
    send('import:log', {
      level: 'error',
      message: t('main.scriptStmtFailed', { sql: maskScriptSql(sql), msg: describeError(err) })
    });
  }

  /**
   * 把 mysql2 单条语句结果转成日志摘要：结果集报返回行数，其他报影响行数。
   */
  function scriptResultDetail(result) {
    if (Array.isArray(result)) {
      return t('main.scriptReturned', { rows: result.length });
    }
    if (result && typeof result.affectedRows === 'number') {
      return t('main.scriptAffected', { rows: result.affectedRows });
    }
    return '';
  }

  /**
   * 日志里的 worker 编号按两位宽度右对齐补空格（1 → " 1"，10 → "10"），
   * 让不同位数编号后的冒号与正文起始列对齐。
   */
  function workerLogNo(workerNo) {
    return String(workerNo).padStart(2, ' ');
  }

  /**
   * 输出 worker 工作量汇总日志：导入收尾（成功或失败）时补发一次，
   * 避免行数较多时 worker 开始/完成日志被后续校验与脚本日志顶出可视区。
   */
  function logWorkerSummaries(timings) {
    timings.forEach((item) => {
      if (!item) { return; }
      send('import:log', {
        level: item.stopped ? 'warn' : 'ok',
        message: t('main.workerSummary', {
          n: workerLogNo(item.index + 1),
          tables: item.tableCount,
          shards: item.shards,
          bytes: formatBytesText(item.bytes),
          inserts: Number(item.inserts || 0).toLocaleString(),
          dur: formatDurationText(item.ms)
        })
      });
    });
  }

  // 界面日志按单行省略显示，单条 SQL 只需保留足以填满一行的前缀；完整 1MB 级 SQL
  // 全量经 IPC 传输并放进 DOM，会让渲染进程每帧花上百毫秒做文本布局，界面明显卡顿
  const WORKER_SQL_DISPLAY_MAX_CHARS = 2048;

  /**
   * 裁剪用于界面日志显示的 SQL：保留开头显示所需前缀，超出时以省略号结尾。
   *
   * <p>完整 SQL 仍由 worker 实际执行；这里只影响日志面板展示的文本长度，
   * 避免数 GB 的 INSERT 文本经 IPC 传输并常驻 DOM。</p>
   */
  function clipSqlForLog(raw) {
    const text = String(raw || '').trimStart();
    if (text.length <= WORKER_SQL_DISPLAY_MAX_CHARS) { return text.trimEnd(); }
    return text.slice(0, WORKER_SQL_DISPLAY_MAX_CHARS) + '…';
  }

  /**
   * 详细日志：输出一条 worker 执行的 INSERT 语句结果。
   *
   * <p>数据来源：runner 的 onStatement 钩子（成功带 mysql2 结果集，失败带原始错误）；
   * 处理：不设条数上限，单条 SQL 裁剪为显示所需前缀（见 {@link clipSqlForLog}），
   * 成功记 ok 并附影响行数，失败记 error；结果去向：运行日志面板，导入继续进行。</p>
   *
   * @param {number} workerNo worker 编号（从 1 开始）
   * @param {{sql:string, ok:boolean, result?:Object, error?:Error}} step 语句执行结果
   */
  function logWorkerInsert(workerNo, step) {
    const sql = clipSqlForLog(step.sql);
    const n = workerLogNo(workerNo);
    if (!step.ok) {
      send('import:log', {
        level: 'error',
        message: t('main.insertFailed', {
          n,
          sql,
          msg: describeError(step.error)
        })
      });
      return;
    }

    const rows = step.result && typeof step.result.affectedRows === 'number'
      ? Number(step.result.affectedRows).toLocaleString()
      : '';
    send('import:log', {
      level: 'ok',
      message: rows
        ? t('main.insertOkRows', { n, rows, sql })
        : t('main.insertOk', { n, sql })
    });
  }

  async function closeAll(commit) {
    for (const conn of connections) {
      try {
        if (commit) { await conn.query('COMMIT'); }
        await conn.end();
      } catch (err) {
        /* 连接可能已断开，关闭失败不阻断结果回报 */
      }
    }
    connections.length = 0;
  }

  /**
   * 恢复激进模式改过的全局参数。
   *
   * <p>必须在关闭连接之前调用；恢复失败只记录错误日志，不改变导入结果。</p>
   */
  async function restoreIfNeeded() {
    if (!savedGlobals || !savedGlobals.length || !globalConn) {
      return;
    }
    try {
      const warnings = await restoreGlobals(globalConn, savedGlobals);
      warnings.forEach((item) => send('import:log', { level: 'warn', message: t(item.key, item.params) }));
      // 只有全部恢复成功才报「已恢复」；有失败时必须单独提示人工核对，避免把失败掩盖成成功
      if (warnings.length) {
        send('import:log', {
          level: 'warn',
          message: t('main.aggrRestorePartial', {
            names: warnings.map((item) => item.params.name).join(', ')
          })
        });
      } else {
        send('import:log', { level: 'info', message: t('main.aggrRestored') });
      }
    } catch (err) {
      send('import:log', { level: 'error', message: t('main.restoreError', { msg: describeError(err) }) });
    }
    savedGlobals = null;
  }

  try {
    // 扫描结果可能来自内存或磁盘缓存；命中时通过导入日志告知，避免用户以为是重复扫描
    const scan = await getScan(payload.filePath, (data) => send('import:log', data));
    lapPhase('main.phaseScan');
    const options = payload.options || {};
    const workerCount = Math.max(1, Math.min(32, Number(options.workerCount) || 1));
    const commitBytes = (Number(options.commitMB) || 100) * 1024 * 1024;
    // 分片大小：0 表示自动（按数据量与 worker 数计算）；选定档位时按该 MB 值切块
    const splitMB = Math.max(0, Math.floor(Number(options.splitMB) || 0));
    // 详细日志由用户显式勾选：开启后才逐条输出 worker 的 INSERT 语句；
    // 进入导入流程先回执一条开启提示，便于确认开关生效（此前日志区已清空）
    const detailLog = options.detailLog === true;
    if (detailLog) {
      send('import:log', { level: 'info', message: t('main.detailLogOn') });
    }

    // 自定义脚本先校验授权与内容：未确认或含客户端命令时不做任何后续写操作，直接取消
    const postScriptText = String(options.postScript || '').trim();
    if (postScriptText && !options.postScriptAuthorized) {
      return { ok: false, message: t('main.postScriptNoAuth') };
    }
    if (postScriptText) {
      const scriptCheck = checkScript(postScriptText);
      if (!scriptCheck.ok) {
        return { ok: false, message: scriptBlockMessage(scriptCheck) };
      }
    }

    // 导入前删除所选数据库：语句在主进程重新枚举生成，渲染层的预览文本不参与执行；
    // 未获得确认时直接取消，避免把「勾选」当成授权。
    // 日志通过 onLog 在每条语句发生当下实时转发（保留「先收授权、后删库」的真实先后顺序）；
    // resetDatabase 内部已把经 onLog 发出的告警/错误同步收进 reset.warnings，此处不再二次遍历打印。
    if (options.resetDb) {
      if (!options.resetAuthorized) {
        return { ok: false, message: t('main.resetNoAuth') };
      }
      const reset = await resetDatabase(payload.connection, {
        databases: Array.isArray(options.resetDbs) ? options.resetDbs : [],
        revoke: options.resetRevoke !== false,
        onLog: (entry) => {
          send('import:log', {
            level: entry.level || 'info',
            message: t(entry.key, entry.params)
          });
        }
      });
      // 汇总按「是否存在收回失败」分级：全部成功才用 ok 级（绿色）报完成；
      // 有失败时发 warn 级部分完成汇总，明确指出失败项数与上方红色错误明细，绝不假报「已收回全部」。
      // 收回失败的条目必定来自已存在的库，其 DROP 在失败后仍会执行，所以汇总库名直接取实际删除成功的清单
      if (reset.revokeFailed > 0) {
        send('import:log', {
          level: 'warn',
          message: t('main.resetPartial', {
            n: reset.dropped,
            names: reset.droppedNames.slice(0, 5).join('，') + (reset.droppedNames.length > 5 ? ' …' : ''),
            failed: reset.revokeFailed
          })
        });
      } else if (reset.dropped) {
        // 完成情况分别措辞，避免出现「0 个账号的授权全部收回」这类空汇总：
        // 未勾选收回 / 授权清单读取不全（不能断言「无需收回」）/ 所选库上确实没有账号授权 / 实际收回了授权
        const hasGrantWork = reset.revokedDb + reset.revokedTable > 0;
        const grantReadFailed = reset.warnings.some((item) =>
          item.key === 'main.resetGrantQueryFailed' || item.key === 'main.resetTableGrantQueryFailed');
        const summaryKey = options.resetRevoke === false ? 'main.resetDropOnlyDone'
          : (grantReadFailed ? 'main.resetGrantUnknownDone'
            : (hasGrantWork ? 'main.resetDone' : 'main.resetNoGrantDone'));
        send('import:log', {
          // 授权清单读取不全时汇总降为告警级：库已删除但授权是否残留未知，不能与正常完成同为绿色
          level: grantReadFailed && options.resetRevoke !== false ? 'warn' : 'ok',
          message: t(summaryKey, {
            n: reset.dropped,
            names: reset.droppedNames.slice(0, 5).join('，') + (reset.droppedNames.length > 5 ? ' …' : ''),
            okDb: reset.revokedDb,
            okTable: reset.revokedTable,
            accounts: reset.grantees.length
          })
        });
      }
    }
    if (options.resetDb) { lapPhase('main.phaseReset'); }

    const entry = await createImportConnection(payload.connection);
    connections.push(entry.conn);
    globalConn = entry.conn;
    entry.info.forEach((item) => send('import:log', { level: 'info', message: t(item.key, item.params) }));
    entry.warnings.forEach((item) => send('import:log', { level: 'warn', message: t(item.key, item.params) }));

    // 源/目标实例配置差异：dump 只带数据不带实例配置，这里把会影响运行结果的目标端
    // 配置（sql_mode、大小写规则、时区等）摆到日志里，只提示不阻断
    checkEnvironment(scan.source, entry.probe, scan.caseCollisions).forEach((item) => {
      send('import:log', { level: item.level, message: t(item.key, item.params) });
    });

    // 导入吞吐体检：缓冲池、redo 容量、io_capacity 不达标时，再多的 worker 也只会
    // 在 InnoDB 内部排队；只提示与给出建议值，改配置需要用户重启实例
    checkImportHealth(entry.probe).forEach((item) => {
      send('import:log', { level: item.level, message: t(item.key, item.params) });
    });

    // 目标库账号准备：仅在用户勾选并确认后执行 DCL，语句由 grant 模块重新生成，
    // 渲染层传来的预览文本不参与执行；失败直接终止导入，避免用户误以为账号已就绪
    if (payload.auth && payload.auth.enabled) {
      const accounts = normalizeAuthAccounts(payload.auth);
      if (!accounts.length) {
        const missing = new Error('auth.needAccount');
        missing.i18nKey = 'auth.needAccount';
        throw missing;
      }

      // 授权脚本逐条输出实际执行的语句与结果；CREATE USER 的密码经 logScriptStatementOk 脱敏
      send('import:log', { level: 'info', message: t('main.authScriptStart', { n: accounts.length }) });
      const labels = [];
      try {
        for (const account of accounts) {
          const grant = buildGrantSql(Object.assign({}, account, {
            database: payload.connection.database
          }));
          for (const statement of grant.statements) {
            try {
              await entry.conn.query(statement);
            } catch (err) {
              logScriptStatementFailed(statement, err);
              throw err;
            }
            logScriptStatementOk(statement);
          }
          labels.push(account.user + '@' + grant.hosts.join('/'));
        }
      } catch (err) {
        // 保留数据库原始错误文本，外层错误只负责给出「授权失败」这层语义
        const wrapped = new Error('auth.failed');
        wrapped.i18nKey = 'auth.failed';
        wrapped.params = { msg: err.message };
        throw wrapped;
      }
      send('import:log', {
        level: 'ok',
        message: t('auth.applied', { list: labels.join(', ') })
      });
    }

    // 授权已有账号：只执行 GRANT，不建号；与建号段可以同时启用，先建后授
    if (payload.grant && payload.grant.enabled) {
      const grantUsers = Array.isArray(payload.grant.users) ? payload.grant.users : [];
      if (!grantUsers.length) {
        const missing = new Error('grant.needUser');
        missing.i18nKey = 'grant.needUser';
        throw missing;
      }

      // 授权脚本逐条输出实际执行的 GRANT 语句与结果
      send('import:log', { level: 'info', message: t('main.grantScriptStart', { n: grantUsers.length }) });
      const granted = [];
      try {
        for (const item of grantUsers) {
          const result = buildGrantSql({
            user: item.user,
            hosts: [item.host],
            password: '',
            database: payload.connection.database,
            preset: payload.grant.preset,
            includeCreate: false
          });
          for (const statement of result.statements) {
            try {
              await entry.conn.query(statement);
            } catch (err) {
              logScriptStatementFailed(statement, err);
              throw err;
            }
            logScriptStatementOk(statement);
          }
          granted.push(item.user + '@' + item.host);
        }
      } catch (err) {
        const wrapped = new Error('grant.failed');
        wrapped.i18nKey = 'grant.failed';
        wrapped.params = { msg: err.message };
        throw wrapped;
      }
      send('import:log', {
        level: 'ok',
        message: t('grant.applied', { list: granted.join(', ') })
      });
    }

    // 逐项独立的激进开关：只处理用户勾选的参数项，未勾选项不执行任何 SET。
    // 兼容旧渲染层：只传 aggressive=true 而没有 aggrSelected 时，按全部可用项处理
    const aggrSelected = Array.isArray(options.aggrSelected)
      ? options.aggrSelected
      : (options.aggressive ? (entry.probe.aggressive || []).map((item) => item.id) : []);
    if (options.aggressive || aggrSelected.length) {
      if (!options.aggrAuthorized) {
        await closeAll(false);
        return { ok: false, message: t('main.aggrNoAuth') };
      }
      // 传入完整候选集合与勾选的项 id，由 applyAggressive 区分可用项执行与不可用项跳过说明；
      // 不可在线修改的参数（如双写缓冲）在日志中给出明确原因而非报错
      const result = await applyAggressive(entry.conn, entry.probe.aggressive || [], aggrSelected);
      savedGlobals = result.applied;
      result.warnings.forEach((item) => send('import:log', {
        level: item.level || 'warn',
        message: t(item.key, item.params)
      }));
      if (savedGlobals.length) {
        send('import:log', {
          level: 'info',
          message: t('main.aggrApplied', { names: savedGlobals.map((item) => item.name).join(', ') })
        });
      }
    }
    lapPhase('main.phasePrepare');

    // 只处理用户勾选的表：结构语句与数据区间都按选中集合过滤，未选中的表完全不碰
    const selectedNames = Array.isArray(payload.tables) && payload.tables.length
      ? new Set(payload.tables)
      : null;
    const dataTables = selectedNames
      ? scan.tableList.filter((table) => selectedNames.has(table.name))
      : scan.tableList;

    if (!dataTables.length) {
      await restoreIfNeeded();
      await closeAll(false);
      return { ok: false, message: t('main.noTables') };
    }

    if (dataTables.length < scan.tableList.length) {
      send('import:log', {
        level: 'info',
        message: t('main.subset', { n: dataTables.length, t: scan.tableList.length })
      });
    }

    // 全局结构语句 + 选中表自身的 DROP/CREATE/ALTER/触发器，按文件顺序合并执行
    const ddlRanges = mergeRanges(scan.ddlRanges.concat(
      ...dataTables.map((table) => table.ddlRanges)
    ));

    send('import:log', { level: 'info', message: t('main.ddlStart', { n: ddlRanges.length }) });

    // 二级索引延后：选中表的普通索引先不建，数据灌完后一次性排序构建。
    // 只对本次导入选中的表生效；未选中的表结构本来就不执行
    const deferIndexTables = new Set(dataTables.map((table) => table.name));
    const ddlResult = await runDDL(payload.filePath, entry.conn, ddlRanges, {
      shouldStop: () => state.stopRequested,
      deferIndexTables,
      onDeferred: (info) => {
        // 逐表提示被延后的索引数，便于导入日志核对哪些表会在灌数后补建
        send('import:log', {
          level: 'info',
          message: t('main.indexDeferred', { table: info.table, n: info.keys })
        });
      },
      onWarning: (warning) => send('import:log', { level: 'warn', message: t(warning.key, warning.params) }),
      onProgress: (p) => emitProgress({ phase: 'DDL', done: p.done, total: p.total, statements: p.statements })
    });

    send('import:log', { level: 'ok', message: t('main.ddlDone', { n: ddlResult.statements }) });
    lapPhase('main.phaseDdl');

    if (ddlResult.stopped) {
      await restoreIfNeeded();
      await closeAll(true);
      logPhaseSummary();
      return {
        ok: true,
        workerCount: 0,
        inserts: 0,
        insertedBytes: 0,
        stopped: true,
        durationMs: Date.now() - importStartedAt
      };
    }

    // 事务大小受 redo 容量约束：redo 写满一圈时 InnoDB 阻塞全部写入等 checkpoint，
// 事务越大越容易触发；有效上限取用户档位与 redo 容量 1/4 的较小值（至少 1MB）
    const redoCap = Number(entry.probe.caps.redoLogCapacity) || 0;
    const commitCapBytes = redoCap > 0 ? Math.floor(redoCap / 4) : 0;
    if (commitCapBytes > 0 && commitBytes > commitCapBytes) {
      send('import:log', {
        level: 'info',
        message: t('main.commitCapped', {
          set: Math.round(commitBytes / (1024 * 1024)),
          cap: Math.max(1, Math.round(commitCapBytes / (1024 * 1024)))
        })
      });
    }

    // 表内切块：把大表的连续 INSERT 区间拆成多个分片，让同一张表也能被多个 worker 并发导入。
    // 单表至少有两片平均份额才值得切，避免小表被切碎后增加开关文件与提交次数。
    const dataBytes = dataTables.reduce((sum, table) => sum + table.bytes, 0);
    // 手动选择分片大小时以其为准（不低于 64MB 下限）；自动时按单 worker 份额计算
    const targetShardBytes = Math.max(
      64 * 1024 * 1024,
      splitMB > 0 ? splitMB * 1024 * 1024 : Math.floor(dataBytes / workerCount)
    );
    const targetShardMB = Math.round(targetShardBytes / (1024 * 1024));
    const splitCandidates = dataTables.filter(
      (table) => table.ranges.length > 1 && table.bytes >= targetShardBytes * 2
    );

    // 先按服务端能力判定：自增锁不是交错模式时，同表并发 INSERT 会被 AUTO-INC 锁串行化，
    // 切块没有收益，直接退回整表分配；这一步不改变任何导入数据
    let splittableNames = new Set();
    if (!entry.probe.caps.parallelSameTable) {
      send('import:log', {
        level: 'info',
        message: t('main.splitSkipLock', { mode: entry.probe.caps.autoincLockMode })
      });
    } else if (!splitCandidates.length) {
      send('import:log', { level: 'info', message: t('main.splitSkipNone', { size: targetShardMB }) });
    } else {
      // 候选表还要逐个确认引擎与触发器：非 InnoDB 的并发写只会在表锁上排队，
      // 带触发器的表并发执行可能竞争；未通过的表保持整表分配，正确性优先
      const safety = await probeSplitSafeTables(
        entry.conn,
        String(payload.connection.database || '').trim(),
        splitCandidates.map((table) => table.name)
      );
      splittableNames = safety.safe;

      const rejected = splitCandidates
        .filter((table) => !splittableNames.has(table.name))
        .map((table) => table.name + ' (' + (safety.reasons.get(table.name) || 'unknown') + ')');
      if (rejected.length) {
        // 日志只展示前 10 张，避免大 dump 表多时刷屏
        const shown = rejected.slice(0, 10).join(', ') + (rejected.length > 10 ? ' …' : '');
        send('import:log', { level: 'info', message: t('main.splitSkipUnsafe', { list: shown }) });
      }
    }

    // 可切的表按目标分片字节切开，其余表保持整表；分片与表结构同构，buildPlan 与执行端无需区分
    const planInput = splittableNames.size
      ? dataTables.reduce((list, table) => {
          if (splittableNames.has(table.name)) {
            list.push.apply(list, splitShards([table], { targetBytes: targetShardBytes }));
          } else {
            list.push(table);
          }
          return list;
        }, [])
      : dataTables;

    const plan = buildPlan(planInput, workerCount).filter((w) => w.tables.length > 0);
    const totalBytes = plan.reduce((sum, w) => sum + w.bytes, 0);

    if (splittableNames.size) {
      send('import:log', {
        level: 'info',
        message: t('main.splitOn', { tables: splittableNames.size, shards: planInput.length })
      });
    }

    send('import:log', { level: 'info', message: t('main.planDone', { n: plan.length, bytes: totalBytes }) });

    const workers = [];
    for (const worker of plan) {
      const connection = await createImportConnection(payload.connection);
      connections.push(connection.conn);
      connection.warnings.forEach((item) => send('import:log', { level: 'warn', message: t(item.key, item.params) }));
      workers.push({ conn: connection.conn, plan: worker });
    }
    lapPhase('main.phasePlan');

    const progress = new Array(workers.length).fill(0);
    const workerTimings = [];
    let results;
    try {
      results = await Promise.all(workers.map(async (worker, index) => {
        const startedAt = Date.now();
        // 表名摘要取前 5 个，过长用「等 N 张表」收束，日志里能看出该 worker 负责哪些分片
        const names = [];
        worker.plan.tables.forEach((item) => {
          if (names.indexOf(item.name) < 0) { names.push(item.name); }
        });
        const shown = names.slice(0, 5).join(', ');
        const tablesLabel = names.length > 5
          ? t('main.workerTablesMore', { names: shown, total: names.length })
          : shown;
        send('import:log', {
          level: 'info',
          message: t('main.workerStart', {
            n: workerLogNo(index + 1),
            tables: tablesLabel,
            shards: worker.plan.tables.length,
            bytes: formatBytesText(worker.plan.bytes)
          })
        });
        let result;
        try {
          result = await runWorkerSlice(
            payload.filePath,
            worker.conn,
            worker.plan,
            commitBytes,
            {
              shouldStop: () => state.stopRequested,
              commitCapBytes,
              onBytes: (processed) => {
                progress[index] = processed;
                const done = progress.reduce((sum, value) => sum + value, 0);
                emitProgress({
                  phase: 'DATA',
                  workerIndex: index,
                  workerProcessed: processed,
                  workerTotal: worker.plan.bytes,
                  done,
                  total: totalBytes
                });
              },
              // 未勾选详细日志时不传钩子，runner 不给每条语句包 then，保持原有导入开销
              onStatement: detailLog ? (step) => logWorkerInsert(index + 1, step) : undefined
            }
          );
        } catch (err) {
          // 单个 worker 失败时补一条带编号的错误日志，直接定位是哪一路分片/连接出错
          send('import:log', {
            level: 'error',
            message: t('main.workerFailed', { n: workerLogNo(index + 1), msg: describeError(err) })
          });
          throw err;
        }
        const ms = Date.now() - startedAt;
        // 每个 worker 的起止时间用于界面展示单列耗时；并发完成顺序不固定，按 index 回填
        workerTimings[index] = {
          index,
          ms,
          shards: worker.plan.tables.length,
          tableCount: names.length,
          bytes: worker.plan.bytes,
          inserts: result.inserts,
          stopped: result.stopped
        };
        send('import:log', {
          level: result.stopped ? 'warn' : 'ok',
          message: t(result.stopped ? 'main.workerStopped' : 'main.workerDone', {
            n: workerLogNo(index + 1),
            inserts: Number(result.inserts || 0).toLocaleString(),
            dur: formatDurationText(ms),
            shards: worker.plan.tables.length,
            bytes: formatBytesText(worker.plan.bytes)
          })
        });
        return result;
      }));
    } catch (err) {
      // 任一 worker 失败时先补发一次汇总，保证失败场景下也能在日志末尾看到各 worker 的工作量
      logWorkerSummaries(workerTimings);
      throw err;
    }
    logWorkerSummaries(workerTimings);
    send('import:workers', workerTimings);
    lapPhase('main.phaseData');

    const inserts = results.reduce((sum, r) => sum + r.inserts, 0);
    const stopped = results.some((r) => r.stopped);

    // 灌数完成后补建延后的二级索引：复用 worker 连接并发执行 ALTER TABLE。
    // 被停止的导入不补建（数据不完整，索引没有意义）；停止场景在日志里说明
    let indexRebuild = null;
    if (ddlResult.deferredIndexes.length) {
      if (stopped) {
        send('import:log', { level: 'warn', message: t('main.indexSkippedStopped') });
      } else {
        send('import:log', {
          level: 'info',
          message: t('main.indexStart', { n: ddlResult.deferredIndexes.length })
        });
        send('import:progress', { phase: 'INDEX' });
        // ALTER TABLE 是排序 + 批量装载型操作，并发过高会把缓冲池与 redo 一起挤占，
        // 这里上限压在 4 条连接，与校验阶段的并发口径保持一致
        const indexConns = workers.slice(0, 4).map((worker) => worker.conn);
        indexRebuild = await rebuildIndexes(indexConns, ddlResult.deferredIndexes, {
          onTable: (table, index, total) => {
            if (index === 1 || index === total || index % 10 === 0) {
              send('import:log', {
                level: 'info',
                message: t('main.indexProgress', { i: index, n: total, table })
              });
            }
          }
        });
        if (indexRebuild.failed.length) {
          indexRebuild.failed.forEach((item) => {
            send('import:log', {
              level: 'error',
              message: t('main.indexFailed', { table: item.table, msg: item.msg })
            });
          });
          send('import:log', {
            level: 'warn',
            message: t('main.indexPartial', {
              ok: indexRebuild.built,
              failed: indexRebuild.failed.length,
              total: indexRebuild.total
            })
          });
        } else {
          send('import:log', {
            level: 'ok',
            message: t('main.indexDone', { n: indexRebuild.built })
          });
        }
      }
    }
    lapPhase('main.phaseIndex');

    let verify = null;
    // 自定义脚本的执行结果单独回报：数据已经导入完成，脚本失败不改变导入结论
    let postScript = null;
    if (!stopped && options.verify !== false) {
      send('import:log', { level: 'info', message: t('main.verifyStart') });
      send('import:progress', { phase: 'VERIFY' });

      // 校验只读但每表 COUNT(*) 要走索引扫描，用少量并行连接缩短总时长；
      // 并发上限压在 4，避免同时扫多张大表挤占目标库缓冲池
      const verifyConcurrency = Math.max(1, Math.min(4, Number(workerCount) || 1));
      if (verifyConcurrency > 1) {
        send('import:log', { level: 'info', message: t('main.verifyParallel', { n: verifyConcurrency }) });
      }

      const verifyConns = [];
      try {
        for (let i = 0; i < verifyConcurrency; i++) {
          try {
            verifyConns.push(await openConnection(payload.connection));
          } catch (err) {
            // 后续连接建不起来时不再追加，剩余表由已建立的连接完成；一条都没建成才向上抛
            if (!verifyConns.length) {
              throw err;
            }
            send('import:log', {
              level: 'warn',
              message: t('main.verifyConnFailed', { msg: describeError(err) })
            });
            break;
          }
        }

        verify = await verifyTablesParallel(
          verifyConns,
          String(payload.connection.database || '').trim(),
          dataTables,
          (tableName, index, totalTables) => {
            if (index === totalTables || index % 20 === 0) {
              send('import:log', {
                level: 'info',
                message: t('main.verifyProgress', { i: index, n: totalTables, table: tableName })
              });
            }
          }
        );
      } finally {
        for (const conn of verifyConns) {
          try {
            await conn.end();
          } catch (err) {
            // 连接可能已断开，关闭失败不影响校验结果回报
          }
        }
      }

      verify.mismatches.slice(0, 20).forEach((m) => {
        send('import:log', {
          level: 'error',
          message: m.actual === null
            ? t('main.verifyMismatchQuery', { table: m.table, e: m.expected, msg: m.error })
            : t('main.verifyMismatch', { table: m.table, e: m.expected, a: m.actual })
        });
      });

      if (verify.mismatches.length === 0) {
        send('import:log', {
          level: 'ok',
          message: t('main.verifyPass', { n: verify.total, rows: verify.actualTotal })
        });
      } else {
        send('import:log', {
          level: 'warn',
          message: t('main.verifyFail', { n: verify.mismatches.length })
        });
      }
    }
    lapPhase('main.phaseVerify');

    // 导入后自定义脚本：被停止的导入不执行——数据只有一半，脚本会作用在半截数据上；
    // 与导入结果分开回报，脚本失败只记错误日志，不推翻已完成的导入
    if (postScriptText) {
      if (stopped) {
        postScript = { ok: false, message: t('main.postScriptStopped') };
        send('import:log', { level: 'warn', message: t('main.postScriptStopped') });
      } else {
        try {
          // 自定义脚本拆成逐条语句执行并实时输出每条语句及结果，便于核对执行到哪一步
          const postStatements = splitStatements(postScriptText);
          send('import:log', { level: 'info', message: t('main.postScriptStart', { n: postStatements.length }) });
          const scriptResult = await runPostScript(
            payload.connection, payload.connection.database, postScriptText,
            {
              onStatement: (step) => {
                if (!step.ok) {
                  logScriptStatementFailed(step.sql, step.error);
                  return;
                }
                logScriptStatementOk(step.sql, scriptResultDetail(step.result));
              }
            }
          );
          postScript = { ok: true, statements: scriptResult.statements };
          send('import:log', {
            level: 'ok',
            message: t('main.postScriptDone', { n: scriptResult.statements })
          });
        } catch (err) {
          const message = describeError(err);
          postScript = { ok: false, message };
          send('import:log', { level: 'error', message: t('main.postScriptFailed', { msg: message }) });
        }
      }
    }
    lapPhase('main.phaseScript');

    await restoreIfNeeded();
    await closeAll(true);
    lapPhase('main.phaseCleanup');
    logPhaseSummary();

    return {
      ok: true,
      workerCount: workers.length,
      inserts,
      insertedBytes: totalBytes,
      stopped,
      verify,
      indexRebuild,
      postScript,
      durationMs: Date.now() - importStartedAt,
      workers: workerTimings
    };
  } catch (err) {
    await restoreIfNeeded();
    await closeAll(false);
    logPhaseSummary();
    return { ok: false, message: describeError(err) };
  } finally {
    pendingImport = null;
  }
});

/**
 * 探测服务端版本与变量，供界面预览初始化项与激进模式参数。
 *
 * <p>数据来源：用户填写的连接配置；处理：临时连接、探测后立即关闭；
 * 结果去向：返回版本、能力表与可选的激进参数清单，不写入任何数据。</p>
 */
ipcMain.handle('server:probe', async (event, config) => {
  let conn = null;
  try {
    conn = await openConnection(config || {});
    const probe = await probeServer(conn);
    return { ok: true, ...probe };
  } catch (err) {
    return { ok: false, message: describeError(err) };
  } finally {
    if (conn) {
      try { await conn.end(); } catch (err) { /* 探测连接关闭失败不影响结果 */ }
    }
  }
});

/**
 * 请求停止当前导入。
 *
 * <p>置停止标志后，各 worker 在当前语句结束时退出并提交未提交批，已提交数据保留。</p>
 */
ipcMain.handle('import:stop', () => {
  if (pendingImport) {
    pendingImport.stopRequested = true;
    return { ok: true };
  }
  return { ok: false, message: t('main.noImport') };
});

/**
 * 配置读写。
 *
 * <p>数据来源：渲染层左侧表单（连接与参数）；存储位置：userData/settings.json。
 * 密码用 safeStorage 加密（Windows 走 DPAPI），落盘文件不含明文；
 * 读取时解密回填，解密失败按空密码处理，避免阻断启动。</p>
 */
function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(settingsFile(), 'utf8');
    const data = JSON.parse(raw) || {};
    if (data.passwordEnc && safeStorage.isEncryptionAvailable()) {
      try {
        data.password = safeStorage.decryptString(Buffer.from(data.passwordEnc, 'base64'));
      } catch (err) {
        data.password = '';
      }
    }
    delete data.passwordEnc;
    return data;
  } catch (err) {
    return {};
  }
}

function saveSettings(settings) {
  const data = {
    host: settings.host || '',
    port: settings.port || '',
    user: settings.user || '',
    database: settings.database || '',
    workerCount: settings.workerCount || '',
    commitMB: settings.commitMB || '',
    splitMB: settings.splitMB || '',
    aggressive: !!settings.aggressive,
    // 逐项独立的激进开关选择集（item id）；旧版本的 aggressive 布尔值在渲染层按「全选可用项」兼容
    aggrSelected: Array.isArray(settings.aggrSelected) ? settings.aggrSelected : [],
    // 激进导入参数总开关：独立持久化；旧配置无此字段时渲染层按勾选集合推导初值
    advancedOn: !!settings.advancedOn,
    // 外观偏好：主题/字体/字号由全局设置弹窗维护，缺项回退渲染层默认值
    theme: settings.theme === 'dark' ? 'dark' : 'light',
    uiFont: typeof settings.uiFont === 'string' && settings.uiFont ? settings.uiFont : '',
    uiSize: typeof settings.uiSize === 'string' && settings.uiSize ? settings.uiSize : '',
    codeFont: typeof settings.codeFont === 'string' && settings.codeFont ? settings.codeFont : '',
    codeSize: typeof settings.codeSize === 'string' && settings.codeSize ? settings.codeSize : '',
    detailLog: !!settings.detailLog,
    authEnabled: !!settings.authEnabled,
    authAccounts: Array.isArray(settings.authAccounts) ? settings.authAccounts : [],
    // 删除数据库与自定义脚本：确认勾选不落盘（每次都要重新确认），
    // 脚本原文只在用户勾选「记住」时由渲染层传入
    resetDb: !!settings.resetDb,
    resetRevoke: settings.resetRevoke !== false,
    postScriptEnabled: !!settings.postScriptEnabled,
    postScript: typeof settings.postScript === 'string' ? settings.postScript : '',
    locale: settings.locale || i18n.getLocale()
  };

  if (settings.password) {
    if (safeStorage.isEncryptionAvailable()) {
      data.passwordEnc = safeStorage.encryptString(settings.password).toString('base64');
    } else {
      data.password = settings.password;
    }
  }

  fs.writeFileSync(settingsFile(), JSON.stringify(data, null, 2), 'utf8');
  return { ok: true };
}

/**
 * 生成创建账号与授权的语句预览。
 *
 * <p>纯计算，不连接也不执行数据库；实际执行在 import:start 中重新生成同一份语句，
 * 渲染层展示的文本不参与执行。</p>
 */
/**
 * 把授权配置统一成账号数组：新结构用 accounts，旧结构（只配置过一个账号）包成单条。
 */
function normalizeAuthAccounts(auth) {
  if (!auth) { return []; }
  if (Array.isArray(auth.accounts)) { return auth.accounts; }
  if (auth.user) {
    return [{
      user: auth.user,
      hosts: auth.hosts || (auth.host ? [auth.host] : []),
      preset: auth.preset,
      password: auth.password
    }];
  }
  return [];
}

// 渲染层按场景预选权限需要与主进程共用同一份预设，避免两处硬编码漂移
ipcMain.on('auth:presets', (event) => {
  event.returnValue = PRESETS;
});

ipcMain.handle('auth:preview', (event, payload) => {
  const data = payload || {};
  const accounts = normalizeAuthAccounts(data);
  if (!accounts.length) {
    return { ok: false, message: t('auth.needAccount'), details: [], statements: [] };
  }

  const statements = [];
  const details = [];
  accounts.forEach((account, index) => {
    try {
      const result = buildGrantSql(Object.assign({}, account, { database: data.database || '' }));
      statements.push.apply(statements, result.statements);
      details.push({ index, ok: true, permissions: result.permissions, hosts: result.hosts });
    } catch (err) {
      details.push({ index, ok: false, message: describeError(err) });
    }
  });

  const failed = details.find((item) => !item.ok);
  return {
    ok: !failed,
    message: failed ? failed.message : '',
    failedIndex: failed ? failed.index : -1,
    statements,
    details
  };
});

// 查询目标库已有账号：只读 mysql.user，排除 MySQL 自带系统账号；
// 连接只用于本次查询，查完即关闭
ipcMain.handle('auth:listUsers', async (event, payload) => {
  const connection = payload && payload.connection ? payload.connection : null;
  if (!connection || !connection.host || !connection.user) {
    return { ok: false, message: t('auth.needConnection') };
  }
  let conn = null;
  try {
    conn = await openConnection(connection);
    const [rows] = await conn.query('SELECT User, Host FROM mysql.user ORDER BY User, Host');
    const systemUsers = ['root', 'mysql.sys', 'mysql.session', 'mysql.infoschema', 'debian-sys-maint'];
    const users = rows
      .filter((row) => row.User && systemUsers.indexOf(row.User) < 0)
      .map((row) => ({ user: row.User, host: row.Host }));
    return { ok: true, users };
  } catch (err) {
    return { ok: false, message: describeError(err) };
  } finally {
    if (conn) {
      // 只读查询结果已确定，关闭失败不影响返回值；连接会随进程或 socket 超时释放
      try { await conn.end(); } catch (closeErr) { /* 忽略关闭异常 */ }
    }
  }
});

// 授权已有账号的预览：只生成 GRANT，不生成 CREATE USER；
// 执行端用同一个 buildGrantSql 重新生成，预览文本不参与执行
ipcMain.handle('auth:previewGrant', (event, payload) => {
  const data = payload || {};
  const users = Array.isArray(data.users) ? data.users : [];
  const statements = [];
  const failed = [];
  users.forEach((item, index) => {
    try {
      const result = buildGrantSql({
        user: item.user,
        hosts: [item.host],
        password: '',
        database: data.database || '',
        preset: data.preset,
        includeCreate: false
      });
      statements.push.apply(statements, result.statements);
    } catch (err) {
      failed.push({ index, message: describeError(err) });
    }
  });
  const first = failed[0];
  return {
    ok: !first,
    message: first ? first.message : '',
    failedIndex: first ? first.index : -1,
    statements
  };
});

/**
 * 预演「导入前删除数据库」将执行的语句。
 *
 * <p>数据来源：所选库是否存在于目标实例，以及这些库的库级与表级授权记录；
 * 处理：只读查询，不执行任何 REVOKE/DROP；结果去向：第三步预览区展示语句清单。
 * 实际执行时由 resetDatabase 重新枚举，预览文本不参与执行。</p>
 */
ipcMain.handle('db:previewReset', async (event, payload) => {
  const connection = payload && payload.connection ? payload.connection : null;
  if (!connection || !connection.host || !connection.user) {
    return { ok: false, message: t('auth.needConnection') };
  }
  try {
    const plan = await previewReset(connection, {
      databases: Array.isArray(payload.databases) ? payload.databases : [],
      revoke: payload.revoke !== false
    });
    return {
      ok: true,
      databases: plan.databases,
      skipped: plan.skipped,
      statements: plan.statements,
      grantees: plan.grantees,
      tableGrants: plan.tableGrants,
      warnings: plan.warnings
    };
  } catch (err) {
    return { ok: false, message: describeError(err) };
  }
});

/**
 * 读取目标实例上可删除的数据库清单（排除系统库）。
 *
 * <p>数据来源：information_schema.SCHEMATA，只读查询后立即断开；
 * 结果去向：第三步「导入前删除数据库」的可勾选清单。</p>
 */
ipcMain.handle('db:listSchemas', async (event, payload) => {
  const connection = payload && payload.connection ? payload.connection : null;
  if (!connection || !connection.host || !connection.user) {
    return { ok: false, message: t('auth.needConnection') };
  }
  try {
    return { ok: true, databases: await listSchemas(connection) };
  } catch (err) {
    return { ok: false, message: describeError(err) };
  }
});

/**
 * 应用信息：版本号、简介、仓库与许可证、运行环境，以及随包打入的准备协议原文。
 *
 * <p>数据来源：package.json 的版本与描述、打包内的 LICENSE 与字体协议文件、
 * 运行时 process.versions；结果去向：关于弹窗的标题、简介、链接、环境行与两个折叠区。</p>
 *
 * <p>portable 标记供渲染层区分更新路径：便携版只打开下载页，安装版走静默升级。
 * 两份协议文本缺失时各自降级为空串，不阻断关于弹窗的其他信息展示。</p>
 */
ipcMain.handle('app:about', () => {
  let fontLicense = '';
  try {
    const raw = fs.readFileSync(
      path.join(__dirname, '..', 'renderer', 'fonts', 'LICENSE.txt'),
      'utf8'
    );
    fontLicense = raw.split('\u0000')[0].trim();
  } catch (err) {
    // 协议文件缺失不影响应用运行，界面只显示字体声明
    fontLicense = '';
  }
  let appLicense = '';
  try {
    appLicense = fs.readFileSync(path.join(__dirname, '..', 'LICENSE'), 'utf8').trim();
  } catch (err) {
    // 打包遗漏 LICENSE 时省略项目许可全文，其余关于信息照常展示
    appLicense = '';
  }
  return {
    version: app.getVersion(),
    description: pkg.description,
    repoUrl: updater.REPO_URL,
    releasesUrl: updater.RELEASES_URL,
    license: pkg.license,
    portable: updater.isPortable(),
    packaged: app.isPackaged,
    versions: {
      electron: process.versions.electron || '',
      chrome: process.versions.chrome || '',
      node: process.versions.node || ''
    },
    appLicense,
    fontLicense
  };
});

/**
 * 把脚本检查结果翻译成当前语言的提示。
 *
 * <p>code 与文案的对应关系集中在这里，渲染层通过同一组键展示同一条信息。</p>
 */
function scriptBlockMessage(check) {
  const keys = {
    mysql: 'script.blockMysql',
    delimiter: 'script.blockDelimiter',
    use: 'script.blockUse'
  };
  const key = keys[check && check.code] || 'script.blockUnknown';
  return t(key, { line: check && check.line ? check.line : 0 });
}

/**
 * 执行前的脚本静态检查：只读，不连接数据库。
 *
 * <p>渲染层在点击开始时先调用一次以获得即时反馈；import:start 会再校验一次，
 * 保证绕过界面也无法提交客户端命令。</p>
 */
ipcMain.handle('script:check', (event, payload) => checkScript(payload && payload.script));

/**
 * 在系统浏览器打开外部链接。
 *
 * <p>安全边界：只放行 https 且主机名精确等于 github.com 的地址。渲染层传入的任意字符串
 * 都先在此校验，避免界面文本被拼接成任意协议或第三方站点后打开。
 * 校验失败与打开失败都只回传原因，由界面显示提示。</p>
 */
const EXTERNAL_HOST = 'github.com';
ipcMain.handle('shell:openExternal', async (event, url) => {
  let target = null;
  try {
    target = new URL(String(url || ''));
  } catch (err) {
    return { ok: false, reason: 'invalidUrl' };
  }
  if (target.protocol !== 'https:' || target.hostname !== EXTERNAL_HOST) {
    return { ok: false, reason: 'notAllowed' };
  }
  try {
    await shell.openExternal(target.toString());
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'openFailed', message: err && err.message ? err.message : String(err) };
  }
});

/**
 * 检查更新：便携版比对远端发布版本，安装版交给 electron-updater 后台下载。
 *
 * <p>开发模式既没有安装器也不存在就地替换的目录，直接返回不支持，
 * 避免在 npm start 下触发升级器的打包路径校验异常。</p>
 */
ipcMain.handle('update:check', async () => {
  if (!app.isPackaged) {
    return { ok: false, mode: 'dev', reason: 'devMode' };
  }
  if (updater.isPortable()) {
    try {
      return await updater.checkPortable(app.getVersion());
    } catch (err) {
      return {
        ok: false,
        mode: 'portable',
        reason: 'checkFailed',
        message: err && err.message ? err.message : String(err)
      };
    }
  }
  return updater.checkInstaller();
});

/**
 * 立即静默安装已下载的新版本（安装版）。
 *
 * <p>导入任务正在写入目标库且持有参数恢复流程，中途重启会留下半导入的库，
 * 因此有任务在跑时只回传 busy，由界面提示稍后安装或退出时自动安装。</p>
 */
ipcMain.handle('update:install', () => {
  if (pendingImport) {
    return { ok: false, reason: 'busy' };
  }
  if (!app.isPackaged || updater.isPortable()) {
    return { ok: false, reason: 'notSupported' };
  }
  return updater.install();
});

ipcMain.handle('settings:load', () => loadSettings());
ipcMain.handle('settings:save', (event, settings) => saveSettings(settings || {}));

/**
 * 按宿主机资源给出并发、提交阈值与分片大小的推荐值。
 *
 * <p>数据来源：操作系统报告的核数与内存；口径：并发取「核数」与「内存允许的档位」
 * 两者较小值并夹在 4–32 之间，每档内存放宽一档并发；提交阈值按总内存分 50/100/200 MB
 * 三档；分片大小按同一内存档位分 64/128/256/512 MB，保证分片大于提交阈值（每片至少一次提交）。
 * 结果去向：第三步三个下拉框标注推荐项并显示依据。</p>
 */
ipcMain.handle('sys:recommend', () => {
  const os = require('os');
  const GB = 1024 * 1024 * 1024;
  const cpus = os.cpus().length || 4;
  const totalGB = Math.round(os.totalmem() / GB);
  const freeGB = Math.round(os.freemem() / GB);

  // 内存档位：8G 及以下最多 4 个 worker，16G 档最多 8 个，32G 档最多 16 个，更大内存放开到 32
  const memCap = totalGB <= 8 ? 4 : totalGB <= 16 ? 8 : totalGB <= 32 ? 16 : 32;
  let workers = Math.max(4, Math.min(32, cpus, memCap));
  // 空闲内存不足时下调，避免多个 worker 同时持有大块缓冲区造成换页
  if (freeGB <= 2) { workers = Math.min(workers, 4); }
  if (freeGB <= 1) { workers = Math.min(workers, 2); }

  // 吸附到下拉框已有档位，保证推荐项能被直接选中
  const WORKER_OPTIONS = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32];
  workers = WORKER_OPTIONS.reduce((best, value) => (
    Math.abs(value - workers) < Math.abs(best - workers) ? value : best
  ), WORKER_OPTIONS[0]);

  const commitMB = totalGB <= 8 ? 50 : totalGB <= 16 ? 100 : 200;
  // 分片大小与提交阈值同按内存档位分档，保证分片大于提交阈值（每片至少一次提交）
  const splitMB = totalGB <= 8 ? 64 : totalGB <= 16 ? 128 : totalGB <= 32 ? 256 : 512;

  return { cpus, totalGB, freeGB, workers, commitMB, splitMB };
});

/**
 * 国际化：渲染层启动时同步取当前语言与字典，切换语言时写回配置。
 */
ipcMain.on('i18n:locale', (event) => {
  event.returnValue = i18n.getLocale();
});
ipcMain.on('i18n:messages', (event) => {
  event.returnValue = i18n.messages();
});
ipcMain.handle('i18n:set', (event, locale) => {
  i18n.setLocale(locale);
  const current = loadSettings();
  saveSettings(Object.assign({}, current, { locale: i18n.getLocale() }));
  // 托盘菜单文案跟随界面语言：切换后立即重建，不等下次启动
  if (tray) {
    tray.setContextMenu(buildTrayMenu());
  }
  return { ok: true, locale: i18n.getLocale() };
});