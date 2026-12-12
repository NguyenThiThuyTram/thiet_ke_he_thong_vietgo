import { crc32 } from 'node:zlib';

export function isPdf(contents: Buffer): boolean {
  if (!/^%PDF-\d\.\d[\r\n]/.test(contents.subarray(0, 16).toString('latin1'))) return false;
  const footer = /startxref[\t\r\n ]+(\d{1,10})[\t\r\n ]+%%EOF[\t\r\n ]*$/.exec(contents.subarray(-1024).toString('latin1'));
  if (!footer) return false;
  const offset = Number(footer[1]);
  // A cross-reference is either a table or an indirect object containing a cross-reference stream.
  return offset > 0 && /^(?:xref\s|\d+\s+\d+\s+obj\b)/.test(contents.subarray(offset, offset + 64).toString('latin1'));
}

export function isPng(contents: Buffer): boolean {
  if (!contents.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return false;
  let hasImage = false;
  for (let offset = 8; offset + 12 <= contents.length;) {
    const length = contents.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > contents.length) return false;
    const type = contents.toString('ascii', offset + 4, offset + 8);
    if (crc32(contents.subarray(offset + 4, end - 4)) !== contents.readUInt32BE(end - 4)) return false;
    if (offset === 8 && (type !== 'IHDR' || length !== 13
      || !contents.readUInt32BE(offset + 8) || !contents.readUInt32BE(offset + 12))) return false;
    if (type === 'IDAT' && length > 0) hasImage = true;
    if (type === 'IEND') return hasImage && length === 0 && end === contents.length;
    offset = end;
  }
  return false;
}

export function isJpeg(contents: Buffer): boolean {
  if (contents.length < 8 || contents.readUInt16BE(0) !== 0xffd8 || contents.readUInt16BE(contents.length - 2) !== 0xffd9) return false;
  let hasFrame = false;
  for (let offset = 2; offset + 4 <= contents.length;) {
    if (contents[offset++] !== 0xff) return false;
    while (contents[offset] === 0xff) offset++;
    if (offset + 3 > contents.length) return false;
    const marker = contents[offset++];
    const length = contents.readUInt16BE(offset);
    if (length < 2 || offset + length > contents.length) return false;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8 || contents.readUInt16BE(offset + 5) === 0) return false;
      hasFrame = true;
    }
    if (marker === 0xda) return hasFrame && length >= 6 && offset + length < contents.length - 2;
    offset += length;
  }
  return false;
}
