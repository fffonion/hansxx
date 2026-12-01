const format = (ext, mime = `image/${ext}`) => ({ext, mime});
const signatures = [
  ['\x89PNG\r\n\x1a\n', format('png')],
  ['\xff\xd8\xff', format('jpg', 'image/jpeg')],
  ['GIF87a', format('gif')], ['GIF89a', format('gif')],
  ['II*\0', format('tiff')], ['MM\0*', format('tiff')],
  ['II+\0\x08\0\0\0', format('tiff')], ['MM\0+\0\x08\0\0', format('tiff')],
  ['\xff\x0a', format('jxl')], ['\0\0\0\x0cJXL \r\n\x87\n', format('jxl')],
  ['\0\0\0\x0cjP  \r\n\x87\n', format('jp2')], ['\xff\x4f\xff\x51', format('j2k', 'image/j2c')],
  ['II\xbc\x01', format('jxr')], ['MM\x01\xbc', format('jxr')],
  ['qoif', format('qoi')], ['8BPS\0\x01', format('psd', 'image/vnd.adobe.photoshop')],
  ['8BPS\0\x02', format('psb', 'image/vnd.adobe.photoshop')],
  ['\x76\x2f\x31\x01', format('exr', 'image/x-exr')], ['DDS \x7c\0\0\0', format('dds', 'image/vnd.ms-dds')],
  ['\x01\xda\0\x01', format('sgi')], ['\x01\xda\x01\x01', format('sgi')],
  ['\x01\xda\0\x02', format('sgi')], ['\x01\xda\x01\x02', format('sgi')],
  ['\xabKTX 11\xbb\r\n\x1a\n', format('ktx')], ['\xabKTX 20\xbb\r\n\x1a\n', format('ktx2')],
];
const avif = ['avif', 'avis'];
const heic = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs'];
const heif = ['mif1', 'msf1', 'mif2', 'heif'];
const textReaders = {
  utf8: new TextDecoder(), le: new TextDecoder('utf-16le'), be: new TextDecoder('utf-16be'),
};

// Classification uses byte signatures, not a filename or a caller-supplied MIME.
export function detectImage(bytes) {
  const at = (offset, s) => offset >= 0 && bytes.length >= offset+s.length &&
    Array.from(s, (c, i) => bytes[offset+i] === c.charCodeAt(0)).every(Boolean);
  const u32 = (i, le = false) => new DataView(bytes.buffer, bytes.byteOffset+i, 4).getUint32(0,le);
  const ascii = (i, n) => String.fromCharCode(...bytes.subarray(i,i+n));

  for (const [sig, type] of signatures) if (at(0,sig)) return type;
  if (at(0,'RIFF') && at(8,'WEBP') && ['VP8 ', 'VP8L', 'VP8X'].includes(ascii(12,4)))
    return format('webp');
  if (bytes.length >= 16 && at(4,'ftyp')) {
    const size=u32(0);
    const offset=size===1 ? 16 : 8;
    const end=size===1 && bytes.length>=24 && u32(8)===0 ? u32(12) : size || bytes.length;
    if (end>=offset+8 && end<=bytes.length && (end-offset)%4===0) {
      const brands=new Set([ascii(offset,4)]);
      for (let i=offset+8;i<end;i+=4) brands.add(ascii(i,4));
      if (avif.some(b=>brands.has(b))) return format('avif');
      if (heic.some(b=>brands.has(b))) return format('heic');
      if (heif.some(b=>brands.has(b))) return format('heif');
      if (brands.has('crx ')) return format('cr3', 'image/x-canon-cr3');
    }
  }
  if (bytes.length >= 6 && (bytes[4] || bytes[5])) {
    if (at(0,'\0\0\x01\0')) return format('ico', 'image/x-icon');
    if (at(0,'\0\0\x02\0')) return format('cur', 'image/x-icon');
  }
  if (bytes.length>=26 && at(0,'BM') && at(6,'\0\0\0\0') &&
      u32(10,true)>=26 && u32(10,true)<bytes.length) return format('bmp');
  if (bytes.length>=128 && bytes[0]===10 && [0,2,3,4,5].includes(bytes[1]) &&
      bytes[2]===1 && [1,2,4,8].includes(bytes[3])) return format('pcx', 'image/x-pcx');
  if (bytes.length>=26 && at(bytes.length-18,'TRUEVISION-XFILE.\0')) return format('tga', 'image/x-tga');
  if (/^P[1-6][\t\n\r ]+(?:(?:#[^\r\n]*[\r\n]+)|\s)*[1-9]\d*[\t\n\r ]+[1-9]\d*[\t\n\r ]/u.test(ascii(0,256))) {
    const ext=({1:'pbm',2:'pgm',3:'ppm',4:'pbm',5:'pgm',6:'ppm'})[bytes[1]-48];
    return format(ext, `image/x-portable-${({pbm:'bitmap',pgm:'graymap',ppm:'pixmap'})[ext]}`);
  }
  if (at(0,'P7\n') && /^P7\n(?:#[^\n]*\n)*WIDTH\s+[1-9]\d*\s*\n/u.test(ascii(0,256)))
    return format('pam', 'image/x-portable-arbitrarymap');
  if (at(0,'/* XPM */')) return format('xpm', 'image/x-xpixmap');
  if (at(0,'#?RADIANCE\n') || at(0,'#?RGBE\n')) return format('hdr', 'image/vnd.radiance');

  const xml = at(0,'\xff\xfe') || at(0,'<\0') ? textReaders.le :
    at(0,'\xfe\xff') || at(0,'\0<') ? textReaders.be : textReaders.utf8;
  const prefix=xml.decode(bytes.subarray(0,256)).trimStart();
  if (prefix.startsWith('<')) {
    // Recognize the root, never HTML containing an SVG. No markup is inserted into the page.
    let head=xml.decode(bytes).trimStart();
    const prolog=/^(?:<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE\s+svg(?=[\s>])(?:[^"'<>\[]|"[^"]*"|'[^']*'|\[[\s\S]*?\])*>)[\t\n\r ]*/u;
    let match;
    while ((match=prolog.exec(head))) head=head.slice(match[0].length);
    if (/^<svg(?=[\s/>])/u.test(head)) return format('svg', 'image/svg+xml');
  }
  return null;
}
