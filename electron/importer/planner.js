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
// 单个分片的目标下限：低于此值不再细分，避免小表被切碎后增加开关文件与提交次数
const MIN_SHARD_BYTES = 64 * 1024 * 1024;

/**
 * 把大表的连续 INSERT 区间切成多个分片，供多个 worker 并发导入同一张表。
 *
 * <p>业务目的：整表分配给单个 worker 时，总时长的下界由最大的表决定，其余 worker
 * 无法分担；切成若干连续区间后，同一张表的数据可以由多个连接同时写入。</p>
 *
 * <p>数据来源：扫描阶段按表登记的 ranges（每条 INSERT 的字节区间，相邻项已合并）；
 * 处理方式：按 ranges 原顺序累计字节，达到 targetBytes 切出一片，切点始终落在
 * 语句边界上；结果去向：输出与表结构同构的 { name, ranges, bytes }，直接交给
 * {@link buildPlan} 分配。</p>
 *
 * <p>边界：表字节不足两片份额或区间少于 2 条时保持整表一个分片；单条区间本身大于
 * targetBytes 时单独成片。是否允许同一张表并发写入由调用方按服务端能力决定，
 * 本函数不判断该条件，也不修改传入对象。</p>
 *
 * @param {Array<{name:string, ranges:Array, bytes:number}>} tables
 * @param {{targetBytes?:number}} [opts]
 * @returns {Array<{name:string, ranges:Array, bytes:number}>}
 */
function splitShards(tables, opts) {
  const options = opts || {};
  const requested = Math.floor(Number(options.targetBytes)) || 0;
  const targetBytes = Math.max(MIN_SHARD_BYTES, requested);
  const shards = [];

  for (const table of tables) {
    if (!Array.isArray(table.ranges) || table.ranges.length < 2 || table.bytes < targetBytes * 2) {
      shards.push({ name: table.name, ranges: table.ranges, bytes: table.bytes });
      continue;
    }

    let shard = { name: table.name, ranges: [], bytes: 0 };
    for (const range of table.ranges) {
      shard.ranges.push(range);
      shard.bytes += range.end - range.start;
      if (shard.bytes >= targetBytes) {
        shards.push(shard);
        shard = { name: table.name, ranges: [], bytes: 0 };
      }
    }
    if (shard.ranges.length) {
      shards.push(shard);
    }
  }

  return shards;
}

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

module.exports = { buildPlan, splitShards, MIN_SHARD_BYTES };