import a from './banks/a.mjs';
import b from './banks/b.mjs';
import { original, shortRows } from './banks/original.mjs';
import { Rotor, heading, parseHeading, freshIV } from './rotor.mjs';

export const MAX_BYTES = 16384;
const maxProse = 2500000;
const encoder = new TextEncoder();
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const legacyIndex = new Map();

export const catalog = [original, ...a, ...b].map((bank, k) => ({
  name: bank.name,
  plots: bank.plots.map((plot, p) => ({
    name: plot.name,
    rows: plot.beats.map(([left, right], stage) => {
      const row = left.split('|').flatMap(x => right.split('|').map(y => x+y));
      if (!k) {
        for (const [scene, beat, high, words] of shortRows)
          if (scene === p && beat === stage) row.splice(high*8,8,...words.split('|'));
        row.forEach((s,i) => legacyIndex.set(s,i));
      }
      if (row.length !== (k ? 16 : 64) || new Set(row).size !== row.length || row.some(s => !s || /[。\s]/u.test(s)))
        throw new Error(`词库格式有误：${bank.name} / ${plot.name}`);
      return row;
    })
  }))
}));

// Between paragraphs, draw a bank from a shuffle bag. Within one bank,
// use a second bag so both (or all five) plots appear before any repeats.
class Book {
  constructor(iv) {
    this.rotor = new Rotor(iv);
    this.bags = new Map();
  }
  draw(key, count) {
    let bag = this.bags.get(key);
    if (!bag) { bag = { ids: [], last: -1 }; this.bags.set(key, bag); }
    const refill = !bag.ids.length;
    if (refill) bag.ids = Array.from({length:count},(_,i)=>i);
    let at = this.rotor.next(0) % bag.ids.length;
    if (refill && bag.ids[at] === bag.last && count > 1) at = (at+1) % count;
    return bag.last = bag.ids.splice(at,1)[0];
  }
  paragraph() {
    const bank = this.draw(-1,catalog.length);
    return catalog[bank].plots[this.draw(bank,catalog[bank].plots.length)].rows;
  }
  slot(row) {
    const r = this.rotor;
    r.step();
    const offset = row.length === 64 ? 16 * (r.wire(0) & 3) : 0;
    return { offset, rotor: r };
  }
}
const stages = n => n === 2 ? [0,3] : [0,1,2,3];
function invalid(n) { throw new Error(`第 ${n} 段无法还原，请检查是否缺句、改字或更换了标点。`); }
function asText(bytes) {
  try { return utf8.decode(Uint8Array.from(bytes)); }
  catch { throw new Error('还原的字节不是有效的 UTF-8 文本。'); }
}
export function encode(text, iv = freshIV()) {
  if (!text) return '';
  if (text.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段转换。');
  const data = encoder.encode(text);
  if (data.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段转换。');
  const book = new Book(iv), paragraphs = [heading(iv)+'。'];
  for (let i=0; i<data.length; i+=2) {
    const rows = book.paragraph();
    const order = stages(i+1 < data.length ? 4 : 2);
    paragraphs.push(order.map((stage,j) => {
      const value = (data[i+(j>>1)] >>> (j%2 ? 0 : 4)) & 15;
      const {offset,rotor} = book.slot(rows[stage]);
      return rows[stage][offset+rotor.wire(value)]+'。';
    }).join(''));
  }
  return paragraphs.join('\n\n');
}

function decodeOriginal(lines) {
  if (Math.floor(lines.length * 3 / 4) > MAX_BYTES) throw new Error('随笔超出长度限制。');
  const bytes = [], recent = [];
  for (let i=0; i<lines.length; i+=4) {
    const g = lines.slice(i,i+4), ns = g.map(s => legacyIndex.get(s));
    if (ns.includes(undefined) || g.length<2) invalid(1+i/4);
    const [a,b,c=0,d=0] = ns;
    if ((g.length===2 && (b&15)) || (g.length===3 && (c&3))) invalid(1+i/4);
    const block = [(a<<2)|(b>>4), ((b&15)<<4)|(c>>2), ((c&3)<<6)|d].slice(0,g.length-1);
    const available = original.plots.map((_,i)=>i).filter(x=>!recent.includes(x));
    const scene = available[(block.reduce((x,y)=>x+y,0)+i/4)%available.length];
    recent.push(scene); if (recent.length>2) recent.shift();
    const order = g.length===3 ? [0,1,3] : stages(g.length);
    if (g.some((s,j)=>catalog[0].plots[scene].rows[order[j]][ns[j]] !== s)) invalid(1+i/4);
    bytes.push(...block);
  }
  return {text:asText(bytes),iv:null};
}

export function decode(prose) {
  if (prose.length > maxProse) throw new Error('随笔太长，请分段转换。');
  const compact = prose.replace(/\s/gu,'');
  if (!compact) return {text:'',iv:null};
  if (!compact.endsWith('。')) throw new Error('请贴入完整随笔，包括最后的句号。');
  const [first,...lines] = compact.slice(0,-1).split('。');
  const iv = parseHeading(first);
  if (iv === null) {
    if (legacyIndex.has(first)) return decodeOriginal([first,...lines]);
    throw new Error('没有认出开头，请连同日期和天气一起复制。');
  }
  if (!lines.length || lines.length%2) throw new Error('随笔正文的句数不完整。');
  if (lines.length > 2*MAX_BYTES) throw new Error('随笔超出长度限制。');
  const book = new Book(iv), bytes = [];
  for (let i=0; i<lines.length; i+=4) {
    const rows=book.paragraph(), order=stages(Math.min(4,lines.length-i));
    let byte=0;
    for (let j=0; j<order.length; j++) {
      const row=rows[order[j]], {offset,rotor}=book.slot(row);
      const digit=row.indexOf(lines[i+j])-offset;
      if (digit<0 || digit>15) invalid(1+i/4);
      byte=(byte<<4)|rotor.wire(digit);
      if (j%2) { bytes.push(byte); byte=0; }
    }
  }
  return {text:asText(bytes),iv};
}
