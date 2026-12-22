const fs = require('fs');

const CHUNK_SIZE = 4 * 1024 * 1024;

/**
 * 按块读取流并逐行异步处理。
 *
 * <p>不用 readline 的 async iterator：它在消费慢（如 await 执行 SQL）时不传播背压，
 * 会把整个文件缓冲进内存。这里用 `for await (const chunk of stream)` 建立块级背压，
 * 内存上限只取决于一个 CHUNK_SIZE 块、跨块残行和当前行。</p>
 *
 * @param {import('stream').Readable} stream
 * @param {(line:string)=>Promise<void>|void} onLine
 */
async function forEachLine(stream, onLine) {
  let carry = Buffer.alloc(0);

  for await (const chunk of stream) {
    const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
    let start = 0;

    for (let i = 0; i < buf.length; i++) {
      if (buf[i] === 0x0a) {
        await onLine(buf.toString('utf8', start, i));
        start = i + 1;
      }
    }

    carry = start < buf.length ? Buffer.from(buf.subarray(start)) : Buffer.alloc(0);
  }

  if (carry.length) {
    await onLine(carry.toString('utf8'));
  }
}

/**
 * 读取指定字节区间并按语句执行。
 *
 * <p>数据来源：dump 文件中已切好的语句区间；处理方式：按块读取该区间，
 * 逐行累积到语句结束分号后回调执行；结果去向：由 onStatement 决定写入哪个连接。</p>
 *
 * @param {string} filePath
 * @param {{start:number,end:number}} range
 * @param {(stmt:string)=>Promise<void>} onStatement
 * @param {{shouldStop?:()=>boolean,onBytes?:(bytes:number)=>void}} [hooks]
 * @returns {Promise<{executed:number,stopped:boolean}>}
 */
async function readRange(filePath, range, onStatement, hooks) {
  const opts = hooks || {};
  const stream = fs.createReadStream(filePath, { start: range.start, end: range.end - 1, highWaterMark: CHUNK_SIZE });

  let buffer = '';
  let executed = 0;
  let stopped = false;
  let bytes = 0;
  let lastEmit = 0;

  await forEachLine(stream, async (line) => {
    if (stopped || (opts.shouldStop && opts.shouldStop())) {
      stopped = true;
      return;
    }

    bytes += Buffer.byteLength(line, 'utf8') + 1;
    buffer += line + '\n';
    if (!line.trimEnd().endsWith(';')) {
      return;
    }

    const stmt = buffer.trim();
    buffer = '';
    if (stmt) {
      await onStatement(stmt);
      executed += 1;
    }

    // 按已读字节持续回传，worker 进度不再只在整段区间完成后跳一次
    if (opts.onBytes) {
      const now = Date.now();
      if (now - lastEmit > 200) {
        lastEmit = now;
        opts.onBytes(bytes);
      }
    }
  });

  stream.destroy();

  if (!stopped && buffer.trim()) {
    await onStatement(buffer.trim());
    executed += 1;
  }

  return { executed, stopped };
}

/**
 * 串行执行结构语句。
 *
 * <p>数据来源：dump 文件；处理方式：单次按块扫描整个文件，只执行非 INSERT 语句
 * （DROP/CREATE/SET/VIEW），跳过注释；结果去向：写入目标库的结构。
 * 按块背压保证内存不随文件大小增长。</p>
 *
 * <p>进度：按已读字节回传；停止：语句间检查 shouldStop。</p>
 */
async function runDDL(filePath, conn, ranges, hooks) {
  const total = ranges.reduce((sum, range) => sum + (range.end - range.start), 0);
  let processed = 0;
  let statements = 0;
  let stopped = false;

  for (const range of ranges) {
    if (stopped || (hooks.shouldStop && hooks.shouldStop())) {
      stopped = true;
      break;
    }

    const result = await readRange(filePath, range, async (stmt) => {
      if (/^\s*INSERT\s+INTO\s/i.test(stmt)) {
        return;
      }
      try {
        await conn.query(stmt);
        statements += 1;
      } catch (err) {
        // 部分导入时视图依赖的表可能不存在，视图失败只告警，不中断整批结构
        if (/^\s*CREATE/i.test(stmt) && /\bVIEW\b/i.test(stmt) && hooks.onWarning) {
          hooks.onWarning({ key: 'main.viewFailed', params: { msg: err.message } });
          return;
        }
        throw err;
      }
    }, {
      shouldStop: hooks.shouldStop,
      onBytes: (bytes) => {
        if (hooks.onProgress) {
          hooks.onProgress({
            phase: 'DDL',
            done: processed + Math.min(bytes, range.end - range.start),
            total,
            statements
          });
        }
      }
    });

    processed += range.end - range.start;

    if (result.stopped) {
      stopped = true;
      break;
    }
  }

  return { statements, stopped };
}

/**
 * 执行一个 worker 负责的分片。
 *
 * <p>数据来源：分片计划中该 worker 的表与数据区间；处理方式：逐表逐区间读取并执行
 * INSERT，按 commitBytes 批量提交；结果去向：写入目标库，已处理字节回传给主进程汇总。</p>
 *
 * <p>停止：语句间检查 shouldStop，跳出后把未提交批 COMMIT，已提交数据保留。</p>
 */
async function runWorkerSlice(filePath, conn, worker, commitBytes, hooks) {
  let processed = 0;
  let inserts = 0;
  let pending = 0;
  let stopped = false;

  for (const table of worker.tables) {
    for (const range of table.ranges) {
      if (hooks.shouldStop && hooks.shouldStop()) {
        stopped = true;
        break;
      }

      const result = await readRange(filePath, range, async (stmt) => {
        await conn.query(stmt);
        inserts += 1;
        pending += Buffer.byteLength(stmt, 'utf8');

        if (pending >= commitBytes) {
          await conn.query('COMMIT');
          pending = 0;
        }
      }, {
        shouldStop: hooks.shouldStop,
        onBytes: (rangeBytes) => {
          if (hooks.onBytes) {
            hooks.onBytes(processed + Math.min(rangeBytes, range.end - range.start));
          }
        }
      });

      processed += range.end - range.start;

      if (hooks.onBytes) {
        hooks.onBytes(processed);
      }

      if (result.stopped) {
        stopped = true;
        break;
      }
    }

    if (stopped) {
      break;
    }
  }

  await conn.query('COMMIT');

  return { inserts, processed, stopped };
}

module.exports = { runDDL, runWorkerSlice, readRange, forEachLine };