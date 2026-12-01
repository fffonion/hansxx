import test from 'node:test';
import assert from 'node:assert/strict';
import * as codec from '../compact-codec.mjs';

const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64'));

test('raw bytes and equivalent UTF-8 text use identical rotor encoding', async () => {
  const text = '\uFEFF中文\0🌱\n hello';
  const bytes = new TextEncoder().encode(text);
  const prose = await codec.encodeCompact(text, 42);
  assert.equal(codec.encodeDenseBytes(bytes, 42), prose);
  assert.deepEqual(await codec.decodeCompactBytes(prose), { bytes, iv: 42 });
  assert.deepEqual(await codec.decodeCompact(''), { text: '', iv: null });
});

test('binary input round-trips every byte value and keeps the original PNG signature', async () => {
  for (const bytes of [png, Uint8Array.from({length: 256}, (_, i) => i), new Uint8Array()]) {
    const s = await codec.encodeCompactBytes(bytes, 42);
    const spaced = s.replace(/([。？！])/gu, '$1\n');
    assert.deepEqual(await codec.decodeCompactBytes(spaced), {bytes, iv: bytes.length ? 42 : null});
  }
});

test('binary files can exceed the text limit, with a separate bounded byte budget', async () => {
  const bytes = Uint8Array.from({length: codec.MAX_BINARY_BYTES}, (_, i) => i & 255);
  assert.ok(bytes.length > codec.MAX_BYTES);
  assert.deepEqual((await codec.decodeCompactBytes(await codec.encodeCompactBytes(bytes, 0x1357))).bytes, bytes);
  await assert.rejects(codec.encodeCompactBytes(new Uint8Array(bytes.length + 1)), /超出|超过/);
  await assert.rejects(codec.decodeCompact(codec.encodeDenseBytes(new Uint8Array(codec.MAX_BYTES + 1), 0)), /超出|超过/);
});
