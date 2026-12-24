const fs = require('fs');

const PROGRESS_STEP = 2 * 1024 * 1024;

/**
 * 按行扫描文件，回调携带每行的全局字节偏移。
 *
 * <p>用 Buffer 分块读取并自行识别换行，目的是拿到每行在文件中的精确起止偏移，
 * 供分片执行时用 createReadStream 的 start/end 直接读取指定语句区间。</p>
 *
 * <p>跨块的半行存放在 carry 中，下一块到达后拼接；carryOffset 始终等于
 * carry 首字节在文件中的偏移。</p>
 *
 * @param {string} filePath
 * @param {(line:string,start:number,end:number)=>void} onLine
 * @returns {Promise<void>}
 */
function scanLines(filePath, onLine) {
  return new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath, { highWaterMark: 4 * 1024 * 1024 });
    let carry = Buffer.alloc(0);
    let carryOffset = 0;

    stream.on('data', (chunk) => {
      const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      let start = 0;

      // 用原生 indexOf 找换行：逐字节 JS 循环在数 GB 文件上会把扫描阶段变成纯 CPU 瓶颈，
      // 而 indexOf 由原生实现扫描，查找的字节与切分位置完全一致
      let newline = buf.indexOf(0x0a, start);
      while (newline !== -1) {
        onLine(buf.toString('utf8', start, newline), carryOffset + start, carryOffset + newline + 1);
        start = newline + 1;
        newline = buf.indexOf(0x0a, start);
      }

      carry = start < buf.length ? Buffer.from(buf.subarray(start)) : Buffer.alloc(0);
      carryOffset += start;
    });

    stream.on('end', () => {
      if (carry.length) {
        onLine(carry.toString('utf8'), carryOffset, carryOffset + carry.length);
      }
      resolve();
    });

    stream.on('error', reject);
  });
}

/**
 * 统计一条 INSERT 语句实际插入的行数。
 *
 * <p>mysqldump 的 extended INSERT 形如 `VALUES (...),(...),(...)`，每个顶层括号组是一行。
 * 用 `),(` 出现次数推算，避免在 7.9GB 文件上再做一次逐字符扫描；
 * 结果用于导入结束后与目标库 COUNT(*) 比对，判断是否缺数据。</p>
 */
function countValueRows(stmt) {
  let rows = 1;
  let index = stmt.indexOf('),(');
  while (index !== -1) {
    rows += 1;
    index = stmt.indexOf('),(', index + 3);
  }
  return rows;
}

// 合并后单段的上限：dump 中连续的 INSERT 之间只隔一个换行，不设上限时一张表会合并成
// 单独一段，表内切块就永远拿不到可分配的粒度。按 64MB 左右切段，既减少开关文件次数，
// 又保留重新组合的余地
const MAX_MERGED_BYTES = 64 * 1024 * 1024;

/**
 * 合并相邻或紧邻的语句区间，减少分片执行时打开文件的次数。
 *
 * <p>数据来源：扫描阶段登记的单条语句区间；处理方式：按起始偏移排序后，只合并间隔
 * 不超过 64 字节、且合并后不超过 {@code MAX_MERGED_BYTES} 的相邻区间；结果去向：
 * 作为该表的数据区间交给分片计划，必要时再按目标分片字节重新组合。</p>
 *
 * <p>设置单段上限的原因：dump 的 INSERT 连续排列，无上限时整张表会合并成一段，
 * 分片计划无法把同一张表拆给多个 worker。上限只影响区间数量，不改变覆盖范围。</p>
 *
 * @param {Array<{start:number,end:number}>} ranges
 * @returns {Array<{start:number,end:number}>}
 */
function mergeRanges(ranges) {
  const sorted = ranges.slice().sort((a, b) => a.start - b.start);
  const merged = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    const canMerge = last && range.start <= last.end + 64 &&
      (last.end - last.start) < MAX_MERGED_BYTES;
    if (canMerge) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ start: range.start, end: range.end });
    }
  }
  return merged;
}

/**
 * 扫描 mysqldump 文件，统计规模并记录每张表的数据区间与全部结构语句区间。
 *
 * <p>数据来源：用户选择的 SQL 文件；处理方式：逐行识别表边界与语句结束，
 * INSERT 语句归入所属表的数据区间，其余语句归入结构区间；
 * 结果去向：界面展示表数与 INSERT 数，导入时据此生成分片计划与串行 DDL 清单。</p>
 *
 * @param {string} filePath
 * @param {(bytesRead:number,total:number,tables:number,inserts:number)=>void} [onProgress]
 * @returns {Promise<{total:number,tables:number,inserts:number,bytesRead:number,tableList:Array,ddlRanges:Array,source:Object,caseCollisions:Array}>}
 */
