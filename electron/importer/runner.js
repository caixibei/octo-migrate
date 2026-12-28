const fs = require('fs');

const CHUNK_SIZE = 4 * 1024 * 1024;

// 每个 worker 的语句流水线窗口：同一连接上连续发起的查询按发起顺序排队执行，
// 客户端不再为每条语句单独等一次往返。按条数与字节双阈值控制内存：
// 小语句攒到 64 条一批，大语句（如 1MB 的 extended INSERT）攒到 4MB 提前收批
const PIPELINE_MAX_STATEMENTS = 64;
const PIPELINE_MAX_BYTES = 4 * 1024 * 1024;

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

    // 与扫描阶段一致，用原生 indexOf 找换行；await onLine 仍在循环内逐行等待，
    // 保持块级背压不变
    let newline = buf.indexOf(0x0a, start);
    while (newline !== -1) {
      await onLine(buf.toString('utf8', start, newline));
      start = newline + 1;
      newline = buf.indexOf(0x0a, start);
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
 * <p>数据来源：分片计划中该 worker 的表与数据区间；处理方式：逐表逐区间读取语句，
 * 按条数与字节双阈值攒成一批后一次性发到连接上，整批完成再继续读取；按
 * commitBytes 批量提交；结果去向：写入目标库，已处理字节回传给主进程汇总。</p>
 *
 * <p>流水线的意义：同一连接上的查询由 mysql2 按 FIFO 排队、按语句顺序执行，
 * 客户端连续发起后只需等待整批完成，不再为每条语句单独等一次往返。默认的
 * 1MB extended INSERT 收益有限，逐行 INSERT 的 dump 收益明显。</p>
 *
 * <p>停止：语句间检查 shouldStop；已读取并进入当前批的语句仍会执行完再退出，
 * 停止粒度最粗为一批。退出后把未提交批 COMMIT，已提交数据保留。</p>
 *
 * <p>日志钩子：提供 hooks.onStatement 时每条语句执行后回调一次，不提供则无额外开销。</p>
 */
async function runWorkerSlice(filePath, conn, worker, commitBytes, hooks) {
  let processed = 0;
  let inserts = 0;
  let pending = 0;
  let stopped = false;
  let batch = [];
  let batchBytes = 0;

  /**
   * 把当前批语句一次性发到连接上并等待整批完成。
   *
   * <p>用 allSettled 而不是 all：每条语句都有错误处理者，某条失败时不会留下
   * 未处理的 Promise 拒绝；整批执行完后把第一个错误抛给调用方。失败发生时，
   * 同批已发出的语句仍会执行，这批之后的语句不再发送；未提交数据随连接关闭回滚，
   * 已提交的批次保留。</p>
   *
   * <p>提供 hooks.onStatement 时，每条语句按 mysql2 返回顺序回调一次执行结果
   * （成功带结果集，失败带原始错误），供详细日志逐条输出；未提供时不增加额外包装。</p>
   */
  async function flushBatch() {
    if (!batch.length) {
      return;
    }

    const statements = batch;
    const bytes = batchBytes;
    batch = [];
    batchBytes = 0;

    const settled = await Promise.allSettled(statements.map((stmt) => {
      const queryPromise = conn.query(stmt);
      if (!hooks.onStatement) {
        return queryPromise;
      }
      return queryPromise.then(
        (result) => {
          hooks.onStatement({ sql: stmt, ok: true, result: result && result[0] });
          return result;
        },
        (error) => {
          hooks.onStatement({ sql: stmt, ok: false, error });
          throw error;
        }
      );
    }));
    const failure = settled.find((item) => item.status === 'rejected');
    if (failure) {
      throw failure.reason;
    }

    inserts += statements.length;
    pending += bytes;

    if (pending >= commitBytes) {
      await conn.query('COMMIT');
      pending = 0;
    }
  }

  // 未达阈值时只入批不等待，读取继续推进；达到阈值才执行并等待，形成块级背压
  const enqueue = async (stmt) => {
    batch.push(stmt);
    batchBytes += Buffer.byteLength(stmt, 'utf8');
    if (batch.length >= PIPELINE_MAX_STATEMENTS || batchBytes >= PIPELINE_MAX_BYTES) {
      await flushBatch();
    }
  };

  for (const table of worker.tables) {
    for (const range of table.ranges) {
      if (hooks.shouldStop && hooks.shouldStop()) {
        stopped = true;
        break;
      }

      const result = await readRange(filePath, range, async (stmt) => {
        await enqueue(stmt);
      }, {
        shouldStop: hooks.shouldStop,
        onBytes: (rangeBytes) => {
          if (hooks.onBytes) {
            hooks.onBytes(processed + Math.min(rangeBytes, range.end - range.start));
          }
        }
      });

      // 区间结束先清空批次，避免上一段的语句拖到下一个区间才执行
      await flushBatch();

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