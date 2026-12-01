import { encodeBytes, decodeBytes, decodeText, MAX_BYTES, MAX_BINARY_BYTES } from './codec.mjs';
import { Grammar } from './grammar.mjs?v=compact-1';
import { freshIV, heading, parseHeading } from './rotor.mjs';

const writer = new TextEncoder();
const maxProse = 8_000_000;
const limitError = () => new Error('文件超过 128 KiB。');

function checkBytes(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('请输入字节数据。');
  if (bytes.length > MAX_BINARY_BYTES) throw limitError();
}

function width(layout) {
  let radix = 1;
  for (const slot of layout) if (Array.isArray(slot)) radix *= slot.length;
  return Math.floor(Math.log2(radix));
}

// The original reciprocal rotor still shuffles 16-way slots. Larger slots
// use the same rotor step to choose a reversible offset in their own radix.
function permute(rotor, digit, radix, inverse = false) {
  if (radix === 16) return rotor.next(digit);
  const offset = rotor.next(0);
  return (digit + (inverse ? radix - offset : offset)) % radix;
}

// Quoted body: one compression bit, the payload, then a 1 and zero padding
// to fill the final grammar group. No byte count is stored.
export function encodeDenseBytes(bytes, iv = freshIV(), compressed = false) {
  checkBytes(bytes);
  if (!bytes.length) return '';
  const g = new Grammar(iv, true);
  const out = [`〔${heading(iv)}〕\n「`];
  const end = bytes.length * 8;
  let cursor = -1;
  while (cursor <= end) {
    const [layout] = g.next();
    if (g.start && cursor !== -1) out.push('\n');
    const bits = width(layout);
    let value = 0;
    for (let i = 0; i < bits; i++, cursor++) {
      const bit = cursor < 0 ? Number(compressed)
        : cursor < end ? (bytes[cursor >>> 3] >>> (7 - cursor % 8)) & 1 : Number(cursor === end);
      value = value * 2 + bit;
    }
    const digits = [];
    for (let i = layout.length - 1; i >= 0; i--) {
      const slot = layout[i];
      if (!Array.isArray(slot)) continue;
      digits.push(value % slot.length);
      value = Math.floor(value / slot.length);
    }
    for (const slot of layout) {
      out.push(typeof slot === 'string' ? slot : slot[permute(g.rotor, digits.pop(), slot.length)]);
    }
  }
  return out.join('') + '」';
}

function readGroup(layout, text, start) {
  let match = null;
  let ambiguous = false;
  const digits = [];
  function scan(i, pos) {
    if (ambiguous) return;
    if (i === layout.length) {
      if (match) ambiguous = true;
      else match = { end: pos, digits: digits.slice() };
      return;
    }
    const slot = layout[i];
    if (typeof slot === 'string') {
      if (text.startsWith(slot, pos)) scan(i + 1, pos + slot.length);
      return;
    }
    for (let j = 0; j < slot.length; j++) {
      if (!text.startsWith(slot[j], pos)) continue;
      digits.push(j);
      scan(i + 1, pos + slot[j].length);
      digits.pop();
    }
  }
  scan(0, start);
  return ambiguous ? null : match;
}

