import test from 'node:test';
import assert from 'node:assert/strict';
import * as codec from '../codec.mjs';

const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64'));

test('raw bytes and equivalent UTF-8 text use identical rotor encoding', () => {
  const text = '\uFEFF中文\0🌱\n hello';
  const bytes = new TextEncoder().encode(text);
  assert.equal(codec.encodeBytes(bytes, 42), codec.encode(text, 42));
  assert.deepEqual(codec.decodeBytes(codec.encode(text, 42)), { bytes, iv: 42 });
  assert.deepEqual(codec.decode(''), { text: '', iv: null });
});

test('binary input round-trips every byte value and keeps the original PNG signature', () => {
  for (const bytes of [png, Uint8Array.from({length: 256}, (_, i) => i), new Uint8Array()]) {
    const s = codec.encodeBytes(bytes, 42);
    const spaced = s.replace(/([。？！])/gu, '$1\n');
    assert.deepEqual(codec.decodeBytes(spaced), {bytes, iv: bytes.length ? 42 : null});
  }
});

test('binary files can exceed the text limit, with a separate bounded byte budget', () => {
  const bytes = Uint8Array.from({length: codec.MAX_BINARY_BYTES}, (_, i) => i & 255);
  assert.ok(bytes.length > codec.MAX_BYTES);
  assert.deepEqual(codec.decodeBytes(codec.encodeBytes(bytes, 0x1357)).bytes, bytes);
  assert.throws(() => codec.encodeBytes(new Uint8Array(bytes.length + 1)), /超出|超过/);
  assert.throws(() => codec.decode(codec.encodeBytes(new Uint8Array(codec.MAX_BYTES + 1), 0)), /超出|超过/);
});
