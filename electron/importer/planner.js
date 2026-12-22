/**
 * 分片计划：把表按数据字节数均衡分配到指定数量的 worker。
 *
 * <p>业务目的：让各 worker 负责的数据量尽量接近，避免一个大表独占一个 worker、
 * 其余 worker 早早空闲。采用 LPT（最长处理时间优先）近似：按 bytes 降序，
 * 每张表放进当前累计字节最小的 worker。表作为整体分配，不拆散单表区间。</p>
 *
 * <p>输入：tables 为 [{ name, ranges, bytes }]；workerCount 为目标并发数。
 * 输出：长度为 workerCount 的数组，每项是 { tables, bytes }。</p>
 *
 * @param {Array<{name:string, ranges:Array, bytes:number}>} tables
 * @param {number} workerCount
 * @returns {Array<{tables:Array, bytes:number}>}
 */
function buildPlan(tables, workerCount) {
  const count = Math.max(1, Math.min(16, Math.floor(Number(workerCount)) || 1));
  const sorted = tables.slice().sort((a, b) => b.bytes - a.bytes);
  const workers = [];

  for (let i = 0; i < count; i++) {
    workers.push({ tables: [], bytes: 0 });
  }

  for (const table of sorted) {
    let target = 0;
    for (let j = 1; j < count; j++) {
      if (workers[j].bytes < workers[target].bytes) {
        target = j;
      }
    }
    workers[target].tables.push(table);
    workers[target].bytes += table.bytes;
  }

  return workers;
}

module.exports = { buildPlan };