import test from 'node:test';
import assert from 'node:assert/strict';
import { banks, Grammar } from '../grammar.mjs';

// Traverse all distinct sets of live paths in a concatenation of word tries.
// An accepting path must have neither a second accepting path nor a longer one.
// Memoizing path sets avoids enumerating the much larger cross product of words.
function ambiguousPrefix(layout) {
  const nodes = [];
  const node = () => (nodes.push({edges:new Map(), next:null}), nodes.length - 1);
  const roots = layout.map(() => node());
  const end = node();
  for (const [i, part] of layout.entries()) {
    const choices = typeof part === 'string' ? [part] : part;
    assert.equal(new Set(choices).size, choices.length, choices.join(' '));
    for (const word of choices) {
      let pos = roots[i];
      for (const c of word) {
        if (!nodes[pos].edges.has(c)) nodes[pos].edges.set(c, node());
        pos = nodes[pos].edges.get(c);
      }
      nodes[pos].next = roots[i+1] ?? end;
    }
  }
  const seen = new Set();
  const pending = [[[roots[0]], '']];
  while (pending.length) {
    const [states, prefix] = pending.pop();
    const key = states.sort((a,b) => a-b).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const live = [];
    for (const id of states) {
      for (let j = id; j !== null; j = nodes[j].next) {
        if (j === end || nodes[j].edges.size) live.push(j);
      }
    }
    if (live.includes(end) && live.length > 1) return prefix;
    const edges = new Map();
    for (const id of live) {
      for (const [c, next] of nodes[id].edges) {
        if (!edges.has(c)) edges.set(c, []);
        edges.get(c).push(next);
      }
    }
    for (const [c, next] of edges) pending.push([next, prefix+c]);
  }
  return null;
}

test('all 45 scenes and 12 voices in both registers have uniquely decodable dense blocks', () => {
  const radices = new Set();
  const check = (g, label) => {
    const [layout] = g.next();
    for (const part of layout) if (Array.isArray(part)) radices.add(part.length);
    assert.equal(ambiguousPrefix(layout), null, label);
  };
  for (const [bank, setting] of banks.entries()) {
    for (const [plot, scene] of setting.plots.entries()) {
      const grammar = voice => {
        const g = new Grammar(0, true);
        g.draw = key => key === 'bank' ? bank : key === 'voice' ? voice : plot;
        return g;
      };
      for (let voice=0; voice<12; voice++) {
        for (const cadence of [0,2]) {
          const g = grammar(voice);
          g.cadence = cadence;
          check(g, `${scene.name}/${voice}/${cadence}`);
        }
      }
      const g = grammar(0);
      g.chapter = 1;
      check(g, `${scene.name}/story`);
    }
  }
  assert.deepEqual([...radices].sort((a,b) => a-b), [16,24,32,64]);
});
