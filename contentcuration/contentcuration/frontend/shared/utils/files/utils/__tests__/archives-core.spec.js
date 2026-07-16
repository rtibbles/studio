import {
  writeUInt32LE,
  writeUInt16LE,
  calculateCrc32,
  findCommonRoot,
  remapFiles,
  createPredictableZip,
  createLocalFileHeader,
} from '../archives-core';

describe('writeUInt32LE', () => {
  it('writes known byte patterns', () => {
    const arr = new Uint8Array(4);
    writeUInt32LE(arr, 0x04034b50, 0); // ZIP local file header signature
    expect(arr).toEqual(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
  });

  it('writes zero', () => {
    const arr = new Uint8Array(4);
    writeUInt32LE(arr, 0, 0);
    expect(arr).toEqual(new Uint8Array([0, 0, 0, 0]));
  });
});

describe('writeUInt16LE', () => {
  it('writes known byte patterns', () => {
    const arr = new Uint8Array(2);
    writeUInt16LE(arr, 0x3b80, 0);
    expect(arr).toEqual(new Uint8Array([0x80, 0x3b]));
  });
});

describe('calculateCrc32', () => {
  it('returns known CRC32 for "Hello World"', () => {
    const data = new TextEncoder().encode('Hello World');
    const crc = calculateCrc32(data);
    expect(crc).toBe(0x4a17b156);
  });

  it('returns known CRC32 for empty data', () => {
    const crc = calculateCrc32(new Uint8Array(0));
    expect(crc).toBe(0);
  });
});

describe('findCommonRoot', () => {
  it('returns empty string for empty object', () => {
    expect(findCommonRoot({})).toBe('');
  });

  it('returns directory for single file', () => {
    expect(findCommonRoot({ 'dir/file.txt': null })).toBe('dir');
  });

  it('returns deep common root for multiple files', () => {
    expect(
      findCommonRoot({
        'a/b/c/1.txt': null,
        'a/b/c/2.txt': null,
      }),
    ).toBe('a/b/c');
  });

  it('returns empty string when no common root', () => {
    expect(
      findCommonRoot({
        'x/1.txt': null,
        'y/2.txt': null,
      }),
    ).toBe('');
  });

  it('returns empty string for root-level files', () => {
    expect(
      findCommonRoot({
        'file1.txt': null,
        'file2.txt': null,
      }),
    ).toBe('');
  });
});

describe('remapFiles', () => {
  it('removes prefix from paths', () => {
    const files = {
      'dist/index.html': new Uint8Array([1]),
      'dist/style.css': new Uint8Array([2]),
    };
    const result = remapFiles(files, 'dist');
    expect(Object.keys(result)).toEqual(['index.html', 'style.css']);
    expect(result['index.html']).toEqual(new Uint8Array([1]));
  });

  it('handles empty root', () => {
    const files = { 'a.txt': new Uint8Array([65]) };
    const result = remapFiles(files, '');
    expect(result['a.txt']).toEqual(new Uint8Array([65]));
  });
});

describe('createPredictableZip', () => {
  it('produces a valid ZIP signature', () => {
    const zip = createPredictableZip({ 'test.txt': 'hello' });
    // ZIP local file header signature
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
  });

  it('is deterministic', () => {
    const a = createPredictableZip({ 'b.txt': 'b', 'a.txt': 'a' });
    const b = createPredictableZip({ 'a.txt': 'a', 'b.txt': 'b' });
    expect(a).toEqual(b);
  });

  it('sorts files alphabetically', () => {
    const zip = createPredictableZip({ 'z.txt': 'z', 'a.txt': 'a' });
    // First local file header should be for "a.txt"
    const filenameStart = 30; // local file header is 30 bytes
    const filenameBytes = zip.slice(filenameStart, filenameStart + 5);
    expect(new TextDecoder().decode(filenameBytes)).toBe('a.txt');
  });

  it('handles UTF-8 filenames — accented chars', () => {
    const zip = createPredictableZip({ 'café.txt': 'hello' });
    expect(zip.length).toBeGreaterThan(0);
    // Verify ZIP signature is valid
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
  });

  it('handles UTF-8 filenames — CJK characters', () => {
    const zip = createPredictableZip({ '文件.txt': 'content' });
    expect(zip.length).toBeGreaterThan(0);
    expect(zip[0]).toBe(0x50);
  });

  it('handles UTF-8 filenames — emoji', () => {
    const zip = createPredictableZip({ '\u{1f4c4}.txt': 'content' });
    expect(zip.length).toBeGreaterThan(0);
    expect(zip[0]).toBe(0x50);
  });

  it('handles 1MB file content without memory blowup', () => {
    const largeContent = new Uint8Array(1024 * 1024);
    for (let i = 0; i < largeContent.length; i++) {
      largeContent[i] = i & 0xff;
    }
    const zip = createPredictableZip({ 'large.bin': largeContent });
    // Valid ZIP signature
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
  }, 5000);
});

describe('createLocalFileHeader UTF-8 flag', () => {
  it('sets general purpose bit flag 11 (UTF-8)', () => {
    const header = createLocalFileHeader('test.txt', 10, 20, 0);
    // Bytes 6-7 are the general purpose bit flags (little-endian)
    const flags = header[6] | (header[7] << 8);
    expect(flags & 0x0800).toBe(0x0800);
  });
});
