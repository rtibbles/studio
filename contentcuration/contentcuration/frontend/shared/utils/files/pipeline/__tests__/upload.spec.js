import { FileUploadHandler } from '../upload';
import { FileMetadata } from '../context';
import { InvalidFileException } from '../exceptions';
import { fileErrors, MAX_FILE_SIZE } from '../../utils/constants';
import { File as FileResource } from 'shared/data/resources';
import client from 'shared/client';

jest.mock('shared/client', () => ({
  head: jest.fn(),
  put: jest.fn().mockResolvedValue({}),
}));

describe('FileUploadHandler', () => {
  let handler;

  beforeEach(() => {
    jest.clearAllMocks();
    handler = new FileUploadHandler();
  });

  describe('shouldHandle', () => {
    it('should handle File instances', () => {
      const file = new File(['data'], 'test.txt');
      expect(handler.shouldHandle(file)).toBe(true);
    });

    it('should handle Blob instances', () => {
      const blob = new Blob(['data']);
      expect(handler.shouldHandle(blob)).toBe(true);
    });

    it('should not handle strings', () => {
      expect(handler.shouldHandle('path/to/file')).toBe(false);
    });
  });

  describe('handleFile', () => {
    it('should return FileMetadata with serverFileData on success', async () => {
      const file = new File(['test data'], 'test.txt', { type: 'text/plain' });
      const serverFileRecord = { id: 'server-123', checksum: 'abc', file_size: 9 };

      jest.spyOn(FileResource, 'uploadUrl').mockResolvedValue({
        file: serverFileRecord,
        uploadURL: 'https://storage.test/upload',
        mimetype: 'text/plain',
        might_skip: false,
      });

      const result = await handler.handleFile(file, {
        checksum: 'abc',
        file_format: 'txt',
        originalFilename: 'test.txt',
      });

      expect(result).toBeInstanceOf(FileMetadata);
      expect(result.serverFileData).toEqual(serverFileRecord);
    });

    it('should reject with NO_STORAGE on 412 status', async () => {
      const file = new File(['test data'], 'test.txt', { type: 'text/plain' });

      jest.spyOn(FileResource, 'uploadUrl').mockRejectedValue({
        response: { status: 412 },
      });

      await expect(
        handler.handleFile(file, {
          checksum: 'abc',
          file_format: 'txt',
          originalFilename: 'test.txt',
        }),
      ).rejects.toThrow(fileErrors.NO_STORAGE);
    });

    it('should reject with TOO_LARGE for oversized files', async () => {
      // Create a mock file object with size exceeding MAX_FILE_SIZE
      const file = new File(['x'], 'big.bin', { type: 'application/octet-stream' });
      Object.defineProperty(file, 'size', { value: MAX_FILE_SIZE + 1 });

      await expect(
        handler.handleFile(file, {
          checksum: 'abc',
          file_format: 'bin',
          originalFilename: 'big.bin',
        }),
      ).rejects.toThrow(fileErrors.TOO_LARGE);
    });

    it('should pass through InvalidFileException without re-wrapping', async () => {
      const file = new File(['test data'], 'test.txt', { type: 'text/plain' });

      jest.spyOn(FileResource, 'uploadUrl').mockRejectedValue({
        response: { status: 412 },
      });

      try {
        await handler.handleFile(file, {
          checksum: 'abc',
          file_format: 'txt',
          originalFilename: 'test.txt',
        });
        expect(true).toBe(false); // should not reach
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidFileException);
        expect(error.message).toBe(fileErrors.NO_STORAGE);
      }
    });

    it('should wrap non-file errors as UPLOAD_FAILED', async () => {
      const file = new File(['test data'], 'test.txt', { type: 'text/plain' });

      jest.spyOn(FileResource, 'uploadUrl').mockResolvedValue({
        file: { id: 'server-123' },
        uploadURL: 'https://storage.test/upload',
        mimetype: 'text/plain',
        might_skip: false,
      });

      client.put.mockRejectedValue(new Error('network timeout'));

      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

      try {
        await handler.handleFile(file, {
          checksum: 'abc',
          file_format: 'txt',
          originalFilename: 'test.txt',
        });
        expect(true).toBe(false);
      } catch (error) {
        expect(error).toBeInstanceOf(InvalidFileException);
        expect(error.message).toBe(fileErrors.UPLOAD_FAILED);
      }

      warnSpy.mockRestore();
    });
  });
});
