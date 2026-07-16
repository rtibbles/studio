/**
 * Audio compression task unit tests.
 * MediaBunny is mocked since WebCodecs isn't available in jsdom.
 */

import { Conversion, BufferTarget, canEncodeAudio } from 'mediabunny';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';
import compressAudioTask from '../tasks/audio.js';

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
    Mp3OutputFormat: jest.fn().mockImplementation(function () {
      this.mimeType = 'audio/mpeg';
    }),
    QUALITY_HIGH: 'high',
    ALL_FORMATS: ['mp3'],
    canEncodeAudio: jest.fn().mockResolvedValue(true),
  };
});

jest.mock('@mediabunny/mp3-encoder', () => ({
  registerMp3Encoder: jest.fn(),
}));

describe('compressAudioTask', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    canEncodeAudio.mockResolvedValue(true);
    BufferTarget.mockImplementation(() => ({
      buffer: new ArrayBuffer(50),
    }));
  });

  it('should return compressed buffer and metadata', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const result = await compressAudioTask(inputBuffer, 'test.wav', 'audio/wav');

    expect(result).toHaveProperty('buffer');
    expect(result).toHaveProperty('filename');
    expect(result).toHaveProperty('mimeType');
    expect(result.buffer).toBeInstanceOf(ArrayBuffer);
    expect(result.mimeType).toBe('audio/mpeg');
  });

  it('should output correct filename with .mp3 extension', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const result = await compressAudioTask(inputBuffer, 'podcast.wav', 'audio/wav');

    expect(result.filename).toBe('podcast.mp3');
  });

  it('should register MP3 encoder if not available', async () => {
    canEncodeAudio.mockResolvedValueOnce(false);

    const inputBuffer = new ArrayBuffer(1000);
    await compressAudioTask(inputBuffer, 'test.flac', 'audio/flac');

    expect(registerMp3Encoder).toHaveBeenCalled();
  });

  it('should not register MP3 encoder if already available', async () => {
    canEncodeAudio.mockResolvedValueOnce(true);

    const inputBuffer = new ArrayBuffer(1000);
    await compressAudioTask(inputBuffer, 'test.wav', 'audio/wav');

    expect(registerMp3Encoder).not.toHaveBeenCalled();
  });

  it('should call progress callback during compression', async () => {
    const onProgress = jest.fn();

    const mockConversion = {
      onProgress: jest.fn(cb => {
        cb(0.7);
      }),
      execute: jest.fn().mockResolvedValue(undefined),
    };
    Conversion.init.mockResolvedValueOnce(mockConversion);

    const inputBuffer = new ArrayBuffer(1000);
    await compressAudioTask(inputBuffer, 'test.wav', 'audio/wav', {}, onProgress);

    expect(onProgress).toHaveBeenCalledWith(0.7);
  });

  it('should pass audio settings to conversion options', async () => {
    const inputBuffer = new ArrayBuffer(1000);
    const settings = { bitrate: 128000, numberOfChannels: 1 };

    await compressAudioTask(inputBuffer, 'test.wav', 'audio/wav', settings);

    const initCall = Conversion.init.mock.calls[0][0];
    expect(initCall.audio.bitrate).toBe(128000);
    expect(initCall.audio.numberOfChannels).toBe(1);
  });

  it('should throw on MediaBunny errors', async () => {
    const mockConversion = {
      onProgress: jest.fn(),
      execute: jest.fn().mockRejectedValue(new Error('Decode failed')),
    };
    Conversion.init.mockResolvedValueOnce(mockConversion);

    const inputBuffer = new ArrayBuffer(1000);
    await expect(compressAudioTask(inputBuffer, 'test.wav', 'audio/wav')).rejects.toThrow(
      'Decode failed',
    );
  });
});
