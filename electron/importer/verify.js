const { quoteId } = require('./mysql');

/**
 * 导入后逐表核对行数。
 *
 * <p>数据来源：扫描 dump 时按 INSERT 语句 `),(` 组数累计出的每表预期行数；
 * 处理：对目标库每张表执行 COUNT(*)；结果去向：返回逐表差异清单，
 * 界面据此判断导入是否缺数据。</p>
 *
 * <p>只读查询，不写入任何数据；大表 COUNT 需要全表扫描，耗时随数据量增长。</p>
 *
 * @param {import('mysql2/promise').Connection} conn
 * @param {string} database
 * @param {Array<{name:string,expectedRows?:number}>} tableList
 * @param {(tableName:string,index:number,total:number)=>void} [onProgress]
 */
async function verifyTables(conn, database, tableList, onProgress) {
  const mismatches = [];
  let checked = 0;
  let expectedTotal = 0;
  let actualTotal = 0;

  for (let i = 0; i < tableList.length; i++) {
    const table = tableList[i];
    const expected = table.expectedRows || 0;

    try {
      const [rows] = await conn.query(
        'SELECT COUNT(*) AS c FROM ' + quoteId(database) + '.' + quoteId(table.name)
      );
      const actual = Number(rows[0].c);
      checked += 1;
      expectedTotal += expected;
      actualTotal += actual;

      if (actual !== expected) {
        mismatches.push({ table: table.name, expected, actual });
      }
    } catch (err) {
      mismatches.push({ table: table.name, expected, actual: null, error: err.message });
    }

    if (onProgress) {
      onProgress(table.name, i + 1, tableList.length);
    }
  }

  return {
    checked,
    total: tableList.length,
    expectedTotal,
    actualTotal,
    mismatches
  };
}

/**
 * 用多条只读连接并行核对行数。
 *
 * <p>业务目的：逐表 COUNT(*) 在 InnoDB 上要走索引扫描，串行执行时全部耗时
 * 都落在总时长里；并行只读连接可以让多张大表同时统计，缩短校验阶段。</p>
 *
 * <p>数据来源与口径与 {@link verifyTables} 完全一致：每表一条
 * {@code SELECT COUNT(*)}，与扫描阶段按 INSERT 元组累计的预期行数比对。</p>
 *
 * <p>分配方式：多个 worker 共享一个游标，谁空闲谁取下一张表；结果按表在
 * 清单中的原始下标回填，差异清单顺序与串行版本一致。</p>
 *
 * <p>并发度由调用方决定：并发越高对目标库缓冲池与 IO 的压力越大，
 * 调用方应按实例容量限制连接数量。本函数只读，不写入任何数据。</p>
 *
 * @param {Array<import('mysql2/promise').Connection>} connections 已建立的只读连接，至少一条
 * @param {string} database
 * @param {Array<{name:string,expectedRows?:number}>} tableList
 * @param {(tableName:string,completed:number,total:number)=>void} [onProgress]
 * @returns {Promise<{checked:number,total:number,expectedTotal:number,actualTotal:number,mismatches:Array}>}
 */
async function verifyTablesParallel(connections, database, tableList, onProgress) {
  const pool = (connections || []).filter(Boolean);
  if (!pool.length) {
    throw new Error('verify.needConnection');
  }

  const results = new Array(tableList.length);
  let cursor = 0;
  let completed = 0;

  async function worker(conn) {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= tableList.length) {
        return;
      }

      const table = tableList[index];
      const expected = table.expectedRows || 0;
      try {
        const [rows] = await conn.query(
          'SELECT COUNT(*) AS c FROM ' + quoteId(database) + '.' + quoteId(table.name)
        );
        results[index] = { table: table.name, expected, actual: Number(rows[0].c) };
      } catch (err) {
        results[index] = { table: table.name, expected, actual: null, error: err.message };
      }

      completed += 1;
      if (onProgress) {
        onProgress(table.name, completed, tableList.length);
      }
    }
  }

  await Promise.all(pool.map((conn) => worker(conn)));

  const mismatches = [];
  let checked = 0;
  let expectedTotal = 0;
  let actualTotal = 0;

  // 按原始下标汇总，保持与串行版本相同的差异清单顺序；查询失败的表只进差异清单，
  // 不计入 checked 与合计，避免把失败当成 0 行
  for (const item of results) {
    if (!item) {
      continue;
    }
    if (item.actual === null) {
      mismatches.push({ table: item.table, expected: item.expected, actual: null, error: item.error });
      continue;
    }
    checked += 1;
    expectedTotal += item.expected;
    actualTotal += item.actual;
    if (item.actual !== item.expected) {
      mismatches.push({ table: item.table, expected: item.expected, actual: item.actual });
    }
  }

  return {
    checked,
    total: tableList.length,
    expectedTotal,
    actualTotal,
    mismatches
  };
}

module.exports = { verifyTables, verifyTablesParallel };