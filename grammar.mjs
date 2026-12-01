import compact from './banks/compact.mjs';
import expanded from './banks/expanded.mjs';
import a from './banks/a.mjs';
import b from './banks/b.mjs';
import {original, shortRows} from './banks/original.mjs';
import {Deck} from './deck.mjs';
import {figures, images, shortFigures} from './banks/figures.mjs';
import {denseLayout} from './banks/dense.mjs';

export const banks = [...compact,...expanded];
// The authored stories are a second register of the same settings.
const stories = [original,...a,...b].map((bank,k)=>bank.plots.map((plot,p)=>
  plot.beats.map(([l,r],i)=>{
    const row = l.split('|').flatMap(x=>r.split('|').map(y=>x+y));
    if (k===0) for (const [scene,beat,group,words] of shortRows)
      if (p===scene && i===beat) row.splice(8*group,8,...words.split('|'));
    return row;
  })));
const w = s=>s.split(' ');
const ask = w('你看见过 你注意过 你也瞧见过 你记得 你说的是 你也留意过 你指的是 你刚才提的是 你也认得 你还记得 你也看过 你仔细看过 你提过 你也见过 你当时说的是 你见过');
const reply = w('对方说 对方点点头 对方答道 对方应了一声 对方笑道 对方想了想 对方朝那边一指 对方低声说 对方抬起头 对方转过脸来 对方把声音放轻了 对方接过话 对方回了一句 对方停了一下 对方凑近了些 对方轻轻点头');
const yes = w('嗯 对 是啊 可不是嘛 对呀 是呢 记得 有印象 对对 嗯嗯 啊 我知道 对啊 当然 说起来 倒还有印象');
const look = w('你看看 你留意一下 回头看看 你也瞧瞧 再看看 先看看 仔细瞧瞧 别忘了看看 你看一眼 要不看看 不妨看看 你注意一下 有空看看 记得看看 留心一下 顺便看看');
const exclaim = w('快看 咦 哎呀 你瞧 瞧 嘿 看哪 你快瞧 原来 嗬 哟 哎哟 你快看 哎 哦 瞧啊');
const time = w('那天 当时 起初 后来 清早 午后 傍晚 夜里 昨天 今天 那一刻 不久前 天亮时 临走前 一大早 回去前');
const voices = [
  (A,D)=>[...A,'，',...D,'。'],
  (A,D)=>[...D,'。',...A,'。'],
  (A,D)=>[...A,'。有人说：“',...D,'。”'],
  (A,D)=>[A[0],'问：“',ask,A[2],'吗？”',reply,'：“',yes,'，',D[2],'。”'],
  (A,D)=>[A[0],'提醒大家：“',look,A[2],'。”',...D,'。'],
  (A,D)=>[exclaim,'，',D[1],D[2],'！',...A,'。'],
  (A,D)=>[A[0],'说起',A[2],'：“',D[2],'。”',...A,'。'],
  (A,D)=>[...D,'。说话间，',...A,'。'],
  (A,D)=>['“',look,A[2],'。”',A[0],'朝那边一指。',...D,'。'],
  (A,D)=>[...A,'。我这才发现，',D[1],D[2],'。',aside],
  (A,D)=>[A[0],'问起',A[2],'。',reply,'：“',yes,'，',D[1],D[2],'。”'],
  (A,D)=>['“',D[1],D[2],'！”',A[0],'脱口而出。',...A,'。'],
];
const aside = w('难怪呢。 我记下了。 这我倒记得。 原来如此。 真巧。 说来也巧。 这才看清。 还真是。 谁说得准呢？ 我又看了一眼。 倒也有趣。 我点点头。 这下明白了。 我笑了笑。 倒也是。 我还记得呢。');

// Each template mixes literal punctuation with 16-way word slots. All complete
// layouts convey six nibbles; compact tails convey two or four.
export class Grammar extends Deck {
  constructor(iv, dense = false) {
    super(iv);
    this.dense = dense;
    this.cadence = iv % 3;
  }
  next() {
    if (!this.left) {
      this.bank=this.draw('bank',banks.length);
      const plots=banks[this.bank].plots;
      this.plot=this.draw(this.bank,plots.length);
      this.chapter=(this.chapter??-1)+1;
      this.story=this.chapter%4===2 && stories[this.bank]?.[this.plot];
      this.left=this.story ? 1 : 2+(this.rotor.next(0)&1);
      this.start=true;
    } else this.start=false;
    this.left--;
    if (this.story) {
      const rows=this.story.map(row=>{
        const group=this.rotor.next(0) % (row.length/16);
        return this.dense ? row : row.slice(group*16,group*16+16);
      });
      return [[rows[0],'。',rows[1],'。',rows[2],'。',rows[3],'。'],[rows[0],'。',rows[3],'。']];
    }
    const plot=banks[this.bank].plots[this.plot];
    const [A,D]=plot.frames;
    const v=this.draw('voice',voices.length);
    const two=v%2 ? [A[0],'说：“',look,A[2],'。”',aside] : [time,'，',...A,'。'];
    const one=v%2 ? [look,A[2],'。'] : [...A.slice(1),'。'];
    const plain = [voices[v](A,D),two,one];
    const ornate = [figures[v](A,D,images[plot.name],{reply,time,aside,yes}), ...shortFigures(A,D,v)];
    // Equal-capacity readings share the rotor schedule. Vary the preferred
    // wording without advancing a data wheel or changing the word count.
    const first = this.cadence === 2 ? ornate : plain;
    const next = first === ornate ? plain : ornate;
    this.cadence = (this.cadence + 1) % 3;
    const options = first.flatMap((layout,i)=>[layout,next[i]]);
    return this.dense ? options.map(layout => denseLayout(layout, plot)) : options;
  }
}
