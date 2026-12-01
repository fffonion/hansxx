import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { encodeDenseBytes, decodeCompactBytes } from '../compact-codec.mjs';

const iv = 10703;
const heading = '〔四月二十九日午后，风有点大〕';

test('both compression modes use the original natural heading without a byte count', async () => {
  const bytes = new TextEncoder().encode('短文'.repeat(30));
  for (const [payload, compressed] of [[bytes, false], [deflateSync(bytes), true]]) {
    const prose = encodeDenseBytes(payload, iv, compressed);
    assert.equal(prose.split('\n', 1)[0], heading);
    assert.deepEqual(await decodeCompactBytes(prose), {bytes, iv});
    await assert.rejects(decodeCompactBytes(prose.slice(0, -1)));
    await assert.rejects(decodeCompactBytes(prose + '旁白。'));
  }
});

test('all previously published legacy formats are rejected', async () => {
  const unframed = '〔一月一日清早，有风〕\n小陈又瞥了眼薄荷，角落里的茉莉抽了新芽。';
  const raw = '〔四月二十九日午后，风有点大；3字节；密排〕\n今天，弟弟提起索书卡。要说印象最深的呢？是笔记本。我记得它看着眼熟。';
  const packed = '〔四月二十九日午后，风有点大；17字节；压缩〕\n天亮时，小吴提起卡套。要说印象最深的呢？是便签。小姚记得它看着眼熟。“索书卡比想象中轻！”陈老师脱口而出。搭档找到了小台灯。\n小钱递来了锁片。有人说：“右边的衬板沾了点水。”小周挑中了皮带。箱盖合上嘴，总算肯安静一会儿。我记得把手刚换过。\n傍晚我和妹妹在厨房翻出一包乌梅，我俩为要不要加陈皮争了半天。等锅里的水染上红褐色，妹妹才舍得把鼻子从锅边挪开。我端起那碟晾凉的梅汤，汤色比在锅里看着浅多了。我俩在电扇底下喝梅汤的时候，我俩都想起妈总往杯里丢块冰。\n那边的海藻藏在石缝里。说话间，老许带来了竹片。';
  for (const prose of [unframed, raw, packed]) await assert.rejects(decodeCompactBytes(prose), /格式/u);
});

test('README examples still use the published quoted format and decode to 春', async () => {
  const readme = readFileSync(new URL('../README.md',import.meta.url),'utf8');
  const examples = [...readme.matchAll(/```text\n([^`]+)\n```/gu)].map(m=>m[1]);
  assert.equal(examples.length, 2);
  for (const [iv, prose] of examples.entries()) {
    const bytes = new TextEncoder().encode('春');
    assert.equal(encodeDenseBytes(bytes,iv),prose);
    assert.deepEqual(await decodeCompactBytes(prose),{bytes,iv});
  }
});
