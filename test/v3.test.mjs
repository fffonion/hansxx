import test from 'node:test';
import assert from 'node:assert/strict';
import {encode, decode} from '../codec.mjs';
import banks from '../banks/compact.mjs';

test('v3 known vector and all three terminal forms', () => {
  assert.equal(encode('abc',0),'【一月一日清早，有风】\n弟弟翻开了信稿，没想到纸条压皱了。');
  for (let i=1; i<65; i++) {
    const t='x'.repeat(i), s=encode(t,i*979);
    assert.equal(decode(s.replaceAll('，','，\n ')).text,t);
    if (i%3) assert.throws(()=>decode(s+s.split('】')[1]));
  }
});

test('v3 frames have 4096 unique clauses and one document uses all 11 banks', () => {
  assert.equal(banks.length,11); assert.equal(banks.flatMap(b=>b.plots).length,25);
  const body=encode('abc'.repeat(11),0).split('】')[1].replaceAll('\n','');
  const lines=body.slice(0,-1).split('。').map(s=>s.split('，'));
  const hits=lines.map(()=>new Set());
  for (const bank of banks) for (const p of bank.plots) {
    const frames=p.frames.map(frame=>{
      for (const words of frame) assert.equal(new Set(words).size,16);
      const all=new Set(frame[0].flatMap(a=>frame[1].flatMap(m=>frame[2].map(z=>a+m+z))));
      assert.equal(all.size,4096);
      return all;
    });
    lines.forEach(([a,b],i)=>{
      if ((frames[0].has(a) && frames[1].has(b)) || (frames[1].has(a) && frames[0].has(b))) hits[i].add(bank.name);
    });
  }
  assert.equal(lines.length,11);
  assert.ok(hits.every(set=>set.size===1));
  assert.equal(new Set(hits.flatMap(set=>[...set])).size,11);
});

test('maximum UTF-8 input and over-limit rejection', () => {
  const s='Z'.repeat(16384);
  assert.equal(decode(encode(s,42)).text,s);
  assert.throws(()=>encode(s+'界',0),/16 KiB/);
});
