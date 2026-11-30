import test from 'node:test';
import assert from 'node:assert/strict';
import {encode,decode} from '../codec.mjs';

test('one text naturally mixes quoted questions, replies and narration', () => {
  const text='Hello world. '.repeat(12), s=encode(text,0x1357);
  assert.match(s,/？/); assert.match(s,/：“/); assert.match(s,/！/);
  assert.equal(decode(s).text,text);
});
