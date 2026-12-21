import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconDir = resolve(__dirname, '../public/icon');
mkdirSync(iconDir, { recursive: true });

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', deflateSync(raw, { level: 9 })),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function roundedRectSDF(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - hw + r;
  const dy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function inSegmentDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / len2)) : 0;
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function lerp(a, b, t) {
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
}

/**
 * Avengers: Doomsday palette — Deep Latverian Emerald + Imperial Gold.
 */
function sampleIcon(u, v) {
  const sdf = roundedRectSDF(u, v, 0.5, 0.5, 0.455, 0.455, 0.21);
  if (sdf > 0) return [0, 0, 0, 0];

  const diag = (u + v) * 0.5;
  // Metallic Imperial Gold border
  if (sdf > -0.048) {
    return [lerp(246, 174, diag), lerp(220, 134, diag), lerp(122, 32, diag), 255];
  }

  // Deep Doomsday Obsidian-Emerald radial glow
  const distCenter = Math.hypot(u - 0.48, v - 0.45);
  const glow = Math.max(0, 1 - distCenter * 1.45);
  const r = lerp(7, 16, glow);
  const g = lerp(18, 54, glow);
  const b = lerp(13, 38, glow);

  // Forged Gold "M" glyph
  const strokeM = 0.056;
  const dM = Math.min(
    inSegmentDist(u, v, 0.24, 0.70, 0.24, 0.30),
    inSegmentDist(u, v, 0.24, 0.30, 0.43, 0.54),
    inSegmentDist(u, v, 0.43, 0.54, 0.62, 0.30),
    inSegmentDist(u, v, 0.62, 0.30, 0.62, 0.70)
  );
  if (dM <= strokeM) {
    return [lerp(248, 206, v), lerp(224, 162, v), lerp(132, 46, v), 255];
  }

  // Glowing Doomsday Emerald Extraction Arrow
  const strokeA = 0.048;
  const dArrow = Math.min(
    inSegmentDist(u, v, 0.78, 0.31, 0.78, 0.67),
    inSegmentDist(u, v, 0.69, 0.57, 0.78, 0.69),
    inSegmentDist(u, v, 0.87, 0.57, 0.78, 0.69)
  );
  if (dArrow <= strokeA) {
    return [lerp(52, 16, v), lerp(211, 163, v), lerp(153, 108, v), 255];
  }

  return [r, g, b, 255];
}

function renderPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const [sr, sg, sb, sa] = sampleIcon(u, v);
          r += sr * sa;
          g += sg * sa;
          b += sb * sa;
          a += sa;
        }
      }
      const idx = (y * size + x) * 4;
      const outA = Math.round(a / (ss * ss));
      rgba[idx] = a > 0 ? Math.round(r / a) : 0;
      rgba[idx + 1] = a > 0 ? Math.round(g / a) : 0;
      rgba[idx + 2] = a > 0 ? Math.round(b / a) : 0;
      rgba[idx + 3] = outA;
    }
  }
  return encodePng(size, size, rgba);
}

for (const size of [16, 32, 48, 128]) {
  const png = renderPng(size);
  writeFileSync(resolve(iconDir, `${size}.png`), png);
  console.log(`[ContextMD] Generated Doomsday icon public/icon/${size}.png (${png.length} bytes)`);
}
