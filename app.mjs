import { decodeText, MAX_BINARY_BYTES } from './codec.mjs';
import { encodeCompact, encodeCompactBytes, decodeCompactBytes } from './compact-codec.mjs?v=compact-2';
import { detectImage } from './image-types.mjs';
import { freshIV } from './rotor.mjs';

const plain = document.querySelector('#plain');
const prose = document.querySelector('#prose');
const status = document.querySelector('#status');
const inputCount = document.querySelector('#input-count');
const outputCount = document.querySelector('#output-count');
const copies = [...document.querySelectorAll('[data-copy]')];
const picker = document.querySelector('#image-file');
const picture = document.querySelector('#picture');
const preview = document.querySelector('#image-preview');
const unavailable = document.querySelector('#image-unavailable');
const download = document.querySelector('#image-download');
const returnText = document.querySelector('#return-text');
const textWriter = new TextEncoder();
let iv = null;
let composing = false;
let revision = 0;
let original = null;

function message(text = '', error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}

function prepare() {
  revision++;
  message();
  for (const btn of copies) btn.disabled = true;
  for (const field of [plain, prose, picker]) field.removeAttribute('aria-invalid');
  return revision;
}

function updateCounts() {
  inputCount.textContent = (original?.size ?? textWriter.encode(plain.value).length) + ' 字节';
  // Count Unicode characters without allocating an array for large binary encodings.
  let characters = 0;
  for (const _ of prose.value) characters++;
  outputCount.textContent = characters + ' 字符';
  for (const btn of copies) {
    const area = document.getElementById(btn.dataset.copy);
    btn.disabled = !area.value;
    btn.hidden = area === plain && !!original;
  }
}

function showText(text) {
  if (original) {
    URL.revokeObjectURL(original.url);
    original = null;
    download.removeAttribute('href');
    preview.removeAttribute('src');
  }
  picture.hidden = returnText.hidden = preview.hidden = unavailable.hidden = true;
  plain.hidden = false;
  plain.value = text;
}

function asDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function showImage(bytes, type, name = `原图.${type.ext}`) {
  showText('');
  // The original is a download; previews have an opaque data URL origin,
  // including SVG opened out of the image context in a new tab.
  const url = URL.createObjectURL(new Blob([bytes], {type: 'application/octet-stream'}));
  const image = {url, size: bytes.length};
  original = image;
  download.href = url;
  download.download = name;
  plain.hidden = true;
  picture.hidden = returnText.hidden = false;
  asDataURL(new Blob([bytes], {type: type.mime})).then(src => {
    if (original !== image) return;
    preview.src = src;
    return preview.decode().then(() => {
      if (original === image) preview.hidden = false;
    });
  }).catch(() => {
    if (original === image) unavailable.hidden = false;
  });
}

async function update(source) {
  const operation = prepare();
  try {
    if (source === plain) {
      if (!plain.value) {
        iv = null;
        prose.value = '';
      } else {
        iv ??= freshIV(); // Keep the same opening while the author is typing.
        const encoded = await encodeCompact(plain.value, iv);
        if (operation !== revision) return;
        prose.value = encoded;
      }
    } else {
      const {bytes, iv: decodedIV} = await decodeCompactBytes(prose.value);
      if (operation !== revision) return;
      const type = bytes.length && detectImage(bytes);
      if (type) showImage(bytes, type);
      else showText(decodeText(bytes));
      iv = decodedIV;
    }
  } catch (err) {
    if (operation !== revision) return;
    if (source === plain) prose.value = '';
    else showText('');
    source.setAttribute('aria-invalid', 'true');
    message(err.message, true);
  }
  updateCounts();
}

picker.addEventListener('change', async () => {
  const file = picker.files[0];
  if (!file) return;
  picker.value = ''; // The same file may be selected again after editing either pane.
  const operation = prepare();
  try {
    if (file.size > MAX_BINARY_BYTES) throw new Error('图片超过 128 KiB。');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (operation !== revision) return;
    const type = detectImage(bytes);
    if (!type) throw new Error('未识别到图片文件头。');
    const imageIV = freshIV();
    const encoded = await encodeCompactBytes(bytes, imageIV);
    if (operation !== revision) return;
    showImage(bytes, type, file.name);
    iv = imageIV;
    prose.value = encoded;
    updateCounts();
  } catch (err) {
    if (operation !== revision) return;
    picker.setAttribute('aria-invalid', 'true');
    message(err.message, true);
    updateCounts();
  }
});
returnText.addEventListener('click', () => {
  showText('');
  update(plain);
  plain.focus();
});

update(plain);

for (const area of [plain, prose]) {
  area.addEventListener('compositionstart', () => { composing = true; revision++; });
  area.addEventListener('compositionend', () => { composing = false; update(area); });
  area.addEventListener('input', e => { if (!composing && !e.isComposing) update(area); });
}
for (const btn of copies) btn.addEventListener('click', async () => {
  const area = document.getElementById(btn.dataset.copy);
  try {
    await navigator.clipboard.writeText(area.value);
    message(area === plain ? '已复制原文。' : '已复制编码结果。');
  } catch {
    area.focus(); area.select(); message('文字已选中，请使用系统复制。');
  }
});
