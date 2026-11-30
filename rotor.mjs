// Hansxx v2. Four 16-contact rotors; fixed public wiring, no encryption key.
const wiring = ['b7d062f8951c4ea3', '57c0df1946b8ea23', '86b1ac43e9527fd0', 'c435721fe09b6ad8']
  .map(s => [...s].map(c => parseInt(c, 16)));
const inverse = wiring.map(r => Array.from({length: 16}, (_, n) => r.indexOf(n)));
const notches = [null, 9, 6, 3];

export function positions(iv) {
  if (!Number.isInteger(iv) || iv < 0 || iv > 65535) throw new RangeError('转位超出范围');
  return [12, 8, 4, 0].map(n => (iv >>> n) & 15);
}
export class Rotor {
  constructor(iv) { this.positions = positions(iv); }
  step() {
    const p = this.positions, at = p.map((n, i) => n === notches[i]);
    const move = [at[1], at[1] || at[2], at[2] || at[3], true];
    for (let i = 0; i < 4; i++) if (move[i]) p[i] = (p[i] + 1) & 15;
  }
  wire(n) {
    const p = this.positions;
    for (let i = 3; i >= 0; i--) n = (wiring[i][(n+p[i]) & 15] - p[i]) & 15;
    n ^= 15; // reflector pairs 0↔15, 1↔14, ...
    for (let i = 0; i < 4; i++) n = (inverse[i][(n+p[i]) & 15] - p[i]) & 15;
    return n;
  }
  next(n) { this.step(); return this.wire(n); }
}

const digits = '零一二三四五六七八九';
const chinese = n => n < 10 ? digits[n] : (n >= 20 ? digits[Math.floor(n/10)] : '') + '十' + (n%10 ? digits[n%10] : '');
const dates = [31,28,31,30,31,30,31,31,30,31,30,31].flatMap((days, m) =>
  Array.from({length: days}, (_, d) => chinese(m+1) + '月' + chinese(d+1) + '日'));
const times = '清早 早晨 上午 快到中午时 中午 午后 下午 傍晚 黄昏时分 入夜时 晚上 夜里'.split(' ');
const weather = '有风 风很轻 风有点大 天有些阴 下着小雨 雨刚停 天气晴朗 空气很潮湿 起了薄雾 云层很厚 不冷不热 天空放晴了 微微有些凉 风渐渐停了 空气格外清新'.split(' ');
const dateIndex = new Map(dates.map((s,i) => [s,i]));
export function heading(iv) {
  positions(iv); // range check
  return dates[iv % 365] + times[Math.floor(iv/365) % 12] + '，' + weather[Math.floor(iv/4380)];
}
export function parseHeading(line) {
  const m = /^(.+?日)([^，]+)，(.+)$/.exec(line);
  if (!m) return null;
  const d = dateIndex.get(m[1]), t = times.indexOf(m[2]), w = weather.indexOf(m[3]);
  const iv = d + 365*t + 4380*w;
  return d !== undefined && t >= 0 && w >= 0 && iv < 65536 ? iv : null;
}
export function freshIV(previous = -1) {
  const v = new Uint16Array(1);
  do { globalThis.crypto.getRandomValues(v); } while (v[0] === previous);
  return v[0];
}
