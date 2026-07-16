import { FileWriter, FileHandler } from '../file_handler';
import { FileMetadata } from '../context';

jest.mock('../../utils/checksum.js', () => ({
  calculateChecksumViaWorker: jest.fn().mockResolvedValue('mock-checksum'),
}));

class TestHandler extends FileHandler {
  async handleFile() {
    return new FileMetadata();
  }
}

describe('FileHandler.execute', () => {
  it('should set originalFilename (not filename) on result metadata', async () => {
    const handler = new TestHandler();
    const file = new File(['data'], 'test-video.mp4', { type: 'video/mp4' });

    const results = await handler.execute(file);
    expect(results).toHaveLength(1);
    expect(results[0].originalFilename).toBe('test-video.mp4');
    expect(results[0].filename).toBeUndefined();
  });

  it('originalFilename should survive merge()', async () => {
    const handler = new TestHandler();
    const file = new File(['data'], 'test-video.mp4', { type: 'video/mp4' });

    const results = await handler.execute(file);
    const other = new FileMetadata({ checksum: 'abc' });
    const merged = results[0].merge(other);
    expect(merged.originalFilename).toBe('test-video.mp4');
  });
});

describe('FileWriter', () => {
  describe('Uint8Array subarray handling', () => {
    it('should produce blob with correct size for Uint8Array subarray', async () => {
      const underlying = new Uint8Array(100);
      underlying.fill(0xaa);

      // Create a subarray that is only 3 bytes, from offset 10
      const subarray = underlying.subarray(10, 13);
      expect(subarray.length).toBe(3);
      expect(subarray.buffer.byteLength).toBe(100); // underlying buffer is larger

      const writer = new FileWriter('application/octet-stream');
      writer.write(subarray);

      const blob = writer.toBlob();
      expect(blob.size).toBe(3); // should be subarray length, not underlying buffer
    });

    it('should produce blob with correct content for Uint8Array subarray', async () => {
      const underlying = new Uint8Array(100);
      for (let i = 0; i < 100; i++) underlying[i] = i;

      const subarray = underlying.subarray(50, 55);
      expect(subarray.length).toBe(5);

      const writer = new FileWriter('application/octet-stream');
      writer.write(subarray);

      const blob = writer.toBlob();
      const arrayBuffer = await blob.arrayBuffer();
      const result = new Uint8Array(arrayBuffer);
      expect(result).toEqual(new Uint8Array([50, 51, 52, 53, 54]));
    });
  });
});
