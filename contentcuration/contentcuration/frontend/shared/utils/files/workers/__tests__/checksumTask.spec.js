import SparkMD5 from 'spark-md5';
import checksumTask from '../tasks/checksum.js';

describe('checksumTask', () => {
  it('should return correct MD5 for a known input', () => {
    const text = 'hello world';
    const encoder = new TextEncoder();
    const buffer = encoder.encode(text).buffer;

    const result = checksumTask(buffer);

    // MD5 of "hello world" is 5eb63bbbe01eeed093cb22bb8f5acdc3
    expect(result).toBe('5eb63bbbe01eeed093cb22bb8f5acdc3');
  });

  it('should return correct MD5 for empty buffer', () => {
    const buffer = new ArrayBuffer(0);
    const result = checksumTask(buffer);

    // MD5 of empty string is d41d8cd98f00b204e9800998ecf8427e
    expect(result).toBe('d41d8cd98f00b204e9800998ecf8427e');
  });

  it('should handle large buffers (chunked processing)', () => {
    // Create a 5MB buffer (larger than 2MB chunk size)
    const size = 5 * 1024 * 1024;
    const buffer = new ArrayBuffer(size);
    const view = new Uint8Array(buffer);
    for (let i = 0; i < view.length; i++) {
      view[i] = i % 256;
    }

    const result = checksumTask(buffer);

    // Verify against SparkMD5 directly
    const expected = SparkMD5.ArrayBuffer.hash(buffer);
    expect(result).toBe(expected);
  });

  it('should match SparkMD5.ArrayBuffer.hash for arbitrary data', () => {
    const data = new Uint8Array([0, 1, 2, 3, 255, 128, 64, 32]);
    const buffer = data.buffer;

    const result = checksumTask(buffer);
    const expected = SparkMD5.ArrayBuffer.hash(buffer);

    expect(result).toBe(expected);
  });
});
