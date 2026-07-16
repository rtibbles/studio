/**
 * Video compression task unit tests.
 * MediaBunny is mocked since WebCodecs isn't available in jsdom.
 * Real compression is verified via browser/Playwright tests.
 */

import { Conversion, Mp4OutputFormat, WebMOutputFormat, BufferTarget } from 'mediabunny';
import compressVideoTask from '../tasks/video.js';

jest.mock('mediabunny', () => {
  const mockConversion = {
    onProgress: jest.fn(),
    execute: jest.fn().mockResolvedValue(undefined),
  };

  return {
    Input: jest.fn(),
    Output: jest.fn().mockImplementation(({ target }) => ({ target })),
    Conversion: {
      init: jest.fn().mockResolvedValue(mockConversion),
    },
    BlobSource: jest.fn(),
    BufferTarget: jest.fn().mockImplementation(() => ({
      buffer: new ArrayBuffer(100),
    })),
    Mp4OutputFormat: jest.fn().mockImplementation(function () {
      this.mimeType = 'video/mp4';
    }),
    WebMOutputFormat: jest.fn().mockImplementation(function () {
      this.mimeType = 'video/webm';
    }),
    QUALITY_HIGH: 'high',
    ALL_FORMATS: ['mp4', 'webm'],
  };
});

describe('compressVideoTask', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Ensure BufferTarget returns a fresh buffer each test
    BufferTarget.mockImplementation(() => ({
      buffer: new ArrayBuffer(50),
    }));
  });

  it('should return compressed buffer and metadata', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const result = await compressVideoTask(inputBuffer, 'test.mp4', 'video/mp4');

    expect(result).toHaveProperty('buffer');
    expect(result).toHaveProperty('filename');
    expect(result).toHaveProperty('mimeType');
    expect(result.buffer).toBeInstanceOf(ArrayBuffer);
  });

  it('should use Mp4OutputFormat for mp4 input', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    await compressVideoTask(inputBuffer, 'test.mp4', 'video/mp4');

    expect(Mp4OutputFormat).toHaveBeenCalled();
    expect(WebMOutputFormat).not.toHaveBeenCalled();
  });

  it('should use Mp4OutputFormat for non-webm input extensions', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    await compressVideoTask(inputBuffer, 'test.avi', 'video/avi');

    expect(Mp4OutputFormat).toHaveBeenCalled();
    expect(WebMOutputFormat).not.toHaveBeenCalled();
  });

  it('should output correct filename with new extension', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const result = await compressVideoTask(inputBuffer, 'my_video.avi', 'video/avi');

    expect(result.filename).toBe('my_video.mp4');
    expect(result.mimeType).toBe('video/mp4');
  });

  it('should output mp4 for mp4 input', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const result = await compressVideoTask(inputBuffer, 'clip.mp4', 'video/mp4');

    expect(result.filename).toBe('clip.mp4');
    expect(result.mimeType).toBe('video/mp4');
  });

  it('should call progress callback during compression', async () => {
    const onProgress = jest.fn();

    // Make the conversion call the progress callback
    const mockConversion = {
      onProgress: jest.fn(cb => {
        cb(0.5);
      }),
      execute: jest.fn().mockResolvedValue(undefined),
    };
    Conversion.init.mockResolvedValueOnce(mockConversion);

    const inputBuffer = new ArrayBuffer(1000);
    await compressVideoTask(inputBuffer, 'test.mp4', 'video/mp4', {}, onProgress);

    expect(onProgress).toHaveBeenCalledWith(0.5);
  });

  it('should pass video settings to conversion options', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const settings = { bitrate: 5000000 };

    await compressVideoTask(inputBuffer, 'test.mp4', 'video/mp4', settings);

    const initCall = Conversion.init.mock.calls[0][0];
    expect(initCall.video.bitrate).toBe(5000000);
  });

  it('should use WebMOutputFormat for webm input', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    await compressVideoTask(inputBuffer, 'test.webm', 'video/webm');

    expect(WebMOutputFormat).toHaveBeenCalled();
    expect(Mp4OutputFormat).not.toHaveBeenCalled();
  });

  it('should output webm filename for webm input', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const result = await compressVideoTask(inputBuffer, 'clip.webm', 'video/webm');

    expect(result.filename).toBe('clip.webm');
    expect(result.mimeType).toBe('video/webm');
  });

  it('should throw on MediaBunny errors', async () => {
    const mockConversion = {
      onProgress: jest.fn(),
      execute: jest.fn().mockRejectedValue(new Error('Codec not supported')),
    };
    Conversion.init.mockResolvedValueOnce(mockConversion);

    const inputBuffer = new ArrayBuffer(1000);
    await expect(compressVideoTask(inputBuffer, 'test.mp4', 'video/mp4')).rejects.toThrow(
      'Codec not supported',
    );
  });
});
