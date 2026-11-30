import test from 'node:test';
import assert from 'node:assert/strict';
import { Rotor, heading, parseHeading } from '../rotor.mjs';

test('all four-wheel positions have distinct readable and reversible headings', () => {
  const seen = new Set();
  for (let iv = 0; iv <= 65535; iv++) {
    const line = heading(iv);
    assert.equal(parseHeading(line), iv);
    seen.add(line);
  }
  assert.equal(seen.size, 65536);
  assert.equal(parseHeading('其他文字'), null);
});
test('rotated wiring is reciprocal and bijective, including turnover', () => {
  for (const iv of [0, 0x3569, 0x7183, 65535]) {
    const a = new Rotor(iv), b = new Rotor(iv); const states = new Set();
    for (let i = 0; i < 300; i++) {
      a.step(); b.step(); states.add(a.positions.join(','));
      const alphabet = Array.from({length:16}, (_, d) => a.wire(d));
      assert.equal(new Set(alphabet).size, 16);
      for (let d=0; d<16; d++) assert.equal(b.wire(alphabet[d]), d);
    }
    assert.ok(states.size > 250);
  }
});
