const https = require('https');

const REPO_OWNER = 'caixibei';
const REPO_NAME = 'octo-migrate';
const REPO_URL = 'https://github.com/' + REPO_OWNER + '/' + REPO_NAME;
const RELEASES_URL = REPO_URL + '/releases';
// 取发布列表而不是 /releases/latest：latest 接口只返回正式版，
// 本项目的内测版以 prerelease 发布，用 latest 会永远查不到新版本
const RELEASES_API =
  'https://api.github.com/repos/' + REPO_OWNER + '/' + REPO_NAME + '/releases?per_page=10';
const REQUEST_TIMEOUT_MS = 10000;

/**
 * GitHub Releases 更新检查与应用内静默升级。
 *
 * <p>分发形态决定更新路径：便携版是单文件 exe，运行期由 electron-builder 的启动器注入
 * {@code PORTABLE_EXECUTABLE_DIR}，无法就地替换，只做「检查版本 + 打开下载页」；
 * 安装版（NSIS）交给 {@link https://www.electron.build/auto-update electron-updater}
 * 后台下载并静默重启安装。</p>
 *
 * <p>本模块不写任何业务数据，只读取远端发布信息并向界面推送更新状态。</p>
 */

/**
 * 判断当前进程是否为便携版。
 *
 * <p>数据来源：electron-builder portable 启动器注入的环境变量
 * （app-builder-lib/templates/nsis/portable.nsi）；安装版与开发模式都不存在该变量，
 * 因此调用方还需配合 {@code app.isPackaged} 区分开发模式。</p>
 */
function isPortable() {
  return Boolean(process.env.PORTABLE_EXECUTABLE_DIR || process.env.PORTABLE_EXECUTABLE_FILE);
}

/**
 * 把版本字符串解析为可比较结构。
 *
 * <p>支持 {@code v1.2.3}、{@code 0.1.0-beta}、{@code 0.1.0-beta.2} 等形式。
 * 无法解析时返回 null，调用方按「无法比较」处理，不抛出异常。</p>
 */
function parseVersion(value) {
  const text = String(value || '').trim().replace(/^v/i, '');
  const match = text.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/);
  if (!match) {
    return null;
  }
  return {
    nums: [Number(match[1]), Number(match[2] || 0), Number(match[3] || 0)],
    pre: match[4] ? match[4].split('.') : []
  };
}

/**
 * 比较两段预发布标识，遵循 semver 的优先级规则。
 *
 * <p>无预发布标识的版本高于同号的预发布版本（{@code 1.0.0 > 1.0.0-beta}）；
 * 标识逐段比较，纯数字段按数值比较且优先级低于字母段。</p>
 */
function comparePre(a, b) {
  if (!a.length && !b.length) {
    return 0;
  }
  if (!a.length) {
    return 1;
  }
  if (!b.length) {
    return -1;
  }
  const total = Math.max(a.length, b.length);
  for (let i = 0; i < total; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === undefined) {
      return -1;
    }
    if (right === undefined) {
      return 1;
    }
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      const diff = Number(left) - Number(right);
      if (diff !== 0) {
        return diff > 0 ? 1 : -1;
      }
    } else if (leftNumeric) {
      return -1;
    } else if (rightNumeric) {
      return 1;
    } else if (left !== right) {
      return left > right ? 1 : -1;
    }
  }
  return 0;
}

/**
 * 比较两个版本号，返回 1（前者新）、0（相同）、-1（后者新）。
 *
 * <p>任一侧无法解析时返回 0，调用方据此判定「无可用新版本」，
 * 避免远端标签格式异常时误报更新。</p>
 */
function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) {
    return 0;
  }
  for (let i = 0; i < 3; i += 1) {
    if (left.nums[i] !== right.nums[i]) {
      return left.nums[i] > right.nums[i] ? 1 : -1;
    }
  }
  return comparePre(left.pre, right.pre);
}

/**
 * 请求 GitHub API 并解析 JSON。
 *
 * <p>只接受 2xx；非 2xx（含未发布任何版本时的 404）、超时与网络错误统一 reject，
 * 由调用方转成界面可见的失败提示，不在此处吞掉错误。</p>
 */
function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'OctoMigrate-For-MySQL',
          Accept: 'application/vnd.github+json'
        }
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(new Error('HTTP ' + res.statusCode));
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
  });
}

/**
 * 便携版更新检查：读取远端发布列表，取出最新一条非草稿发布与当前版本比较。
 *
 * <p>数据来源：GitHub Releases API；结果去向：调用方据此在关于弹窗显示新版本号与下载页链接。
 * 没有可用发布时按「已是最新」返回，避免首次使用就报错。</p>
 *
 * @param {string} currentVersion 当前应用版本（app.getVersion()）
 */
