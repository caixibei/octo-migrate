/**
 * 应用图标资产生成脚本。
 *
 * <p>数据来源：仓库根指定的 SVG 源文件（默认 C:/Users/caixi/Downloads/ic_mysql.svg，
 * 可用 --src 传入其他路径）；处理：用项目自带的 sharp 按 electron-builder 与
 * Windows 托盘所需的固定尺寸集渲染 PNG，并合成多尺寸 icon.ico；
 * 结果去向：build/icon.png（打包与窗口图标源）、build/icon.ico（托盘多尺寸）、
 * docs/icon.png（GitHub Pages favicon），均为原地覆盖。</p>
 *
 * <p>图标.ico 用 16/24/32/48/64/128/256 七档：托盘在 100%/125%/150% DPI 下
 * 分别取 16/20/24 逻辑档，多档位避免小尺寸模糊；PNG 512 供 electron-builder
 * 自动派生安装包各资源。渲染后打印各档字节数供核对。</p>
 *
 * <p>用法：node scripts/gen-icons.js [--src <svg 路径>]</p>
 */
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

const args = process.argv.slice(2);
const srcIndex = args.indexOf('--src');
const SRC = srcIndex >= 0 && args[srcIndex + 1]
  ? path.resolve(args[srcIndex + 1])
  : 'C:/Users/caixi/Downloads/ic_mysql.svg';

const PNG_SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  if (!fs.existsSync(SRC)) {
    console.error('SVG 源文件不存在：' + SRC);
    process.exit(1);
  }
  const svg = fs.readFileSync(SRC);

  // PNG 各档：density 按目标尺寸放大采样，避免小尺寸直接缩小造成锯齿
  const pngs = {};
  for (const size of PNG_SIZES) {
    pngs[size] = await sharp(svg, { density: (72 * size) / 8 })
      .resize(size, size, { fit: 'fill' })
      .png()
      .toBuffer();
    console.log(size + 'px → ' + pngs[size].length + ' bytes');
  }

  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.png'), pngs[512]);
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'icon.png'), pngs[512]);

  // ICO 合成：sharp 原生不支持 ico 输出，手工打包 PNG 条目（PNG-in-ICO，
  // Vista 起支持，托盘与资源管理器均可读）
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(ICO_SIZES.length, 4);

  const entries = [];
  const images = [];
  let offset = 6 + ICO_SIZES.length * 16;
  for (const size of ICO_SIZES) {
    const img = pngs[size];
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
    entry.writeUInt8(0, 2); // palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(img.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += img.length;
    entries.push(entry);
    images.push(img);
  }

  const ico = Buffer.concat([header, ...entries, ...images]);
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon.ico'), ico);
  console.log('icon.ico → ' + ico.length + ' bytes (' + ICO_SIZES.join('/') + ')');
}

main().catch((err) => { console.error(err); process.exit(1); });