async function scanDump(filePath, onProgress) {
  const total = fs.statSync(filePath).size;
  const tableMap = new Map();
  const tableList = [];
  const ddlRanges = [];
  // dump 头部记录的源实例信息：sql_mode 等实例配置不在 dump 中，
  // 这里只能拿到版本与源库名，供导入时与目标实例比对
  const source = { version: '', host: '', database: '' };
  let headerDone = false;

  let tables = 0;
  let inserts = 0;
  let currentTable = null;
  let buffer = '';
  let stmtStart = null;
  let bytesRead = 0;
  let lastEmit = 0;

  await scanLines(filePath, (line, lineStart, lineEnd) => {
    bytesRead = lineEnd;

    // 只在第一条建表标记或第一条语句之前解析头部，避免对全文件做无谓匹配
    if (!headerDone) {
      if (!source.version && line.startsWith('-- Server version')) {
        source.version = line.slice('-- Server version'.length).trim();
      }
      if (!source.host && line.startsWith('-- Host:')) {
        // mysqldump 把主机与库名写在同一行：`-- Host: 172.16.16.184    Database: bp-lims`
        const head = line.match(/^-- Host:\s*(\S+)\s+Database:\s*(.+?)\s*$/);
        if (head) {
          source.host = head[1];
          source.database = head[2];
        }
      }
    }

    if (line.startsWith('-- Table structure for table')) {
      headerDone = true;
      const match = line.match(/`([^`]+)`/);
      currentTable = match ? match[1] : null;
      tables += 1;
      buffer = '';
      stmtStart = null;

      // 空表没有 INSERT，也要在扫描阶段登记，否则用户无法单独选中它建表
      if (currentTable && !tableMap.has(currentTable)) {
        const table = {
          name: currentTable,
          ranges: [],
          ddlRanges: [],
          bytes: 0,
          expectedRows: 0,
          insertStatements: 0
        };
        tableMap.set(currentTable, table);
        tableList.push(table);
      }
      return;
    }

    // 视图结构跟在所有表之后，不归属任何表，作为全局语句始终执行
    if (line.startsWith('-- Temporary view structure') ||
        line.startsWith('-- Final view structure')) {
      currentTable = null;
      return;
    }

    if (line.startsWith('--') || (line.startsWith('/*') && !line.startsWith('/*!'))) {
      return;
    }

    if (stmtStart === null) {
      stmtStart = lineStart;
      // 没有建表标记的 dump 也会在这里结束头部解析
      headerDone = true;
    }
    buffer += line + '\n';

    if (!line.trimEnd().endsWith(';')) {
      return;
    }

    const stmt = buffer.trim();
    const range = { start: stmtStart, end: lineEnd };
    buffer = '';
    stmtStart = null;

    if (/^\s*INSERT\s+INTO\s/i.test(stmt)) {
      inserts += 1;
      if (currentTable) {
        const table = tableMap.get(currentTable);
        if (!table) {
          return;
        }
        table.ranges.push(range);
        table.bytes += range.end - range.start;
        table.expectedRows += countValueRows(stmt);
        table.insertStatements += 1;
      }
    } else {
      // 表内结构语句跟随该表：只导入选中的表时，未选中的表连结构都不碰
      const owner = currentTable ? tableMap.get(currentTable) : null;
      if (owner) {
        owner.ddlRanges.push(range);
      } else {
        ddlRanges.push(range);
      }
    }

    if (onProgress && lineEnd - lastEmit >= PROGRESS_STEP) {
      lastEmit = lineEnd;
      onProgress(bytesRead, total, tables, inserts);
    }
  });

  for (const table of tableList) {
    table.ranges = mergeRanges(table.ranges);
  }

  // 仅大小写不同的表名在 lower_case_table_names=1 的目标上会互相覆盖，
  // 扫描阶段就给出清单，导入前提示用户，避免导入后才在数据层发现缺表
  const caseCollisions = [];
  const lowerSeen = new Map();
  for (const table of tableList) {
    const key = table.name.toLowerCase();
    const previous = lowerSeen.get(key);
    if (previous && previous !== table.name) {
      caseCollisions.push([previous, table.name]);
    } else {
      lowerSeen.set(key, table.name);
    }
  }

  if (onProgress) {
    onProgress(bytesRead, total, tables, inserts);
  }

  return { total, tables, inserts, bytesRead, tableList, ddlRanges, source, caseCollisions };
}

module.exports = { scanDump, scanLines, mergeRanges };