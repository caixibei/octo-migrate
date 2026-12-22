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

module.exports = { verifyTables };