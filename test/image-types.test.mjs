import test from 'node:test';
import assert from 'node:assert/strict';
import { detectImage } from '../image-types.mjs';

const bytes = s => Uint8Array.from(Buffer.from(s, 'latin1'));
const utf8 = s => new TextEncoder().encode(s);

test('find images by raw file signatures without names or MIME metadata', () => {
  for (const [header, mime] of [
    ['\x89PNG\r\n\x1a\n', 'image/png'], ['\xff\xd8\xff\xe0', 'image/jpeg'],
    ['GIF89a', 'image/gif'], ['RIFF\x20\0\0\0WEBPVP8L', 'image/webp'],
    ['\0\0\0\x18ftypmif1\0\0\0\0miafavif', 'image/avif'],
    ['\0\0\0\x18ftypheic\0\0\0\0mif1miaf', 'image/heic'],
    ['II*\0', 'image/tiff'], ['\0\0\x01\0\x01\0', 'image/x-icon'],
    ['\xff\x0a', 'image/jxl'], ['qoif', 'image/qoi'],
  ]) assert.equal(detectImage(bytes(header))?.mime, mime, mime);
});

test('SVG root is recognized after a BOM, XML declaration or comment', () => {
  assert.equal(detectImage(utf8('\uFEFF<?xml version="1.0"?>\n<!-- 图 -->\n<svg xmlns="http://www.w3.org/2000/svg"/>'))?.mime, 'image/svg+xml');
  assert.equal(detectImage(utf8('<svg/>'))?.ext, 'svg');
});

test('ordinary text, nested SVG, audio and short or unrelated signatures stay unclassified', () => {
  for (const sample of ['中文编码器', 'BMP sample', 'GIF file', 'RIFF\0\0\0\0WAVE', '\x89PNG', '\0\0\x01\0', '<?xml version="1.0"?><html><svg/></html>', '<svgWidget/>', '<!-- <svg/> -->', 'P6 文本']) {
    assert.equal(detectImage(bytes(sample)), null, sample);
  }
});
