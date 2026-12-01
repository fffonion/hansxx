import test from 'node:test';
import assert from 'node:assert/strict';
import {banks,Grammar} from '../grammar.mjs';
import compact from '../banks/compact.mjs';
import {encodeCompact as encode, decodeCompact as decode} from '../compact-codec.mjs';

test('every old compact bank participates; 21 banks, 45 settings and unambiguous phrases',()=>{
  assert.deepEqual(banks.slice(0,compact.length),compact);
  assert.equal(new Set(banks.map(b=>b.name)).size,21);
  assert.equal(banks.flatMap(b=>b.plots).length,45);
  for(const bank of banks) for(const plot of bank.plots) for(const frame of plot.frames){
    for(const words of frame){assert.equal(words.length,16,plot.name);assert.equal(new Set(words).size,16,plot.name);}
    const [left,middle,right]=frame;
    assert.equal(new Set(left.flatMap(a=>middle.flatMap(b=>right.map(c=>a+b+c)))).size,4096,plot.name);
  }
});
test('bank draws cover the catalog, with authored passages in live rotation',()=>{
  const g=new Grammar(65324), chapters=[], stories=new Set();
  for(let i=0;i<2000;i++){
    const slots=g.next().filter(Array.isArray);
    assert.equal(slots.length,g.story ? 4 : 6);
    if(g.start) chapters.push(g.bank);
    if(g.story) stories.add(g.bank);
    for(const tok of slots) assert.equal(new Set(tok).size,tok.length);
    for(const _ of slots) g.rotor.next(0);
  }
  for(let i=0;i+21<=chapters.length;i+=21) assert.equal(new Set(chapters.slice(i,i+21)).size,21);
  assert.equal(stories.size,11);
});
test('first 256 IVs round-trip the initial web text and mixed-case ASCII',async()=>{
  for(const text of ['中文编码器','Hello world'])
    for(let i=0;i<256;i++) assert.equal((await decode(await encode(text,i))).text,text);
});
