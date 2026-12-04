/**
 * Generates a crisp, 100% standards-compliant 32x32 3-frame animated GIF89a
 * in-memory with a 4-color Global Color Table (#EA580C, #059669, #2563EB, #18181B)
 * and frame delays 200ms / 300ms / 400ms (900ms total, infinite loop).
 */
function encodeLzw(indices: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const outBytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      outBytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  let dict = new Map<string, number>();
  const reset = () => {
    dict = new Map();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  emit(clearCode);
  let prefix = String(indices[0]);

  for (let i = 1; i < indices.length; i++) {
    const k = String(indices[i]);
    const combined = `${prefix},${k}`;
    if (dict.has(combined)) {
      prefix = combined;
    } else {
      emit(dict.has(prefix) ? dict.get(prefix)! : Number(prefix));
      if (nextCode < 4096) {
        dict.set(combined, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        reset();
      }
      prefix = k;
    }
  }

  emit(dict.has(prefix) ? dict.get(prefix)! : Number(prefix));
  emit(eoiCode);
  if (bitCount > 0) {
    outBytes.push(bitBuf & 0xff);
  }

  // Pack into GIF sub-blocks (max 255 bytes each)
  const blocks: number[] = [minCodeSize];
  for (let i = 0; i < outBytes.length; i += 255) {
    const chunk = outBytes.slice(i, i + 255);
    blocks.push(chunk.length, ...chunk);
  }
  blocks.push(0x00);
  return blocks;
}

export function createSampleAnimatedGif(): Uint8Array {
  const width = 32;
  const height = 32;
  const bytes: number[] = [
    // GIF89a
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
    // Logical Screen Descriptor: 32x32, GCT flag=1, size=1 (4 colors)
    width & 0xff,
    (width >> 8) & 0xff,
    height & 0xff,
    (height >> 8) & 0xff,
    0x91,
    0x03,
    0x00,
    // Global Color Table (4 RGB entries)
    0xea, 0x58, 0x0c, // 0: Forge Ember (#EA580C)
    0x05, 0x96, 0x69, // 1: Emerald (#059669)
    0x25, 0x63, 0xeb, // 2: Cobalt (#2563EB)
    0x18, 0x18, 0x1b, // 3: Zinc 900 (#18181B)
    // NETSCAPE2.0 infinite loop
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00,
  ];

  const frameSpecs = [
    { colorIdx: 0, delayCs: 20, offsetX: 4 },
    { colorIdx: 1, delayCs: 30, offsetX: 10 },
    { colorIdx: 2, delayCs: 40, offsetX: 16 },
  ];

  for (const spec of frameSpecs) {
    // Graphic Control Extension
    bytes.push(
      0x21,
      0xf9,
      0x04,
      0x04,
      spec.delayCs & 0xff,
      (spec.delayCs >> 8) & 0xff,
      0x00,
      0x00,
    );
    // Image Descriptor
    bytes.push(
      0x2c,
      0x00,
      0x00,
      0x00,
      0x00,
      width & 0xff,
      (width >> 8) & 0xff,
      height & 0xff,
      (height >> 8) & 0xff,
      0x00,
    );

    const pixels = new Uint8Array(width * height);
    pixels.fill(3); // Zinc background
    for (let y = 8; y < 24; y++) {
      for (let x = spec.offsetX; x < spec.offsetX + 12; x++) {
        pixels[y * width + x] = spec.colorIdx;
      }
    }
    bytes.push(...encodeLzw(pixels, 2));
  }

  // GIF Trailer
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}
