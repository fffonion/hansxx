import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { encodeDenseBytes, decodeCompactBytes, decodeCompact } from '../compact-codec.mjs';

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

test('both previously published tagged formats still decode', async () => {
  const raw = '〔四月二十九日午后，风有点大；3字节；密排〕\n今天，弟弟提起索书卡。要说印象最深的呢？是笔记本。我记得它看着眼熟。';
  const packed = '〔四月二十九日午后，风有点大；17字节；压缩〕\n天亮时，小吴提起卡套。要说印象最深的呢？是便签。小姚记得它看着眼熟。“索书卡比想象中轻！”陈老师脱口而出。搭档找到了小台灯。\n小钱递来了锁片。有人说：“右边的衬板沾了点水。”小周挑中了皮带。箱盖合上嘴，总算肯安静一会儿。我记得把手刚换过。\n傍晚我和妹妹在厨房翻出一包乌梅，我俩为要不要加陈皮争了半天。等锅里的水染上红褐色，妹妹才舍得把鼻子从锅边挪开。我端起那碟晾凉的梅汤，汤色比在锅里看着浅多了。我俩在电扇底下喝梅汤的时候，我俩都想起妈总往杯里丢块冰。\n那边的海藻藏在石缝里。说话间，老许带来了竹片。';
  assert.deepEqual(await decodeCompactBytes(raw), {bytes:Uint8Array.of(0,127,255),iv});
  assert.deepEqual(await decodeCompact(packed), {text:'短文'.repeat(12),iv});
  await assert.rejects(decodeCompactBytes(raw.replace('3字节', '131073字节')), /128 KiB/u);
});
