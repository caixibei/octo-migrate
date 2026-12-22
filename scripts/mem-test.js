const fs = require('fs');
const path = require('path');
const { forEachLine } = require(path.join(__dirname, '..', 'electron', 'importer', 'runner'));

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/mem-test.js <file>');
  process.exit(1);
}

let maxHeap = 0;
const timer = setInterval(() => {
  const heap = process.memoryUsage().heapUsed;
  if (heap > maxHeap) {
    maxHeap = heap;
  }
}, 200);

(async () => {
  const stream = fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 });
  const started = Date.now();
  let lines = 0;
  let bytes = 0;

  await forEachLine(stream, (line) => {
    lines += 1;
    bytes += Buffer.byteLength(line, 'utf8') + 1;
  });

  clearInterval(timer);
  console.log(JSON.stringify({
    lines,
    bytes,
    seconds: ((Date.now() - started) / 1000).toFixed(2),
    maxHeapMB: (maxHeap / 1024 / 1024).toFixed(1)
  }));
})().catch((err) => {
  clearInterval(timer);
  console.error(err);
  process.exit(1);
});