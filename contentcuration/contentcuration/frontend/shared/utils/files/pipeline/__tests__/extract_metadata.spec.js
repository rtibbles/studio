import {
  MetadataExtractor,
  AudioMetadataExtractor,
  VideoMetadataExtractor,
  H5PMetadataExtractor,
  HTML5MetadataExtractor,
  KPUBMetadataExtractor,
  PRESETS_FROM_EXTENSIONS,
} from '../extract_metadata';

import { extractAudioMetadata } from '../../utils/audio.js';
import { extractVideoMetadata } from '../../utils/videos.js';
import { findFirstHtml } from '../../utils/archives.js';
import { getH5PMetadata } from '../../utils/h5p.js';

jest.mock('../../utils/audio.js', () => ({
  extractAudioMetadata: jest.fn().mockResolvedValue({}),
}));

jest.mock('../../utils/videos.js', () => ({
  extractVideoMetadata: jest.fn().mockResolvedValue({}),
}));

jest.mock('../../utils/archives.js', () => ({
  findFirstHtml: jest.fn().mockResolvedValue(null),
}));

jest.mock('../../utils/h5p.js', () => ({
  getH5PMetadata: jest.fn().mockResolvedValue({}),
}));

describe('MetadataExtractor.inferPreset', () => {
  it('should return a string, not an array', async () => {
    const extractor = new MetadataExtractor();
    const result = await extractor.inferPreset('test.mp3');
    if (result !== null) {
      expect(typeof result).toBe('string');
      expect(Array.isArray(result)).toBe(false);
    }
  });
});

describe('AudioMetadataExtractor.inferPreset', () => {
  it('should return a string for convertible audio format', async () => {
    const extractor = new AudioMetadataExtractor();
    const result = await extractor.inferPreset('test.wav');
    expect(typeof result).toBe('string');
    expect(Array.isArray(result)).toBe(false);
  });

  it('should return a string for native audio format', async () => {
    const extractor = new AudioMetadataExtractor();
    const result = await extractor.inferPreset('test.mp3');
    expect(typeof result).toBe('string');
    expect(Array.isArray(result)).toBe(false);
  });
});

describe('VideoMetadataExtractor.inferPreset', () => {
  it('should return a string for convertible video format', async () => {
    const extractor = new VideoMetadataExtractor();
    const result = await extractor.inferPreset('test.avi');
    expect(typeof result).toBe('string');
    expect(Array.isArray(result)).toBe(false);
  });

  it('should return a string for native video format', async () => {
    const extractor = new VideoMetadataExtractor();
    const result = await extractor.inferPreset('test.mp4');
    expect(typeof result).toBe('string');
    expect(Array.isArray(result)).toBe(false);
  });
});

describe('Metadata extraction failure logging', () => {
  let warnSpy;

  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('AudioMetadataExtractor logs warning on failure', async () => {
    extractAudioMetadata.mockRejectedValueOnce(new Error('decode error'));
    const extractor = new AudioMetadataExtractor();
    const result = await extractor.inferMetadata(new File(['x'], 'test.mp3'));
    expect(result).toEqual({});
    expect(warnSpy).toHaveBeenCalledWith('Audio metadata extraction failed:', expect.any(Error));
  });

  it('VideoMetadataExtractor logs warning on failure', async () => {
    extractVideoMetadata.mockRejectedValueOnce(new Error('decode error'));
    const extractor = new VideoMetadataExtractor();
    const result = await extractor.inferMetadata(new File(['x'], 'test.mp4'));
    expect(result).toEqual({});
    expect(warnSpy).toHaveBeenCalledWith('Video metadata extraction failed:', expect.any(Error));
  });

  it('HTML5MetadataExtractor logs warning on failure', async () => {
    findFirstHtml.mockRejectedValueOnce(new Error('zip error'));
    const extractor = new HTML5MetadataExtractor();
    const result = await extractor.inferMetadata(new File(['x'], 'test.zip'));
    expect(result).toEqual({});
    expect(warnSpy).toHaveBeenCalledWith('HTML5 metadata extraction failed:', expect.any(Error));
  });

  it('H5PMetadataExtractor logs warning on failure', async () => {
    getH5PMetadata.mockRejectedValueOnce(new Error('parse error'));
    const extractor = new H5PMetadataExtractor();
    const result = await extractor.inferMetadata(new File(['x'], 'test.h5p'));
    expect(result).toEqual({});
    expect(warnSpy).toHaveBeenCalledWith('H5P metadata extraction failed:', expect.any(Error));
  });
});

describe('MetadataExtractor context preset priority', () => {
  beforeEach(() => {
    // Fresh object per call — handleFile assigns to the returned metadata
    extractVideoMetadata.mockImplementation(() => Promise.resolve({}));
  });

  it('uses an explicitly provided preset over the inferred one', async () => {
    const extractor = new VideoMetadataExtractor();
    const file = new File([''], 'test.mp4', { type: 'video/mp4' });
    const result = await extractor.handleFile(file, { preset: 'low_res_video' });
    expect(result.preset).toBe('low_res_video');
    expect(result.contentNodeMetadata.kind).toBe('video');
  });

  it('falls back to inference when no preset is provided', async () => {
    const extractor = new VideoMetadataExtractor();
    const file = new File([''], 'test.mp4', { type: 'video/mp4' });
    const result = await extractor.handleFile(file);
    expect(result.preset).toBe(PRESETS_FROM_EXTENSIONS['mp4'][0]);
  });

  it('receives the context preset through execute()', async () => {
    const extractor = new VideoMetadataExtractor();
    const file = new File(['x'], 'test.mp4', { type: 'video/mp4' });
    const results = await extractor.execute(file, {
      preset: 'low_res_video',
      irrelevantKey: 'ignored',
    });
    expect(results[0].preset).toBe('low_res_video');
  });
});

describe('KPUBMetadataExtractor', () => {
  it('should handle .kpub files', () => {
    const handler = new KPUBMetadataExtractor();
    const file = new File([''], 'content.kpub', { type: 'application/kpub+zip' });
    expect(handler.shouldHandle(file)).toBe(true);
  });

  it('should not handle .zip files', () => {
    const handler = new KPUBMetadataExtractor();
    const file = new File([''], 'content.zip', { type: 'application/zip' });
    expect(handler.shouldHandle(file)).toBe(false);
  });

  it('should infer the kpub preset and document kind', async () => {
    const handler = new KPUBMetadataExtractor();
    const file = new File([''], 'content.kpub', { type: 'application/kpub+zip' });
    const result = await handler.handleFile(file);
    expect(result.preset).toBe('kpub');
    expect(result.contentNodeMetadata.kind).toBe('document');
  });
});

describe('HTML5MetadataExtractor.shouldHandle', () => {
  it('should handle .zip files', () => {
    const handler = new HTML5MetadataExtractor();
    const file = new File([''], 'content.zip', { type: 'application/zip' });
    expect(handler.shouldHandle(file)).toBe(true);
  });

  it('should not handle .h5p files', () => {
    const handler = new HTML5MetadataExtractor();
    const file = new File([''], 'content.h5p', { type: 'application/zip' });
    expect(handler.shouldHandle(file)).toBe(false);
  });

  it('should not handle .html5 extension files', () => {
    const handler = new HTML5MetadataExtractor();
    const file = new File([''], 'content.html5');
    expect(handler.shouldHandle(file)).toBe(false);
  });
});
