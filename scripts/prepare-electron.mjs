import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const rootDir = process.cwd();
const buildDir = path.join(rootDir, 'build');
const distElectronDir = path.join(rootDir, 'dist-electron');

// --- CRC32 & Minimal Pure-Node PNG Encoder ---
const crcTable = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter type 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderAippIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size;
  const pad = s * 0.04;
  const radius = s * 0.2;

  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || x >= s || y < 0 || y >= s) return;
    const idx = (y * s + x) * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  };

  const inRoundedRect = (px, py) => {
    const left = pad;
    const right = s - pad;
    const top = pad;
    const bottom = s - pad;
    if (px < left || px > right || py < top || py > bottom) return false;
    const cx = px < left + radius ? left + radius : px > right - radius ? right - radius : px;
    const cy = py < top + radius ? top + radius : py > bottom - radius ? bottom - radius : py;
    const dx = px - cx;
    const dy = py - cy;
    return dx * dx + dy * dy <= radius * radius;
  };

  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      if (!inRoundedRect(x + 0.5, y + 0.5)) continue;

      const u = x / s;
      const v = y / s;

      // Subtle emerald gradient (#15803D -> #14532D)
      const t = v * 0.8 + u * 0.2;
      let r = Math.round(21 - t * 4);
      let g = Math.round(134 - t * 42);
      let b = Math.round(62 - t * 18);

      // Court border box (white hairline)
      const inBox = u >= 0.19 && u <= 0.81 && v >= 0.19 && v <= 0.81;
      const onOuterCourtLine =
        inBox &&
        (Math.abs(u - 0.19) < 0.032 ||
          Math.abs(u - 0.81) < 0.032 ||
          Math.abs(v - 0.19) < 0.032 ||
          Math.abs(v - 0.81) < 0.032);
      const onNetLine = inBox && Math.abs(v - 0.5) < 0.026;
      const onCenterLine = inBox && v > 0.52 && Math.abs(u - 0.5) < 0.024;

      if (onOuterCourtLine || onNetLine || onCenterLine) {
        r = 255;
        g = 255;
        b = 255;
      }

      // Gold shuttlecock cork & feathers emblem centered in upper court
      const dxC = u - 0.5;
      const dyC = v - 0.42;
      if (dxC * dxC + dyC * dyC < 0.072 * 0.072) {
        r = 245;
        g = 197;
        b = 66;
      }
      // White feather cone above cork
      if (v >= 0.23 && v <= 0.39) {
        const halfW = 0.045 + (0.39 - v) * 0.48;
        if (Math.abs(u - 0.5) <= halfW) {
          r = 248;
          g = 250;
          b = 252;
        }
      }

      setPx(x, y, r, g, b, 255);
    }
  }

  return buf;
}

function buildMultiSizeIco(sizes) {
  const images = sizes.map((sz) => ({
    size: sz,
    png: encodePng(sz, sz, renderAippIconRgba(sz)),
  }));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Icon type
  header.writeUInt16LE(images.length, 4);

  let offset = 6 + images.length * 16;
  const dirEntries = [];
  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry[0] = img.size >= 256 ? 0 : img.size;
    entry[1] = img.size >= 256 ? 0 : img.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(img.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += img.png.length;
  }

  return {
    ico: Buffer.concat([header, ...dirEntries, ...images.map((i) => i.png)]),
    png256: images.find((i) => i.size === 256).png,
  };
}

// 1. Ensure build/icon.png & build/icon.ico exist (preserve custom icons if already present)
fs.mkdirSync(buildDir, { recursive: true });
const iconPngPath = path.join(buildDir, 'icon.png');
const iconIcoPath = path.join(buildDir, 'icon.ico');
if (!fs.existsSync(iconPngPath) || !fs.existsSync(iconIcoPath)) {
  const { ico, png256 } = buildMultiSizeIco([16, 32, 48, 256]);
  if (!fs.existsSync(iconPngPath)) fs.writeFileSync(iconPngPath, png256);
  if (!fs.existsSync(iconIcoPath)) fs.writeFileSync(iconIcoPath, ico);
}

// 2. Ensure dist-electron/package.json marks CommonJS when compiled
if (fs.existsSync(distElectronDir)) {
  fs.writeFileSync(
    path.join(distElectronDir, 'package.json'),
    JSON.stringify({ type: 'commonjs' }, null, 2) + '\n'
  );
}

// 3. Clear stale @electron/rebuild .forge-meta so electron-builder never skips
//    rebuilding better-sqlite3 after running Node CLI tests (npm test).
const forgeMetaPath = path.join(rootDir, 'node_modules', 'better-sqlite3', 'build', 'Release', '.forge-meta');
if (fs.existsSync(forgeMetaPath)) {
  fs.rmSync(forgeMetaPath, { force: true });
}

console.log('Prepared Electron build icons (build/icon.ico, build/icon.png) and CommonJS boundary.');
