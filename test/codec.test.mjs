import test from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode } from '../codec.mjs';
import { encode as encodeV2, catalog } from '../legacy.mjs';

const oldA = '旧书店刚开门，柜台上摊着一本旧地图。临出门时，我看见店主朝我挥了挥手。';
test('published format remains readable', () => assert.equal(decode(oldA).text, 'A'));
test('v2 format reference: IV 0000, ASCII A', () => {
  const s='一月一日清早，有风。\n\n生日那天下午邮局里只有我一个客人，我挑了张有渡船的明信片寄给自己。过了几天我打开自家信箱，自己的名字看起来忽然像个老熟人。';
  assert.equal(encodeV2('A',0),s); assert.deepEqual(decode(s),{text:'A',iv:0});
});
test('Unicode round trips from prose alone, including whitespace and initial BOM', () => {
  for (const iv of [0, 1, 0x2468, 0x8888, 65535]) {
    for (const text of ['a','ab','abc','你好','🌱\n\u0000 \t','\uFEFF先头','风和水'.repeat(32)]) {
      const prose=encode(text,iv);
      assert.deepEqual(decode(prose.replaceAll('。','。 \r\n')), {text,iv});
      assert.equal(encode(text,iv), prose);
    }
  }
  assert.equal(decode('').text,''); assert.equal(encode('',42),'');
});
test('changing the IV changes the story, not just the heading', () => {
  const samples=Array.from({length:64},(_,i)=>encode('a',i).split('】')[1]);
  assert.ok(new Set(samples).size>48);
});
test('v2: all eleven banks participate without replacement, two or more plots each', () => {
  assert.equal(catalog.length,11);
  assert.equal(catalog.flatMap(x=>x.plots).length,25);
  const raw=encodeV2('ab'.repeat(11),0x1234).split('\n\n').slice(1);
  assert.equal(raw.length,11);
  const hits=raw.map(p=>catalog.findIndex(bank=>bank.plots.some(plot=>plot.rows[0].includes(p.split('。')[0]))));
  assert.ok(!hits.includes(-1)); assert.equal(new Set(hits).size,11);
});
test('bad edits never silently become empty text', () => {
  const s=encode('AB',123);
  for(const bad of ['路过。',s.slice(0,-1),s+'无关。',s.split('】')[0]+'】。',s.replace('。','！')])
    assert.throws(()=>decode(bad));
});
