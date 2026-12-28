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
 * <p>二级索引延后：{@code hooks.deferIndexTables} 命中的表在建表时剥离普通二级索引
 * （{@code KEY}，不含 {@code PRIMARY KEY} / {@code UNIQUE KEY}），返回 deferredIndexes，
 * 由数据灌完后 {@link rebuildIndexes} 一次性排序构建。理由：随插随建索引是
 * 随机写 B+ 树并受缓冲池限制反复落盘；全量数据就位后建索引可顺序扫描 + 排序批量装载，
 * 大表上是数倍差距。UNIQUE KEY 保持内联——它承载唯一性语义，延后会把「导入时的
 * 重复键」推迟到补建阶段才暴露。</p>
 *
 * <p>进度：按已读字节回传；停止：语句间检查 shouldStop。</p>
 *
 * @returns {Promise<{statements:number, stopped:boolean, deferredIndexes:Array<{table:string, alter:string}>}>}
 */
async function runDDL(filePath, conn, ranges, hooks) {
  const total = ranges.reduce((sum, range) => sum + (range.end - range.start), 0);
  let processed = 0;
  let statements = 0;
  let stopped = false;
  const deferredIndexes = [];
  const deferTables = hooks && hooks.deferIndexTables ? hooks.deferIndexTables : null;

  for (const range of ranges) {
    if (stopped || (hooks.shouldStop && hooks.shouldStop())) {
      stopped = true;
      break;
    }

    const result = await readRange(filePath, range, async (stmt) => {
      if (/^\s*INSERT\s+INTO\s/i.test(stmt)) {
        return;
      }

      // 只有建表语句会被拆分索引；其余语句原样执行
      let toRun = stmt;
      const create = deferTables ? splitCreateTable(stmt) : null;
      if (create && deferTables.has(create.table)) {
        toRun = create.create;
        if (!create.alter) {
          // 剥离后没有可延后的索引（如只有主键/唯一键），按原语句执行
          toRun = stmt;
        }
      }

      try {
        await conn.query(toRun);
        statements += 1;
        if (create && toRun !== stmt && create.alter) {
          deferredIndexes.push({ table: create.table, alter: create.alter });
          if (hooks.onDeferred) {
            hooks.onDeferred({ table: create.table, keys: create.keys });
          }
        }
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

  return { statements, stopped, deferredIndexes };
}

function quoteId(name) {
  return '`' + String(name).replace(/`/g, '``') + '`';
}

/**
 * 解析 CREATE TABLE 语句，拆出普通二级索引定义。
 *
 * <p>数据来源：dump 中单条 CREATE TABLE 原文；处理：按行识别 {@code KEY `name` (...)}
 * 定义（不匹配 PRIMARY KEY / UNIQUE KEY / FULLTEXT / SPATIAL / CONSTRAINT），
 * 从建表体中移除并拼成一条 ALTER TABLE；结果去向：{@link runDDL} 用剥离后的建表语句
 * 建表，并把 alter 交给 {@link rebuildIndexes} 在灌数后执行。</p>
 *
 * <p>边界与安全规则：
 * <ul>
 *   <li>不是 CREATE TABLE 时返回 null；</li>
 *   <li>含 {@code FOREIGN KEY} / {@code CONSTRAINT} 的表不拆分——InnoDB 需要子表外键列上的索引，
 *       被剥离后会在建表时自动补建一个同名索引，与后续补建形成重复索引；</li>
 *   <li>含 {@code PARTITION} 的表不拆分——分区表的 ALTER 可能重建全部分区，代价不可控；</li>
 *   <li>非 InnoDB 引擎不拆分——MyISAM 的索引构建行为与并发写入语义不同；</li>
 *   <li>首列是 {@code AUTO_INCREMENT} 列的普通 KEY 不剥离——MySQL 要求自增列必须是某个索引的首列，
 *       该 KEY 往往是自增列唯一的索引载体，剥离后建表直接报 1075（only one auto column and it
 *       must be defined as a key）；</li>
 *   <li>没有可剥离的 KEY 时 alter 为空串，调用方按原语句执行。</li>
 * </ul>
 *
 * <p>移除行后若建表体最后一项带逗号，删掉该逗号保证语法有效。</p>
 *
 * @param {string} stmt 单条语句原文
 * @returns {{table:string, create:string, alter:string, keys:number}|null}
 */
function splitCreateTable(stmt) {
  const head = /^\s*CREATE\s+TABLE\s+`((?:[^`]|``)+)`/i.exec(stmt);
  if (!head) {
    return null;
  }
  // 外键、分区、非 InnoDB：延后建索引会改变语义或代价不可控，保持原语句
  if (/FOREIGN\s+KEY|CONSTRAINT|PARTITION\s+BY/i.test(stmt)) {
    return null;
  }
  if (!/ENGINE\s*=\s*InnoDB/i.test(stmt)) {
    return null;
  }
  const table = head[1].replace(/``/g, '`');
  const lines = stmt.split('\n');
  const kept = [];
  const adds = [];
  const autoColumns = collectAutoColumns(lines);

  for (const line of lines) {
    // 普通二级索引：行首缩进后直接是 KEY `名称`；PRIMARY/UNIQUE/FULLTEXT/SPATIAL 均不匹配
    if (/^\s+KEY\s+`/.test(line)) {
      const first = firstKeyColumn(line);
      // 自增列唯一的索引载体（常见于主键在别的列上的表）必须留在建表语句里；
      // 首列无法可靠解析时同样保留，宁可少延后一个索引，也不能让建表失败
      if (autoColumns.size && (first === null || autoColumns.has(first))) {
        kept.push(line);
        continue;
      }
      adds.push('ADD ' + line.trim().replace(/,\s*$/, ''));
      continue;
    }
    kept.push(line);
  }

  if (!adds.length) {
    return { table, create: stmt, alter: '', keys: 0 };
  }

  // 移除中间行后，最后一条定义可能仍带逗号；从表体末尾向前跳过收尾的 `)` 行与空行，
  // 找到最后一条真实定义行去掉尾逗号（CRLF 下该行末尾带 \r，replace 的 \s* 一并覆盖）
  for (let i = kept.length - 1; i >= 0; i -= 1) {
    if (/^\s*\)/.test(kept[i]) || !kept[i].trim()) {
      continue;
    }
    kept[i] = kept[i].replace(/,\s*$/, '');
    break;
  }

  return {
    table,
    create: kept.join('\n'),
    alter: 'ALTER TABLE ' + quoteId(table) + ' ' + adds.join(', '),
    keys: adds.length
  };
}

/**
 * 取建表语句中的自增列名（统一小写，MySQL 列名不区分大小写）。
 *
 * <p>数据来源：CREATE TABLE 的列定义行；处理：只认行首为列名的行且该行含
 * {@code AUTO_INCREMENT}，键定义、约束与表选项行跳过；结果去向：供
 * {@link splitCreateTable} 判断哪些普通 KEY 是自增列唯一的索引载体，必须保留。</p>
 *
 * @param {string[]} lines CREATE TABLE 按行拆分后的原始行
 * @returns {Set<string>}
 */
function collectAutoColumns(lines) {
  const cols = new Set();
  for (const line of lines) {
    if (!/\bAUTO_INCREMENT\b/i.test(line)) {
      continue;
    }
    if (/^\s*(?:PRIMARY\b|UNIQUE\b|KEY\b|FULLTEXT\b|SPATIAL\b|INDEX\b|CONSTRAINT\b|\))/i.test(line)) {
      continue;
    }
    const quoted = /^\s*`((?:[^`]|``)+)`/.exec(line);
    const plain = /^\s*([A-Za-z0-9_$]+)\s/.exec(line);
    const match = quoted || plain;
    if (match) {
      cols.add(match[1].replace(/``/g, '`').toLowerCase());
    }
  }
  return cols;
}

/**
 * 取普通 KEY 定义行的首列名（小写）；无法可靠解析时返回 null。
 *
 * <p>数据来源：{@code KEY `名称` (`列` ...)} 形式的索引定义行；处理：只取首个反引号
 * 列名，前缀长度（{@code `col`(10)}）不影响取列名，表达式索引取不到列名返回 null；
 * 结果去向：由 {@link splitCreateTable} 与自增列集合比对决定该 KEY 是否延后。</p>
 *
 * @param {string} line 索引定义行
 * @returns {string|null}
 */
function firstKeyColumn(line) {
  const match = /^\s+KEY\s+`(?:[^`]|``)+`\s*\(\s*`((?:[^`]|``)+)`/.exec(line);
  return match ? match[1].replace(/``/g, '`').toLowerCase() : null;
}

/**
 * 灌数完成后一次性补建被延后的二级索引。
 *
 * <p>数据来源：{@link runDDL} 返回的 deferredIndexes；处理：多连接并发执行各自的
 * ALTER TABLE，每条 ALTER 把该表全部待建索引合并成一次排序构建；结果去向：
 * 索引写回目标库，成功/失败明细交给调用方写日志（失败不回滚已导入的数据）。</p>
 *
 * <p>并发上限由调用方按连接数控制；本函数按连接逐个取任务，单个失败不影响其它表。</p>
 *
 * @param {Array<import('mysql2/promise').Connection>} conns 已切到目标库的连接
 * @param {Array<{table:string, alter:string}>} items 待补建索引
 * @param {{onTable?:(name:string,index:number,total:number)=>void}} [hooks]
 * @returns {Promise<{total:number, built:number, failed:Array<{table:string,msg:string}>}>}
 */
async function rebuildIndexes(conns, items, hooks) {
  const list = Array.isArray(items) ? items.slice() : [];
  const failed = [];
  let built = 0;
  let cursor = 0;

  async function worker(conn) {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= list.length) {
        return;
      }
      const item = list[index];
      if (hooks && hooks.onTable) {
        hooks.onTable(item.table, index + 1, list.length);
      }
      try {
        await conn.query(item.alter);
        built += 1;
      } catch (err) {
        // 单个表的索引补建失败不阻断其余表：数据已导入，缺索引的表需要在结果中明确告知
        failed.push({ table: item.table, msg: err.message });
      }
    }
  }

  await Promise.all(conns.map((conn) => worker(conn)));
  return { total: list.length, built, failed };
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

  // 单事务提交上限：调用方传入的 commitBytes 是档位上限，但事务大小不能超过
  // redo 容量的 1/4——redo 写满一圈时 InnoDB 会阻塞所有写入等 checkpoint，
  // 事务越大越容易触发。主进程按服务端 redo 容量算好上限后通过 hooks 传入
  const effectiveCommitBytes = Math.max(
    1024 * 1024,
    Math.min(commitBytes, Math.floor(Number(hooks.commitCapBytes) || commitBytes))
  );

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

    if (pending >= effectiveCommitBytes) {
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

module.exports = {
  runDDL,
  runWorkerSlice,
  rebuildIndexes,
  splitCreateTable,
  readRange,
  forEachLine
};