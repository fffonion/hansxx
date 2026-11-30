import test from 'node:test';
import assert from 'node:assert/strict';
import {encode,decode} from '../codec.mjs';

test('one text naturally mixes quoted questions, replies and narration', () => {
  const text='Hello world. '.repeat(12), s=encode(text,0x1357);
  assert.match(s,/？/); assert.match(s,/：“/); assert.match(s,/！/);
  assert.equal(decode(s).text,text);
});

test('a single encoded passage uses inquiry, rhetorical questions, parallelism and scene imagery', () => {
  const text = '从街口一路走来，沿途的事我都记得。'.repeat(80);
  const prose = encode(text, 2025);
  for (const [kind, pattern] of [
    ['inquiry', /谁先注意到[^？]+的？/u],
    ['rhetorical question', /这还用我说吗？/u],
    ['three parallel clauses', /有人[^，。]+，有人[^，。]+，还有人[^，。]+。/u],
    ['personification', /(?:偷听|打瞌睡|争着|打招呼|伸懒腰|闹脾气)/u],
    ['simile', /像[^。！？]{2,23}。/u],
  ]) assert.ok(pattern.test(prose), `missing ${kind}`);
  assert.equal(decode(prose).text, text);
});

test('short messages can use question forms without adding padding', () => {
  for (const text of ['A', 'AB']) {
    const samples=Array.from({length:32},(_,i)=>encode(text,3*i+2));
    assert.ok(samples.some(s=>s.includes('？')));
    for (const s of samples) assert.equal(decode(s).text,text);
  }
});
