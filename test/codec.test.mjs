import test from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode, MAX_BYTES } from '../codec.mjs';

test('one format; reject each discontinued header and malformed current input',()=>{
  for (const s of ['旧书店刚开门，柜台上摊着一本旧地图。临出门时，我看见店主朝我挥了挥手。','一月一日清早，有风。生日那天下午邮局里只有我一个客人。','【一月一日清早，有风】弟弟翻开了信稿，没想到纸条压皱了。','〔一月一日清早，有风〕','〔开头〕你好。',encode('AB',123).slice(0,-1),encode('a',1)+'改。']) assert.throws(()=>decode(s));
});
test('Unicode and all tails round trip through prose alone, ignoring layout whitespace',()=>{
  for (const iv of [0,1,42,0x2468,0x8888,65535]) {
    for (const text of ['\uFEFF先头','你好，世界🌱','\n\u0000 \t',...Array.from({length:95},(_,i)=>'x'.repeat(i+1))]) {
      const s=encode(text,iv);
      assert.deepEqual(decode(s.replace(/[。！，？]/gu,'$& \r\n')), {text,iv});
      assert.equal(encode(text,iv),s);
    }
  }
  assert.equal(decode('').text,''); assert.equal(encode('',42),'');
});
test('changing the IV varies the body for short inputs',()=>{
  const samples=Array.from({length:64},(_,iv)=>encode('a',iv).split('〕')[1]);
  assert.ok(new Set(samples).size>48);
});
test('16 KiB and multi-byte boundaries',()=>{
  const text='界'.repeat(Math.floor(MAX_BYTES/3))+'x';
  assert.equal(decode(encode(text,42)).text,text);
  assert.throws(()=>encode(text+'a',0),/16 KiB/);
  assert.throws(()=>encode('界'.repeat(5462),0),/16 KiB/);
});