function decodeDense(text, start, iv, length) {
  const g = new Grammar(iv, true);
  const quoted = length === undefined;
  const bytes = new Uint8Array(length ?? Math.min(text.length, MAX_BINARY_BYTES + 4));
  const end = bytes.length * 8;
  let cursor = quoted ? -1 : 0, block = 0, finalStart = 0, lastSet = -1, compressed = false;
  while (quoted ? start < text.length : cursor < end) {
    const [layout] = g.next();
    const match = readGroup(layout, text, start);
    if (!match) throw new Error(`第 ${block + 1} 组文字无法解码，请检查字词和标点。`);
    const bits = width(layout);
    finalStart = cursor;
    if (quoted && cursor + bits > end) throw limitError();

    let value = 0, i = 0;
    for (const slot of layout) {
      if (Array.isArray(slot)) value = value * slot.length + permute(g.rotor, match.digits[i++], slot.length, true);
    }
    if (value >= 2 ** bits) throw new Error(`第 ${block + 1} 组文字超出编码范围。`);
    for (let j = bits - 1; j >= 0; j--, cursor++) {
      const bit = (value >>> j) & 1;
      if (cursor < 0) compressed = bit === 1;
      else if (bit) {
        if (cursor >= end) throw new Error('编码正文的结尾有误。');
        bytes[cursor >>> 3] |= 1 << (7 - cursor % 8);
        if (quoted) lastSet = cursor;
      }
    }
    start = match.end;
    block++;
  }
  if (start !== text.length) throw new Error('报码的正文与字节数不符。');
  if (!quoted) return {bytes};
  if (lastSet < finalStart || lastSet <= 0 || lastSet % 8) throw new Error('编码正文的结尾有误。');
  if (lastSet / 8 > MAX_BINARY_BYTES) throw limitError();
  return {bytes: bytes.slice(0, lastSet / 8), compressed};
}

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(bytes) {
  if (typeof DecompressionStream !== 'function') throw new Error('当前浏览器不支持解压此报码。');
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const out = new Uint8Array(MAX_BINARY_BYTES);
  let size = 0;
  try {
    for (;;) {
      let chunk;
      try { chunk = await reader.read(); }
      catch { throw new Error('压缩内容损坏，请检查完整报码。'); }
      if (chunk.done) return out.slice(0, size);
      if (size + chunk.value.length > out.length) {
        await reader.cancel().catch(() => {});
        throw limitError();
      }
      out.set(chunk.value, size);
      size += chunk.value.length;
    }
  } finally { reader.releaseLock(); }
}

function visibleLength(value) {
  let count = 0;
  // Only the inserted newline is formatting; all other generated characters
  // (including the version marker) are part of the measured output.
  for (const char of value) if (char !== '\n') count++;
  return count;
}

export async function encodeCompactBytes(bytes, iv = freshIV(), allowCompression = true) {
  checkBytes(bytes);
  if (!bytes.length) return '';
  let best = encodeBytes(bytes, iv);
  let shortest = visibleLength(best);
  const choose = candidate => {
    const size = visibleLength(candidate);
    if (size < shortest) { best = candidate; shortest = size; }
  };
  choose(encodeDenseBytes(bytes, iv));
  if (allowCompression && typeof CompressionStream === 'function' && typeof DecompressionStream === 'function') {
    const packed = await deflate(bytes);
    if (packed.length <= MAX_BINARY_BYTES) choose(encodeDenseBytes(packed, iv, true));
  }
  return best;
}

export async function encodeCompact(text, iv = freshIV()) {
  if (text.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段编码。');
  const bytes = writer.encode(text);
  if (bytes.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段编码。');
  let count = 0;
  for (const _ of text) if (++count > 15) break;
  return encodeCompactBytes(bytes, iv, count > 15);
}

export async function decodeCompactBytes(input) {
  if (input.length > maxProse) throw new Error('编码文本过长。');
  const text = input.replace(/\s/gu, '');
  const quoted = /^〔([^〕]+)〕「/u.exec(text);
  if (quoted) {
    const iv = parseHeading(quoted[1]);
    if (iv === null) throw new Error('请检查报码中的日期、时段和天气。');
    if (!text.endsWith('」')) throw new Error('编码正文的结尾不完整。');
    const {bytes, compressed} = decodeDense(text.slice(0, -1), quoted[0].length, iv);
    return {bytes: compressed ? await inflate(bytes) : bytes, iv};
  }
  const header = /^〔([^；〕]+)；([1-9][0-9]{0,5})字节；(密排|压缩)〕/u.exec(text);
  if (!header) return decodeBytes(text);
  const iv = parseHeading(header[1]);
  if (iv === null) throw new Error('请检查报码中的日期、时段和天气。');
  const length = Number(header[2]);
  if (length > MAX_BINARY_BYTES) throw limitError();
  if (header[0].length === text.length) throw new Error('请一并粘贴编码正文。');
  const {bytes} = decodeDense(text, header[0].length, iv, length);
  return {bytes: header[3] === '压缩' ? await inflate(bytes) : bytes, iv};
}

export async function decodeCompact(input) {
  const {bytes, iv} = await decodeCompactBytes(input);
  return {text: decodeText(bytes), iv};
}
