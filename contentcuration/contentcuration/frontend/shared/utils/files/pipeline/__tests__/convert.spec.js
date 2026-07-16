import JSZip from 'jszip';
import {
  HTML5ConversionHandler,
  KPUBConversionHandler,
  PDFValidationHandler,
  ArchiveProcessingBaseHandler,
  VideoCompressionHandler,
  ImageConversionHandler,
} from '../convert';
import { FileMetadata } from '../context';

// Helper function to create a zip file with given contents
async function createTestZip(files, options = {}) {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }
  const zipContent = await zip.generateAsync({ type: 'blob' });
  return new File([zipContent], options.filename || 'test.zip', {
    type: 'application/zip',
    lastModified: options.lastModified || Date.now(),
  });
}

describe('HTML5ConversionHandler', () => {
  let originalCreateElement;

  beforeEach(() => {
    originalCreateElement = global.document.createElement;
  });

  afterEach(() => {
    global.document.createElement = originalCreateElement;
    jest.restoreAllMocks();
  });

  describe('HTML5 zip cleaning', () => {
    it('should remove unnecessary nesting from zip files', async () => {
      const originalFiles = {
        'dist/index.html': '<html><body>Test</body></html>',
        'dist/css/style.css': 'body {}',
        'dist/js/main.js': "console.log('hello')",
      };

      const file = await createTestZip(originalFiles, { filename: 'test.zip' });
      const handler = new HTML5ConversionHandler();

      const resultList = await handler.execute(file);
      const result = resultList[0];
      const processedFile = result.file;

      const processedZip = await JSZip.loadAsync(processedFile);
      const processedPaths = Object.keys(processedZip.files);
      expect(processedPaths).toContain('index.html');
      expect(processedPaths).toContain('css/style.css');
      expect(processedPaths).toContain('js/main.js');
      expect(processedPaths).not.toContain('dist/index.html');
    });

    it('should preserve file structure when no unnecessary nesting exists', async () => {
      const originalFiles = {
        'index.html': '<html><body>Test</body></html>',
        'css/style.css': 'body {}',
        'js/main.js': "console.log('hello')",
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      const resultList = await handler.execute(file);
      const result = resultList[0];
      const processedFile = result.file;

      const processedZip = await JSZip.loadAsync(processedFile);
      const processedPaths = Object.keys(processedZip.files).filter(p => !p.endsWith('/'));

      expect(processedPaths).toHaveLength(Object.keys(originalFiles).length);
      expect(processedPaths).toContain('index.html');
      expect(processedPaths).toContain('css/style.css');
      expect(processedPaths).toContain('js/main.js');
    });

    it('should handle deeply nested structures', async () => {
      const originalFiles = {
        'project/src/dist/build/index.html': '<html><body>Test</body></html>',
        'project/src/dist/build/assets/style.css': 'body {}',
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      const resultList = await handler.execute(file);
      const result = resultList[0];
      const processedFile = result.file;

      const processedZip = await JSZip.loadAsync(processedFile);
      const processedPaths = Object.keys(processedZip.files);

      expect(processedPaths).toContain('index.html');
      expect(processedPaths).toContain('assets/style.css');
    });
  });

  describe('Validation and error handling', () => {
    it('should throw error for corrupt zip files', async () => {
      const corruptFile = new File(['not a zip file'], 'test.zip', { type: 'application/zip' });
      const handler = new HTML5ConversionHandler();

      await expect(handler.execute(corruptFile)).rejects.toThrow();
    });

    it('should throw error for ZIP files without index.html', async () => {
      const originalFiles = {
        'main.html': '<html><body>Not index</body></html>',
        'css/style.css': 'body {}',
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      await expect(handler.execute(file)).rejects.toThrow();
    });

    it('should throw error for empty body in index.html', async () => {
      const originalFiles = {
        'index.html': '<html><body></body></html>',
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      await expect(handler.execute(file)).rejects.toThrow('index.html is empty');
    });

    it('should throw error for whitespace-only body in index.html', async () => {
      const originalFiles = {
        'index.html': '<html><body>   \n  </body></html>',
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      await expect(handler.execute(file)).rejects.toThrow('index.html is empty');
    });

    it('should accept body with child element but no text', async () => {
      const originalFiles = {
        'index.html': '<html><body><img src="image.png"></body></html>',
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      await expect(handler.validateArchive(file)).resolves.toBeUndefined();
    });

    it('should accept body with text only', async () => {
      const originalFiles = {
        'index.html': '<html><body>Hello world</body></html>',
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      await expect(handler.validateArchive(file)).resolves.toBeUndefined();
    });

    it('should handle empty zip files', async () => {
      const emptyZip = await new JSZip().generateAsync({ type: 'blob' });
      const file = new File([emptyZip], 'test.zip', { type: 'application/zip' });
      const handler = new HTML5ConversionHandler();

      await expect(handler.execute(file)).rejects.toThrow();
    });
  });

  describe('Handler applicability', () => {
    it('should only handle HTML5 ZIP files', () => {
      const imageFile = new File(['fake image data'], 'test.jpg', { type: 'image/jpeg' });
      const handler = new HTML5ConversionHandler();

      expect(handler.shouldHandle(imageFile)).toBe(false);
    });

    it('should handle ZIP files with .zip extension', () => {
      const zipFile = new File(['zip content'], 'test.zip', { type: 'application/zip' });
      const handler = new HTML5ConversionHandler();

      expect(handler.shouldHandle(zipFile)).toBe(true);
    });

    it('should include checksum in result metadata', async () => {
      const originalFiles = {
        'index.html': '<html><body>Test</body></html>',
        'style.css': 'body { color: red; }',
      };

      const file = await createTestZip(originalFiles);
      const handler = new HTML5ConversionHandler();

      const resultList = await handler.execute(file);
      const result = resultList[0];

      expect(result.checksum).toBeDefined();
      expect(typeof result.checksum).toBe('string');
    });
  });
});

describe('KPUBConversionHandler', () => {
  async function createTestKpub(files) {
    return createTestZip(files, { filename: 'test.kpub' });
  }

  it('should accept a valid archive', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body><p>Hello world</p></body></html>',
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).resolves.toBeUndefined();
  });

  it('should reject archives without index.html', async () => {
    const file = await createTestKpub({
      'content.html': '<html><body><p>Hello</p></body></html>',
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).rejects.toThrow('index.html');
  });

  it('should reject JavaScript files', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body><p>Hello</p></body></html>',
      'script.js': "console.log('hello');",
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).rejects.toThrow('JavaScript files');
  });

  it('should reject external CSS files', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body><p>Hello</p></body></html>',
      'styles.css': 'body { color: red; }',
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).rejects.toThrow('CSS files');
  });

  it('should reject inline script tags', async () => {
    const file = await createTestKpub({
      'index.html': "<html><body><p>Hello</p><script>alert('hi');</script></body></html>",
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).rejects.toThrow('inline JavaScript');
  });

  it('should allow inline styles', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body><p style="color: red;">Hello</p></body></html>',
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).resolves.toBeUndefined();
  });

  it('should allow images', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body><img src="image.png"></body></html>',
      'image.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).resolves.toBeUndefined();
  });

  it('should reject empty body', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body></body></html>',
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).rejects.toThrow('index.html is empty');
  });

  it('should reject whitespace-only body', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body>   \n  </body></html>',
    });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).rejects.toThrow('index.html is empty');
  });

  it('should reject invalid zip files', async () => {
    const file = new File(['not a zip file'], 'test.kpub', { type: 'application/kpub+zip' });
    const handler = new KPUBConversionHandler();

    await expect(handler.validateArchive(file)).rejects.toThrow('not a valid zip archive');
  });

  it('should handle .kpub files and produce output via execute', async () => {
    const file = await createTestKpub({
      'index.html': '<html><body><p>Hello world</p></body></html>',
    });
    const handler = new KPUBConversionHandler();

    expect(handler.shouldHandle(file)).toBe(true);

    const resultList = await handler.execute(file);
    const result = resultList[0];
    expect(result).toBeInstanceOf(FileMetadata);
    expect(result.file).toBeDefined();
  });

  it('should not handle .zip files', () => {
    const file = new File(['zip content'], 'test.zip', { type: 'application/zip' });
    const handler = new KPUBConversionHandler();

    expect(handler.shouldHandle(file)).toBe(false);
  });
});