async function checkPortable(currentVersion) {
  const releases = await fetchJson(RELEASES_API);
  const release = Array.isArray(releases) ? releases.find((item) => item && !item.draft) : null;
  if (!release) {
    return {
      ok: true,
      mode: 'portable',
      hasUpdate: false,
      current: currentVersion,
      latest: currentVersion,
      url: RELEASES_URL
    };
  }
  const tag = String(release.tag_name || release.name || '');
  return {
    ok: true,
    mode: 'portable',
    hasUpdate: compareVersions(tag, currentVersion) > 0,
    current: currentVersion,
    latest: tag || currentVersion,
    url: release.html_url || RELEASES_URL
  };
}

let autoUpdater = null;

/**
 * 懒加载 electron-updater。
 *
 * <p>开发模式（未打包）不需要也不应加载升级器；依赖缺失时返回 null，
 * 由调用方返回「当前渠道不支持」而不是抛错中断界面。</p>
 */
function loadAutoUpdater() {
  if (autoUpdater) {
    return autoUpdater;
  }
  try {
    autoUpdater = require('electron-updater').autoUpdater;
    return autoUpdater;
  } catch (err) {
    return null;
  }
}

/**
 * 注册安装版升级事件，把下载进度与结果推送到界面。
 *
 * <p>安装时机与导入任务互斥：导入进行中只标记「已就绪」，交由
 * {@code autoInstallOnAppQuit} 在退出时安装，避免中途重启造成半导入的目标库。
 * 空闲时静默安装并重启，满足安装版「静默升级」的约定。</p>
 *
 * @param {{isBusy: () => boolean, send: (payload: object) => void}} hooks
 *        isBusy 判断当前是否有导入任务；send 把更新事件推给渲染层
 * @returns {boolean} electron-updater 是否可用
 */
function initInstaller(hooks) {
  const updater = loadAutoUpdater();
  if (!updater) {
    return false;
  }
  const isBusy = hooks && typeof hooks.isBusy === 'function' ? hooks.isBusy : () => false;
  const send = hooks && typeof hooks.send === 'function' ? hooks.send : () => {};

  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;

  updater.on('update-available', (info) => {
    send({ state: 'available', version: info && info.version ? info.version : '' });
  });
  updater.on('update-not-available', () => {
    send({ state: 'none' });
  });
  updater.on('download-progress', (progress) => {
    send({ state: 'downloading', percent: Math.round((progress && progress.percent) || 0) });
  });
  updater.on('update-downloaded', (info) => {
    const version = info && info.version ? info.version : '';
    if (isBusy()) {
      send({ state: 'ready-busy', version });
      return;
    }
    send({ state: 'ready', version });
    // 留出一帧以上的时间让界面先显示「正在重启安装」，再执行静默安装
    setTimeout(() => {
      try {
        updater.quitAndInstall(true, true);
      } catch (err) {
        send({ state: 'error', message: err && err.message ? err.message : String(err) });
      }
    }, 1200);
  });
  updater.on('error', (err) => {
    send({ state: 'error', message: err && err.message ? err.message : String(err) });
  });

  return true;
}

/**
 * 安装版更新检查：交给 electron-updater 查询发布并在后台下载。
 *
 * <p>结果不在此处返回，下载进度与就绪状态经 {@link initInstaller} 注册的事件推送。</p>
 */
async function checkInstaller() {
  const updater = loadAutoUpdater();
  if (!updater) {
    return { ok: false, mode: 'installer', reason: 'updaterMissing' };
  }
  try {
    await updater.checkForUpdates();
    return { ok: true, mode: 'installer' };
  } catch (err) {
    return {
      ok: false,
      mode: 'installer',
      reason: 'checkFailed',
      message: err && err.message ? err.message : String(err)
    };
  }
}

/**
 * 立即执行静默安装并重启（安装版）。
 *
 * <p>仅在无导入任务时由调用方放行；依赖已下载完成，否则 electron-updater 会自行报错。</p>
 */
function install() {
  const updater = loadAutoUpdater();
  if (!updater) {
    return { ok: false, reason: 'updaterMissing' };
  }
  try {
    updater.quitAndInstall(true, true);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: 'installFailed', message: err && err.message ? err.message : String(err) };
  }
}

module.exports = {
  REPO_URL,
  RELEASES_URL,
  isPortable,
  parseVersion,
  compareVersions,
  checkPortable,
  initInstaller,
  checkInstaller,
  install
};