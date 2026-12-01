import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { encodeBytes, MAX_BINARY_BYTES } from '../codec.mjs';
import * as codec from '../compact-codec.mjs';

const utf8 = s => new TextEncoder().encode(s);
const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64'));
const data = n => {
  let state = 43947;
  return Uint8Array.from({length: n}, () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return state & 255;
  });
};

test('legacy prose, whitespace tolerance, and published sample remain readable', async () => {
  const old = '〔一月一日清早，有风〕\n小陈又瞥了眼薄荷，角落里的茉莉抽了新芽。';
  assert.deepEqual(await codec.decodeCompact(old), {text:'春', iv:0});
  assert.deepEqual(await codec.decodeCompact(encodeBytes(utf8('中文🌱'), 1337)), {text:'中文🌱', iv:1337});
  assert.deepEqual(await codec.decodeCompact(' \r\n'), {text:'', iv:null});
});

test('dense prose carries mixed radices and round-trips binary tails', async () => {
  const ivs = [...Array.from({length: 48}, (_, i) => i * 1297), 65535];
  for (const iv of ivs) {
    for (const bytes of [data(iv % 127 + 1), data(iv % 7 + 1), png]) {
      const s = codec.encodeDenseBytes(bytes, iv);
      assert.match(s, /^〔[^；〕]+〕\n「/u);
      assert.deepEqual(await codec.decodeCompactBytes(s.replace(/。/gu, '。 \n')), {bytes, iv});
    }
  }
  const allBytes = Uint8Array.from({length:256}, (_, i) => i);
  const s = codec.encodeDenseBytes(allBytes, 100);
  assert.deepEqual((await codec.decodeCompactBytes(s)).bytes, allBytes);
  await assert.rejects(codec.decodeCompactBytes(s.slice(0,-1)));
  await assert.rejects(codec.decodeCompactBytes(s.slice(0, s.lastIndexOf('\n'))));
  await assert.rejects(codec.decodeCompactBytes(s + '多。'));
});

test('no compression at or below 15 Unicode characters, including multibyte characters', async () => {
  for (const char of ['短', 'x', '𠮷', '🌱']) {
    for (const n of [1, 14, 15, 16, 32]) {
      const text = char.repeat(n);
      const prose = await codec.encodeCompact(text, 42);
      if (n <= 15) assert.equal(prose, await codec.encodeCompactBytes(utf8(text), 42, false));
      if (n === 32) assert.equal(prose, codec.encodeDenseBytes(deflateSync(text), 42, true));
      assert.deepEqual(await codec.decodeCompact(prose), {text, iv:42});
    }
  }
  const text = '短'.repeat(16);
  assert.equal(await codec.encodeCompact(text, 42), codec.encodeDenseBytes(deflateSync(text), 42, true));
});

test('auto-selection counts finished text and never exceeds either raw candidate', async () => {
  for (const bytes of [png, data(4000), new Uint8Array(1024).fill(5), utf8('窗边放着一本旧画册。'.repeat(30))]) {
    const iv = 42, result = await codec.encodeCompactBytes(bytes, iv);
    const legacy = encodeBytes(bytes, iv), dense = codec.encodeDenseBytes(bytes, iv);
    assert.ok(result.length <= Math.min(legacy.length, dense.length));
    assert.deepEqual(await codec.decodeCompactBytes(result), {bytes,iv});
  }
  const incompressible = data(4000);
  const s = await codec.encodeCompactBytes(incompressible, 42);
  assert.equal(s, codec.encodeDenseBytes(incompressible, 42));
  assert.ok(s.length < .98 * encodeBytes(incompressible, 42).length);
  const compressible = new Uint8Array(1024).fill(5);
  const compressed = await codec.encodeCompactBytes(compressible, 42);
  assert.equal(compressed, codec.encodeDenseBytes(deflateSync(compressible), 42, true));
  assert.ok(compressed.length < .1 * encodeBytes(compressible, 42).length);
});

test('a shorter visible compressed version may carry more bytes', async () => {
  const text = 'abcdefghabcdefgh写汉字', iv = 53;
  const bytes = utf8(text), packed = Uint8Array.from(deflateSync(bytes));
  assert.ok(packed.length > bytes.length);
  const expected = codec.encodeDenseBytes(packed, iv, true);
  assert.ok(expected.replace(/\n/gu, '').length < (await codec.encodeCompactBytes(bytes, iv, false)).replace(/\n/gu, '').length);
  assert.equal(await codec.encodeCompact(text, iv), expected);
});

test('dense passages retain questions, dialogue, parallel phrasing and imagery', async () => {
  const text = '从街口一路走来，沿途的事我都记得。'.repeat(80);
  const s = codec.encodeDenseBytes(utf8(text), 2025);
  for (const pattern of [/谁先注意到[^？]+的？/u, /这还用我说吗？/u, /：“[^”]+”/u, /有人[^，。]+，有人[^，。]+，还有人[^，。]+。/u, /像[^。！？]{2,23}。/u]) assert.match(s, pattern);
  assert.equal((await codec.decodeCompact(s)).text, text);
});

test('compressed binary uses the same codec and image bytes survive losslessly', async () => {
  const svg = utf8(`<svg xmlns="http://www.w3.org/2000/svg">${'<rect width="16" height="16"/>'.repeat(50)}</svg>`);
  const s = await codec.encodeCompactBytes(svg, 123);
  assert.equal(s, codec.encodeDenseBytes(deflateSync(svg), 123, true));
  assert.deepEqual(await codec.decodeCompactBytes(s), {bytes: svg, iv:123});
});

test('decoded data is bounded, including compressed inputs and oversized text', async () => {
  const bytes = new Uint8Array(MAX_BINARY_BYTES);
  bytes[0] = 0x80;
  const uncompressed = codec.encodeDenseBytes(bytes, 10703);
  assert.deepEqual(await codec.decodeCompactBytes(uncompressed), {bytes, iv:10703});
  const s = await codec.encodeCompactBytes(bytes, 42);
  assert.deepEqual(await codec.decodeCompactBytes(s), {bytes, iv:42});
  await assert.rejects(codec.decodeCompact(s), /16 KiB/u);
  await assert.rejects(codec.encodeCompactBytes(new Uint8Array(MAX_BINARY_BYTES + 1), 0), /128 KiB/u);
  const bomb = codec.encodeDenseBytes(deflateSync(new Uint8Array(MAX_BINARY_BYTES+1)), 1, true);
  await assert.rejects(codec.decodeCompactBytes(bomb), /128 KiB/u);
  const invalid = codec.encodeDenseBytes(Uint8Array.of(111,222,33), 1, true);
  await assert.rejects(codec.decodeCompactBytes(invalid), /压缩内容/u);
});