describe('PDFValidationHandler', () => {
  let handler;

  beforeEach(() => {
    handler = new PDFValidationHandler();
  });

  it('should pass PDF with correct header but empty MIME type', async () => {
    const pdfContent = '%PDF-1.4 fake content';
    const file = new File([pdfContent], 'test.pdf', { type: '' });

    const result = await handler.handleFile(file);
    expect(result).toBeInstanceOf(FileMetadata);
  });

  it('should reject non-PDF content with .pdf extension', async () => {
    const file = new File(['not a pdf file'], 'test.pdf', { type: 'application/pdf' });

    await expect(handler.handleFile(file)).rejects.toThrow('missing header');
  });

  it('should pass PDF with correct MIME and header', async () => {
    const pdfContent = '%PDF-1.4 fake content';
    const file = new File([pdfContent], 'test.pdf', { type: 'application/pdf' });

    const result = await handler.handleFile(file);
    expect(result).toBeInstanceOf(FileMetadata);
  });

  it('should warn on mismatched MIME type but still pass', async () => {
    const pdfContent = '%PDF-1.4 fake content';
    const file = new File([pdfContent], 'test.pdf', { type: 'text/plain' });

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await handler.handleFile(file);
    expect(result).toBeInstanceOf(FileMetadata);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('unexpected MIME type'));
    warnSpy.mockRestore();
  });
});

