// Tiny animated-GIF encoder for the memory flipbook.
// Frames are arrays of palette indices (one byte per pixel); the palette holds
// at most 256 [r, g, b] colors. Loops forever. No dependencies.

export function encodeGif({ width, height, palette, frames, delayCs }) {
  const out = new ByteWriter();
  const tableBits = Math.max(1, Math.ceil(Math.log2(palette.length))); // 2^tableBits colors
  const tableSize = 1 << tableBits;
  const minCodeSize = Math.max(2, tableBits);

  out.str("GIF89a");
  out.u16(width);
  out.u16(height);
  out.byte(0x80 | ((tableBits - 1) << 4) | (tableBits - 1)); // global color table
  out.byte(0); // background color index
  out.byte(0); // pixel aspect ratio

  for (let i = 0; i < tableSize; i++) {
    const [r, g, b] = palette[i] || [0, 0, 0];
    out.byte(r); out.byte(g); out.byte(b);
  }

  // NETSCAPE2.0 application extension: loop forever
  out.byte(0x21); out.byte(0xff); out.byte(11); out.str("NETSCAPE2.0");
  out.byte(3); out.byte(1); out.u16(0); out.byte(0);

  frames.forEach((indices, i) => {
    const delay = Array.isArray(delayCs) ? delayCs[i] : delayCs;
    // Graphic control extension: do not dispose, frame delay in 1/100 s
    out.byte(0x21); out.byte(0xf9); out.byte(4);
    out.byte(1 << 2); out.u16(delay); out.byte(0); out.byte(0);
    // Image descriptor: full canvas, no local color table
    out.byte(0x2c); out.u16(0); out.u16(0); out.u16(width); out.u16(height); out.byte(0);
    out.byte(minCodeSize);
    writeLzw(out, indices, minCodeSize, tableSize);
    out.byte(0); // end of image data
  });

  out.byte(0x3b); // trailer
  return out.bytes();
}

function writeLzw(out, indices, minCodeSize, alphabet) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  // next[code * alphabet + k] is the code for (code's string + k), or -1.
  const next = new Int16Array(4096 * alphabet).fill(-1);
  let nextCode = eoiCode + 1;
  let codeSize = minCodeSize + 1;

  const block = new Uint8Array(255);
  let blockLen = 0;
  let bits = 0;
  let bitCount = 0;

  const pushByte = (b) => {
    block[blockLen++] = b;
    if (blockLen === 255) { out.byte(255); out.raw(block); blockLen = 0; }
  };
  const emit = (code) => {
    bits |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) { pushByte(bits & 0xff); bits >>>= 8; bitCount -= 8; }
  };

  emit(clearCode);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix * alphabet + k;
    const found = next[key];
    if (found !== -1) { prefix = found; continue; }

    emit(prefix);
    if (nextCode === 4096) {
      // Table full: start over.
      emit(clearCode);
      next.fill(-1);
      nextCode = eoiCode + 1;
      codeSize = minCodeSize + 1;
    } else {
      // Widen codes just before the first entry that would not fit.
      if (nextCode >= (1 << codeSize)) codeSize++;
      next[key] = nextCode++;
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoiCode);
  if (bitCount > 0) pushByte(bits & 0xff);
  if (blockLen > 0) { out.byte(blockLen); out.raw(block.subarray(0, blockLen)); }
}

class ByteWriter {
  constructor() { this.buf = new Uint8Array(1 << 20); this.len = 0; }
  grow(n) {
    if (this.len + n <= this.buf.length) return;
    const bigger = new Uint8Array(Math.max(this.buf.length * 2, this.len + n));
    bigger.set(this.buf.subarray(0, this.len));
    this.buf = bigger;
  }
  byte(b) { this.grow(1); this.buf[this.len++] = b; }
  u16(v) { this.byte(v & 0xff); this.byte((v >> 8) & 0xff); }
  str(s) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  raw(arr) { this.grow(arr.length); this.buf.set(arr, this.len); this.len += arr.length; }
  bytes() { return this.buf.subarray(0, this.len); }
}
