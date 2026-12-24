const fs = require('fs');
const path = require('path');

// 缓存格式版本：表区间结构或字段语义变化时递增，旧缓存整体失效并重新扫描。
// 2：扫描结果新增 dump 头部来源信息（source）与表名大小写冲突清单（caseCollisions），
// 旧缓存缺少这两项，导入时的实例配置差异检查会拿不到源版本
const FORMAT_VERSION = 2;
// 最多保留最近使用的若干份扫描结果，避免缓存文件随使用次数无限增长
const MAX_ENTRIES = 5;
// 单份扫描结果的序列化上限：超过则不落盘，宁可下次重扫也不让缓存文件膨胀
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;

function emptyStore() {
  return { version: FORMAT_VERSION, entries: [] };
}

/**
 * 读取缓存文件；文件不存在、格式版本不符或内容损坏时按空缓存处理。
 *
 * <p>数据来源：应用 userData 目录下的缓存 JSON；结果去向：供 {@link read} 查找，
 * 读取失败只意味着本次需要重扫，不向上抛错。</p>
 *
 * @param {string} cacheFile
 * @returns {Promise<{version:number, entries:Array}>}
 */
async function readStore(cacheFile) {
  try {
    const raw = await fs.promises.readFile(cacheFile, 'utf8');
    const data = JSON.parse(raw);
    if (!data || data.version !== FORMAT_VERSION || !Array.isArray(data.entries)) {
      return emptyStore();
    }
    return data;
  } catch (err) {
    // 首次运行、缓存被清理或 JSON 损坏都走这里：按空缓存继续，scanDump 会重新扫描
    return emptyStore();
  }
}

/**
 * 按文件指纹读取上次的扫描结果。
 *
 * <p>只有路径、大小、修改时间三者都一致才视为命中；任一变化（文件被替换、
 * 重新导出）都按失效处理，由调用方重新扫描，避免用旧区间导入新文件。</p>
 *
 * @param {string} cacheFile
 * @param {string} filePath
 * @param {{size:number, mtimeMs:number}} stat
 * @returns {Promise<Object|null>} 命中的扫描结果；未命中返回 null
 */
async function read(cacheFile, filePath, stat) {
  const store = await readStore(cacheFile);
  const entry = store.entries.find((item) => item && item.path === filePath &&
    item.size === stat.size && item.mtimeMs === stat.mtimeMs);
  return entry && entry.result ? entry.result : null;
}

/**
 * 写入扫描结果，并保留最近使用的若干份。
 *
 * <p>数据来源：本次 scanDump 的返回值与文件 stat；处理方式：先写同目录临时文件再
 * rename，避免进程中断留下半截 JSON；结果去向：下次打开同一文件且指纹未变时
 * 直接复用，跳过整份重扫。</p>
 *
 * <p>写入失败不阻断调用方：返回 { ok: false, error }，由调用方决定是否提示；
 * 单份结果超过上限时返回 error = 'too-large'，不落盘。</p>
 *
 * @param {string} cacheFile
 * @param {string} filePath
 * @param {{size:number, mtimeMs:number}} stat
 * @param {Object} result
 * @returns {Promise<{ok:boolean, error?:string}>}
 */
async function write(cacheFile, filePath, stat, result) {
  const entry = {
    path: filePath,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
    savedAt: Date.now(),
    result
  };

  if (Buffer.byteLength(JSON.stringify(entry), 'utf8') > MAX_ENTRY_BYTES) {
    return { ok: false, error: 'too-large' };
  }

  const store = await readStore(cacheFile);
  store.entries = store.entries.filter((item) => item && item.path !== filePath);
  store.entries.unshift(entry);
  if (store.entries.length > MAX_ENTRIES) {
    store.entries.length = MAX_ENTRIES;
  }

  // 临时名带 pid 与时间戳，避免两次扫描并发写入互相覆盖同一个临时文件
  const tmpFile = cacheFile + '.' + process.pid + '.' + Date.now() + '.tmp';
  try {
    await fs.promises.mkdir(path.dirname(cacheFile), { recursive: true });
    await fs.promises.writeFile(tmpFile, JSON.stringify(store), 'utf8');
    await fs.promises.rename(tmpFile, cacheFile);
    return { ok: true };
  } catch (err) {
    try {
      await fs.promises.unlink(tmpFile);
    } catch (cleanupErr) {
      // 临时文件可能根本没创建成功，清理失败不改变写入失败这一事实
    }
    return { ok: false, error: err.message };
  }
}

module.exports = { read, write, FORMAT_VERSION, MAX_ENTRIES, MAX_ENTRY_BYTES };