import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeCompact as encode, decodeCompact as decode } from '../compact-codec.mjs';

test('compact default cuts visible length to at most a third for fixed baseline messages', async () => {
  for (const [text, oldChars] of [['你好',342],['明天下午三点见。',1331],['Hello, world!',710]]) {
    for (const iv of [0,1,0x1234,65535]) {
      const s = await encode(text,iv);
      assert.ok([...s].length <= oldChars / 3, `${text}: ${[...s].length} characters`);
      assert.deepEqual(await decode(s),{text,iv});
    }
  }
});
