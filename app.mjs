import { encode, decode } from './codec.mjs';
import { freshIV } from './rotor.mjs';

const plain = document.querySelector('#plain');
const prose = document.querySelector('#prose');
const status = document.querySelector('#status');
const example = document.querySelector('#example');
const copies = [...document.querySelectorAll('[data-copy]')];
let iv = null;
let composing = false;

function message(text = '', error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}

function update(source) {
  const target = source === plain ? prose : plain;
  message();
  plain.removeAttribute('aria-invalid');
  prose.removeAttribute('aria-invalid');
  try {
    if (!source.value) {
      iv = null;
      target.value = '';
    } else if (source === plain) {
      iv ??= freshIV(); // Keep the same opening while the author is typing.
      target.value = encode(source.value, iv);
    } else {
      const result = decode(source.value);
      target.value = result.text;
      iv = result.iv;
      if (iv === null && result.text) message('已解码旧版文本。');
    }
  } catch (err) {
    target.value = '';
    source.setAttribute('aria-invalid', 'true');
    message(err.message, true);
  }
  document.querySelector('#input-count').textContent = new TextEncoder().encode(plain.value).length + ' 字节';
  document.querySelector('#output-count').textContent = Array.from(prose.value).length + ' 字符';
  for (const btn of copies) btn.disabled = !document.getElementById(btn.dataset.copy).value;
  example.disabled = Boolean(plain.value || prose.value);
}

example.disabled = Boolean(plain.value || prose.value);
example.addEventListener('click', () => {
  if (plain.value || prose.value) return;
  plain.value = example.querySelector('code').textContent;
  update(plain);
  plain.focus();
});

for (const area of [plain, prose]) {
  area.addEventListener('compositionstart', () => { composing = true; });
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
