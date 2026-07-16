import { unzipSync } from 'fflate';
import processArchiveTask, { decompressArchive, recompressArchive } from '../tasks/archive.js';

// Helper: create a minimal valid ZIP buffer using the archive task's own ZIP creation
function createTestZip(files) {
  // Convert string values to Uint8Array
  const uint8Files = {};
  for (const [path, content] of Object.entries(files)) {
    if (typeof content === 'string') {
      uint8Files[path] = new Uint8Array([...content].map(c => c.charCodeAt(0)));
    } else {
      uint8Files[path] = content;
    }
  }
  const zipData = recompressArchive(uint8Files);
  return zipData.buffer;
}

describe('decompressArchive', () => {
  it('should decompress a ZIP buffer into a file map', () => {
    const originalFiles = {
      'index.html': 'hello',
      'style.css': 'body {}',
    };
    const zipBuffer = createTestZip(originalFiles);

    const files = decompressArchive(zipBuffer);

    expect(Object.keys(files)).toContain('index.html');
    expect(Object.keys(files)).toContain('style.css');

    const decoder = new TextDecoder();
    expect(decoder.decode(files['index.html'])).toBe('hello');
    expect(decoder.decode(files['style.css'])).toBe('body {}');
  });
});

describe('recompressArchive', () => {
  it('should produce a valid ZIP from a file map', () => {
    const files = {
      'a.txt': new Uint8Array([65, 66, 67]),
      'b.txt': new Uint8Array([68, 69, 70]),
    };

    const zipData = recompressArchive(files);
    expect(zipData).toBeInstanceOf(Uint8Array);

    // Should be decompressible
    const decompressed = unzipSync(zipData);
    expect(Object.keys(decompressed)).toContain('a.txt');
    expect(Object.keys(decompressed)).toContain('b.txt');
  });

  it('should produce deterministic output for same input', () => {
    const files = {
      'file1.txt': new Uint8Array([1, 2, 3]),
      'file2.txt': new Uint8Array([4, 5, 6]),
    };

    const zip1 = recompressArchive(files);
    const zip2 = recompressArchive(files);

    expect(zip1).toEqual(zip2);
  });

  it('should sort files alphabetically', () => {
    const files = {
      'z.txt': new Uint8Array([1]),
      'a.txt': new Uint8Array([2]),
      'm.txt': new Uint8Array([3]),
    };

    const zipData = recompressArchive(files);
    const decompressed = unzipSync(zipData);
    const keys = Object.keys(decompressed);

    expect(keys).toEqual(['a.txt', 'm.txt', 'z.txt']);
  });
});

describe('processArchiveTask', () => {
  it('should decompress, recompress, and checksum', () => {
    const originalFiles = {
      'index.html': '<html><body>Test</body></html>',
      'style.css': 'body { color: red; }',
    };
    const zipBuffer = createTestZip(originalFiles);

    const result = processArchiveTask(zipBuffer);

    expect(result).toHaveProperty('buffer');
    expect(result).toHaveProperty('checksum');
    expect(result.buffer).toBeInstanceOf(ArrayBuffer);
    expect(typeof result.checksum).toBe('string');
    expect(result.checksum).toHaveLength(32); // MD5 hex
  });

  it('should remove common root when removeCommonRoot is true', () => {
    const files = {
      'dist/index.html': '<html></html>',
      'dist/css/style.css': 'body {}',
    };
    const zipBuffer = createTestZip(files);

    const result = processArchiveTask(zipBuffer, { removeCommonRoot: true });

    // Verify the recompressed archive has the root removed
    const decompressed = unzipSync(new Uint8Array(result.buffer));
    const paths = Object.keys(decompressed);

    expect(paths).toContain('index.html');
    expect(paths).toContain('css/style.css');
    expect(paths).not.toContain('dist/index.html');
  });

  it('should remove specified common root', () => {
    const files = {
      'myapp/index.html': '<html></html>',
      'myapp/js/app.js': 'console.log("hi")',
    };
    const zipBuffer = createTestZip(files);

    const result = processArchiveTask(zipBuffer, { commonRoot: 'myapp' });

    const decompressed = unzipSync(new Uint8Array(result.buffer));
    const paths = Object.keys(decompressed);

    expect(paths).toContain('index.html');
    expect(paths).toContain('js/app.js');
  });

  it('should not modify paths when no common root option specified', () => {
    const files = {
      'dist/index.html': '<html></html>',
      'other/style.css': 'body {}',
    };
    const zipBuffer = createTestZip(files);

    const result = processArchiveTask(zipBuffer);

    const decompressed = unzipSync(new Uint8Array(result.buffer));
    const paths = Object.keys(decompressed);

    expect(paths).toContain('dist/index.html');
    expect(paths).toContain('other/style.css');
  });

  it('should produce consistent checksum for same input', () => {
    const files = {
      'index.html': '<html>test</html>',
    };
    const zipBuffer = createTestZip(files);

    const result1 = processArchiveTask(zipBuffer);
    const result2 = processArchiveTask(zipBuffer);

    expect(result1.checksum).toBe(result2.checksum);
  });

  it('should call progress callback', () => {
    const files = { 'test.txt': 'hello' };
    const zipBuffer = createTestZip(files);
    const onProgress = jest.fn();

    processArchiveTask(zipBuffer, {}, onProgress);

    expect(onProgress).toHaveBeenCalled();
    const calls = onProgress.mock.calls.map(c => c[0]);
    expect(calls[0]).toBeLessThanOrEqual(calls[calls.length - 1]);
    expect(calls[calls.length - 1]).toBe(1.0);
  });
});
