import banks from './banks/compact.mjs';
import { Deck } from './deck.mjs';
import { heading, parseHeading, freshIV } from './rotor.mjs';
import { decode as decodeLegacy, MAX_BYTES } from './legacy.mjs';
export { MAX_BYTES };

const times = '那天 当时 起初 后来 清早 午后 傍晚 夜里 昨天 今天 那一刻 不久前 天亮时 临走前 一大早 回去前'.split(' ');
const utf8 = new TextEncoder();
const textReader = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
const MAX_BODY = Math.ceil(MAX_BYTES/3);

function nextPlot(deck) {
  const k = deck.draw(-1,banks.length);
  return banks[k].plots[deck.draw(k,banks[k].plots.length)];
}
function writeSlots(slots, nibbles, rotor) {
  return slots.map((choices,i) => choices[rotor.next(nibbles[i])]).join('');
}
// Match at most three local dictionaries, without materializing all possible strings.
function matchSlots(slots, text, at = 0, start = 0) {
  if (at === slots.length) return start === text.length ? [] : null;
  for (const [n,word] of slots[at].entries()) {
    if (!text.startsWith(word,start)) continue;
    const rest = matchSlots(slots,text,at+1,start+word.length);
    if (rest) return [n,...rest];
  }
  return null;
}
function bad(i) { throw new Error(`第 ${i+1} 句无法解码，请检查是否缺字或改动了标点。`); }

export function encode(text,iv = freshIV()) {
  if (!text) return '';
  if (text.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段编码。');
  const bytes = utf8.encode(text);
  if (bytes.length > MAX_BYTES) throw new Error('原文超过 16 KiB，请分段编码。');
  const deck = new Deck(iv), rotor = deck.rotor, body = [];
  for (let i=0; i<bytes.length; i+=3) {
    const {frames:[action,detail]} = nextPlot(deck);
    const [a,b,c] = bytes.subarray(i,i+3);
    let sentence;
    if (b === undefined) {
      sentence = writeSlots(action.slice(1),[a>>4,a&15],rotor);
    } else if (c === undefined) {
      sentence = times[rotor.next(a>>4)] + '，' + writeSlots(action,[a&15,b>>4,b&15],rotor);
    } else {
      const pair = (rotor.wire(3)&1) ? [action,detail] : [detail,action];
      sentence = writeSlots(pair[0],[a>>4,a&15,b>>4],rotor) + '，' +
                 writeSlots(pair[1],[b&15,c>>4,c&15],rotor);
    }
    body.push((i && i%9===0 ? '\n' : '') + sentence + '。');
  }
  return '【'+heading(iv)+'】\n'+body.join('');
}

export function decode(input) {
  if (input.length > 2500000) throw new Error('编码文本过长。');
  const s = input.replace(/\s/gu,'');
  if (!s.startsWith('【')) return decodeLegacy(s);
  const end = s.indexOf('】');
  const iv = end > 1 ? parseHeading(s.slice(1,end)) : null;
  if (iv === null) throw new Error('编码开头不完整，请一并复制方括号内的文字。');
  if (!s.endsWith('。')) throw new Error('编码末尾缺少句号。');
  const lines = s.slice(end+1,-1).split('。');
  if (lines.length > MAX_BODY) throw new Error('编码超出长度限制。');
  const deck = new Deck(iv), rotor = deck.rotor, bytes = [];
  for (let i=0; i<lines.length; i++) {
    const {frames:[action,detail]} = nextPlot(deck), clauses = lines[i].split('，');
    const tail = i === lines.length-1;
    let fields;
    if (clauses.length===1 && tail) {
      fields = matchSlots(action.slice(1), clauses[0]);
    } else if (clauses.length===2) {
      const t = times.indexOf(clauses[0]);
      if (t >= 0) {
        const rest = tail && matchSlots(action,clauses[1]);
        fields = rest && [t,...rest];
      } else {
        const pair = (rotor.wire(3)&1) ? [action,detail] : [detail,action];
        const l = matchSlots(pair[0],clauses[0]), r = matchSlots(pair[1],clauses[1]);
        fields = l && r && [...l,...r];
      }
    }
    if (!fields) bad(i);
    for (let j=0; j<fields.length; j+=2) bytes.push((rotor.next(fields[j])<<4) | rotor.next(fields[j+1]));
  }
  if (bytes.length > MAX_BYTES) throw new Error('编码超出长度限制。');
  try { return {text:textReader.decode(Uint8Array.from(bytes)),iv}; }
  catch { throw new Error('解码结果不是有效的 UTF-8 文本。'); }
}
