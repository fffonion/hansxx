import {Grammar} from './grammar.mjs';
import {heading, parseHeading, freshIV} from './rotor.mjs';

export const MAX_BYTES = 16384;
export const MAX_BINARY_BYTES = 128 * 1024;
const writer = new TextEncoder();
const reader = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
const capacity = layout => layout.filter(Array.isArray).length / 2;

export function encode(text,iv=freshIV()) {
  if (!text) return '';
  if (text.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段编码。');
  const bytes=writer.encode(text);
  if (bytes.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段编码。');
  return encodeBytes(bytes, iv);
}

export function encodeBytes(bytes,iv=freshIV()) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('请输入字节数据。');
  if (!bytes.length) return '';
  if (bytes.length > MAX_BINARY_BYTES) throw new Error('文件超过 128 KiB。');
  const g=new Grammar(iv), out=['〔',heading(iv),'〕'];
  let half=0;
  while (half < 2*bytes.length) {
    const choices=g.next();
    const layout=choices.find(x=>capacity(x)<=bytes.length-half/2);
    if (g.start) out.push('\n');
    for (const token of layout) {
      if (typeof token === 'string') out.push(token);
      else {
        const n=(bytes[half>>1] >> (half%2 ? 0 : 4)) & 15;
        out.push(token[g.rotor.next(n)]); half++;
      }
    }
  }
  return out.join('');
}

// Read the same layout that wrote the text. Backtracking is local to a
// single short layout, so a noun can be a prefix of another noun.
function match(tokens,text,start,token=0,values=[]) {
  if (token===tokens.length) return {end:start,values};
  const part=tokens[token];
  if (typeof part==='string') return text.startsWith(part,start)
    ? match(tokens,text,start+part.length,token+1,values) : null;
  for (const [i,word] of part.entries()) {
    if (!text.startsWith(word,start)) continue;
    const result=match(tokens,text,start+word.length,token+1,[...values,i]);
    if (result) return result;
  }
  return null;
}

export function decodeBytes(input) {
  if (input.length > 8_000_000) throw new Error('编码文本过长。');
  const text=input.replace(/\s/gu,'');
  if (!text) return {bytes:new Uint8Array(),iv:null};
  const end=text.indexOf('〕');
  const iv=text.startsWith('〔') && end>1 ? parseHeading(text.slice(1,end)) : null;
  if (iv===null) throw new Error('请粘贴以〔日期时段，天气〕开头的完整编码。');
  if (end+1===text.length) throw new Error('请一并粘贴编码正文。');
  const g=new Grammar(iv), bytes=new Uint8Array(Math.min(text.length,MAX_BINARY_BYTES));
  let start=end+1, block=0, size=0;
  while (start<text.length) {
    const options=g.next();
    let item;
    const fullSize=capacity(options[0]);
    for (const layout of options) {
      const m=match(layout,text,start);
      if (m && (m.values.length===2*fullSize || m.end===text.length)) { item=m; break; }
    }
    if (!item) throw new Error(`第 ${block+1} 组文字无法解码，请检查字词和标点。`);
    const ns=item.values;
    if (size+ns.length/2>bytes.length) throw new Error('编码超出长度限制。');
    for (let j=0;j<ns.length;j+=2) bytes[size++]=g.rotor.next(ns[j])*16+g.rotor.next(ns[j+1]);
    start=item.end; block++;
  }
  return {bytes:bytes.slice(0,size),iv};
}

export function decodeText(bytes) {
  if (bytes.length > MAX_BYTES) throw new Error('原文超过 16 KiB。');
  try { return reader.decode(bytes); }
  catch { throw new Error('请检查编码文本的 UTF-8 内容。'); }
}

export function decode(input) {
  const {bytes,iv}=decodeBytes(input);
  return {text:decodeText(bytes),iv};
}