describe('ArchiveProcessingBaseHandler', () => {
  it('openAndVerifyArchive should return archive.files (not _unzipped)', async () => {
    const zip = new JSZip();
    zip.file('test.txt', 'hello');
    const blob = await zip.generateAsync({ type: 'blob' });
    const file = new File([blob], 'test.zip', { type: 'application/zip' });

    class TestArchiveHandler extends ArchiveProcessingBaseHandler {
      static EXTENSIONS = new Set(['zip']);
      static FILE_TYPE = 'TEST';
      async validateArchive() {}
    }

    const handler = new TestArchiveHandler();
    const archive = await handler.openAndVerifyArchive(file);
    expect(archive.files).toBeDefined();
    expect(archive._unzipped).toBeUndefined();
  });
});

describe('HTML5ConversionHandler (I1: fflate-only validation)', () => {
  it('should not use JSZip during validation — only fflate', async () => {
    // Spy on JSZip to verify it is NOT called during validateArchive
    const loadAsyncSpy = jest.spyOn(JSZip.prototype, 'loadAsync');

    const originalFiles = {
      'index.html': '<html><body>Test Content</body></html>',
      'style.css': 'body {}',
    };
    const file = await createTestZip(originalFiles);
    const handler = new HTML5ConversionHandler();

    // Execute the full handler (which calls validateArchive internally)
    await handler.execute(file);

    // JSZip.loadAsync should NOT have been called — only fflate should be used
    expect(loadAsyncSpy).not.toHaveBeenCalled();
    loadAsyncSpy.mockRestore();
  });
});

describe('VideoCompressionHandler (I5: pass-through for native formats)', () => {
  it('should pass through MP4 files without compression when no settings provided', async () => {
    // Mock URL.createObjectURL and validate
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:mock-url');
    URL.revokeObjectURL = jest.fn();

    // Mock document.createElement to make video validation pass
    const originalCreateElement = document.createElement;
    document.createElement = jest.fn(tag => {
      if (tag === 'video') {
        const el = { src: '' };
        Object.defineProperty(el, 'src', {
          set(val) {
            el._src = val;
            // Trigger onloadedmetadata asynchronously
            setTimeout(() => el.onloadedmetadata && el.onloadedmetadata(), 0);
          },
          get() {
            return el._src;
          },
        });
        return el;
      }
      return originalCreateElement.call(document, tag);
    });

    const handler = new VideoCompressionHandler();
    const file = new File(['video data'], 'test.mp4', { type: 'video/mp4' });

    const result = await handler.handleFile(file, { videoSettings: {} });

    // Should return the same file without compression
    expect(result).toBeInstanceOf(FileMetadata);
    expect(result.file).toBe(file);

    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    document.createElement = originalCreateElement;
  });

  it('should pass through WebM files without compression when no settings provided', async () => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:mock-url');
    URL.revokeObjectURL = jest.fn();

    const originalCreateElement = document.createElement;
    document.createElement = jest.fn(tag => {
      if (tag === 'video') {
        const el = { src: '' };
        Object.defineProperty(el, 'src', {
          set(val) {
            el._src = val;
            setTimeout(() => el.onloadedmetadata && el.onloadedmetadata(), 0);
          },
          get() {
            return el._src;
          },
        });
        return el;
      }
      return originalCreateElement.call(document, tag);
    });

    const handler = new VideoCompressionHandler();
    const file = new File(['video data'], 'test.webm', { type: 'video/webm' });

    const result = await handler.handleFile(file, { videoSettings: {} });

    expect(result).toBeInstanceOf(FileMetadata);
    expect(result.file).toBe(file);

    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    document.createElement = originalCreateElement;
  });
});

describe('ImageConversionHandler (I2: single validation)', () => {
  it('should call validateImageFile only once, not both validateImage and validateImageFile', async () => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:mock-url');
    URL.revokeObjectURL = jest.fn();

    const handler = new ImageConversionHandler();
    const file = new File(['fake png data'], 'test.png', { type: 'image/png' });

    // Mock document.createElement for the img element used by both validate functions
    const originalCreateElement = document.createElement;
    let imgCreateCount = 0;
    document.createElement = jest.fn(tag => {
      if (tag === 'img') {
        imgCreateCount++;
        const el = originalCreateElement.call(document, tag);
        // Make the image load "succeed"
        const origSrcDescriptor = Object.getOwnPropertyDescriptor(
          HTMLImageElement.prototype,
          'src',
        ) || {
          set(v) {
            this.setAttribute('src', v);
          },
          get() {
            return this.getAttribute('src');
          },
        };
        Object.defineProperty(el, 'src', {
          set(val) {
            origSrcDescriptor.set.call(el, val);
            setTimeout(() => el.onload && el.onload(), 0);
          },
          get() {
            return origSrcDescriptor.get.call(el);
          },
        });
        return el;
      }
      return originalCreateElement.call(document, tag);
    });

    const result = await handler.handleFile(file);
    expect(result).toBeInstanceOf(FileMetadata);

    // Should only create ONE img element (single validation), not two
    expect(imgCreateCount).toBe(1);

    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    document.createElement = originalCreateElement;
  });
});
