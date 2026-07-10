const fs = require("fs");
const zlib = require("zlib");
const path = require("path");

// Minimal PNG encoder (RGBA) with no external dependencies.
function crc32(buf) {
  let c;
  const table = crc32.table || (crc32.table = (() => {
    const t = [];
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })());
  c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // raw scanlines (filter byte 0 per row)
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

function makeIcon(size, pad) {
  const s = size;
  const rgba = Buffer.alloc(s * s * 4);
  const primary = [37, 99, 235];
  const white = [255, 255, 255];

  const set = (x, y, c) => {
    if (x < 0 || y < 0 || x >= s || y >= s) return;
    const i = (y * s + x) * 4;
    rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = 255;
  };

  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) set(x, y, primary);

  const sc = s / 192;
  const round = Math.round(14 * sc);

  // Bag body (rounded rect) in 192-space, scaled.
  const bx0 = 46, bx1 = 146, by0 = 74, by1 = 160;
  const X0 = Math.round(bx0 * sc), X1 = Math.round(bx1 * sc);
  const Y0 = Math.round(by0 * sc), Y1 = Math.round(by1 * sc);

  for (let y = Y0; y < Y1; y++) {
    for (let x = X0; x < X1; x++) {
      const corner =
        (x - X0 < round && y - Y0 < round) ||
        (X1 - 1 - x < round && y - Y0 < round) ||
        (x - X0 < round && Y1 - 1 - y < round) ||
        (X1 - 1 - x < round && Y1 - 1 - y < round);
      if (!corner) set(x, y, white);
    }
  }

  // Handle: top half of an ellipse, stroked (thin rounded rect gap for bag mouth).
  const cx = 96 * sc, cy = 76 * sc, rx = 32 * sc, ry = 22 * sc;
  const thickness = 11 * sc;
  for (let y = 0; y < Y0; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (x - cx) / (rx - thickness);
      const dy = (y - cy) / (ry - thickness);
      const dxo = (x - cx) / rx;
      const dyo = (y - cy) / ry;
      const dInner = dx * dx + dy * dy;
      const dOuter = dxo * dxo + dyo * dyo;
      if (dOuter <= 1 && dInner >= 1 && y <= cy) set(x, y, white);
    }
  }

  return encodePNG(s, s, rgba);
}

const outDir = path.join(__dirname, "icons");
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, "icon-192.png"), makeIcon(192, 0));
fs.writeFileSync(path.join(outDir, "icon-512.png"), makeIcon(512, 0));
fs.writeFileSync(path.join(outDir, "icon-maskable-512.png"), makeIcon(512, 64));
fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), makeIcon(180, 0));
console.log("Icons generated.");
