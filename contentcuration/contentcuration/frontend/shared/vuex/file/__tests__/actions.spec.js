import { uploadFile, hexToBase64 } from '../actions';
import { hexToBase64 as encodingHexToBase64 } from 'shared/utils/files/utils/encoding';
import { FileMetadata } from 'shared/utils/files/pipeline/context';
import { File as FileResource } from 'shared/data/resources';

describe('uploadFile action', () => {
  let context;

  beforeEach(() => {
    context = {
      commit: jest.fn(),
      dispatch: jest.fn().mockResolvedValue({}),
    };
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should skip File.uploadUrl when serverFileData is present', async () => {
    const uploadUrlSpy = jest.spyOn(FileResource, 'uploadUrl');
    const testFile = new File(['data'], 'test.mp4', { type: 'video/mp4' });
    const serverData = { id: 'server-123', checksum: 'abc', file_size: 4 };

    const fileMetadata = new FileMetadata({
      file: testFile,
      originalFilename: 'test.mp4',
      checksum: 'abc',
      serverFileData: serverData,
    });

    const result = await uploadFile(context, fileMetadata);

    // Should NOT call File.uploadUrl since pipeline already uploaded
    expect(uploadUrlSpy).not.toHaveBeenCalled();

    // Should NOT dispatch uploadFileToStorage
    expect(context.dispatch).not.toHaveBeenCalled();

    // Should commit ADD_FILE with server data
    expect(context.commit).toHaveBeenCalledWith(
      'ADD_FILE',
      expect.objectContaining({
        id: 'server-123',
        loaded: testFile.size,
        total: testFile.size,
      }),
    );

    // Should return resolved uploadPromise
    expect(result.fileObject.id).toBe('server-123');
    await expect(result.uploadPromise).resolves.toBeTruthy();
  });

  it('should not crash when fileMetadata.file is null in error path', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const fileMetadata = new FileMetadata({
      file: null,
      originalFilename: 'test.mp4',
    });

    // Force an error by making toDict() throw (file is null, processedFile will be null)
    const result = await uploadFile(context, fileMetadata);
    // Catch rejected promise immediately to prevent unhandled rejection
    result.uploadPromise.catch(() => {});

    // Should have safe defaults, not TypeError
    expect(result.fileObject.total).toBe(0);
    expect(result.fileObject.file_size).toBe(0);
    expect(result.fileObject.original_filename).toBe('test.mp4');

    errorSpy.mockRestore();
  });

  describe('hexToBase64', () => {
    it('should produce same output as encoding.js for known MD5 hex', () => {
      const hex = 'd41d8cd98f00b204e9800998ecf8427e';
      expect(hexToBase64(hex)).toBe(encodingHexToBase64(hex));
    });

    it('should return empty string for empty input', () => {
      expect(hexToBase64('')).toBe('');
    });

    it('should return empty string for null input', () => {
      expect(hexToBase64(null)).toBe('');
    });
  });

  it('should throw descriptive error when passed plain object without toDict', async () => {
    await expect(
      uploadFile(context, { file: new File(['x'], 'test.mp4'), preset: 'video' }),
    ).rejects.toThrow(/must be a FileMetadata/);
  });

  it('should handle serverFileData with null file (C1: no crash on processedFile.size)', async () => {
    const serverData = { id: 'server-789', checksum: 'xyz', file_size: 100 };
    const fileMetadata = new FileMetadata({
      file: null,
      originalFilename: 'test.mp4',
      checksum: 'xyz',
      serverFileData: serverData,
    });

    const result = await uploadFile(context, fileMetadata);

    // Should not throw TypeError on processedFile.size
    expect(result.fileObject.id).toBe('server-789');
    expect(result.fileObject.loaded).toBe(0);
    expect(result.fileObject.total).toBe(0);
    await expect(result.uploadPromise).resolves.toBeTruthy();
  });

  it('should not call FileReader.readAsDataURL when processedFile is null (C2)', async () => {
    const serverData = { id: 'server-101', checksum: 'aaa', file_size: 50 };
    const fileMetadata = new FileMetadata({
      file: null,
      originalFilename: 'test.mp4',
      checksum: 'aaa',
      serverFileData: serverData,
    });

    // Should not throw (readAsDataURL(null) would throw)
    const result = await uploadFile(context, fileMetadata);
    expect(result.fileObject.id).toBe('server-101');

    // Flush setTimeout to ensure no error is thrown asynchronously
    await new Promise(resolve => setTimeout(resolve, 10));
  });

  it('should include file_format from toDict in error path (I4)', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const fileMetadata = new FileMetadata({
      file: null,
      originalFilename: 'test.mp4',
    });

    const result = await uploadFile(context, fileMetadata);
    result.uploadPromise.catch(() => {});

    // file_format should come from originalFilename via toDict(), not from fileMetadata.file_format
    expect(result.fileObject.file_format).toBe('mp4');
    errorSpy.mockRestore();
  });

  it('should not emit console.error for handled file errors (M1)', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const fileMetadata = new FileMetadata({
      file: null,
      originalFilename: 'test.mp4',
    });

    const result = await uploadFile(context, fileMetadata);
    result.uploadPromise.catch(() => {});

    // Should not call console.error for errors that are handled gracefully
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('should return an uploadPromise that does not trigger unhandled rejection', async () => {
    const fileMetadata = new FileMetadata({
      file: null,
      originalFilename: 'test.mp4',
    });

    // This must not cause an unhandled rejection before .catch() is called
    const result = await uploadFile(context, fileMetadata);

    // The uploadPromise should be rejectable without crashing
    const rejection = await result.uploadPromise.catch(e => e);
    expect(rejection).toBe('UPLOAD_FAILED');
  });

  it('should fall back to File.uploadUrl when serverFileData is absent', async () => {
    const testFile = new File(['data'], 'test.mp4', { type: 'video/mp4' });

    jest.spyOn(FileResource, 'uploadUrl').mockResolvedValue({
      file: { id: 'upload-456', checksum: 'def' },
      uploadURL: 'https://upload.test/url',
      mimetype: 'video/mp4',
      might_skip: false,
    });

    const fileMetadata = new FileMetadata({
      file: testFile,
      originalFilename: 'test.mp4',
      checksum: 'def',
    });

    const result = await uploadFile(context, fileMetadata);

    expect(FileResource.uploadUrl).toHaveBeenCalled();
    expect(context.dispatch).toHaveBeenCalledWith(
      'uploadFileToStorage',
      expect.objectContaining({
        id: 'upload-456',
      }),
    );
    expect(result.fileObject.id).toBe('upload-456');
  });
});
