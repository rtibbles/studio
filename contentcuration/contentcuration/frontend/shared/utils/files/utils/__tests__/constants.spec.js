import {
  FILE_FORMATS,
  CONVERTIBLE_FORMATS,
  MAX_FILE_SIZE,
  fileErrors,
  MIME_TO_EXT,
  EXT_TO_MIME,
} from '../constants';
import {
  MAX_FILE_SIZE as SHARED_MAX_FILE_SIZE,
  fileErrors as sharedFileErrors,
} from 'shared/constants';

describe('FILE_FORMATS', () => {
  it.each([
    ['MP4', 'mp4'],
    ['WEBM', 'webm'],
    ['MP3', 'mp3'],
    ['PNG', 'png'],
    ['JPG', 'jpg'],
    ['JPEG', 'jpeg'],
    ['GIF', 'gif'],
    ['SVG', 'svg'],
    ['PDF', 'pdf'],
    ['HTML5', 'html5'],
    ['H5P', 'h5p'],
    ['EPUB', 'epub'],
    ['VTT', 'vtt'],
    ['BLOOMPUB', 'bloompub'],
    ['BLOOMD', 'bloomd'],
  ])('has %s = %s', (key, value) => {
    expect(FILE_FORMATS[key]).toBe(value);
  });
});

describe('CONVERTIBLE_FORMATS', () => {
  it('has video formats', () => {
    expect(CONVERTIBLE_FORMATS.video).toEqual(expect.arrayContaining(['avi', 'mov']));
  });

  it('has audio formats', () => {
    expect(CONVERTIBLE_FORMATS.audio).toEqual(expect.arrayContaining(['wav', 'flac']));
  });

  it('has video_subtitle formats', () => {
    expect(CONVERTIBLE_FORMATS.video_subtitle).toEqual(['srt']);
  });
});

describe('MAX_FILE_SIZE', () => {
  it('is exported and equals 200 MB', () => {
    expect(MAX_FILE_SIZE).toBe(209715200);
  });
});

describe('fileErrors', () => {
  it('exports all expected error codes', () => {
    expect(fileErrors.NO_STORAGE).toBe('NO_STORAGE');
    expect(fileErrors.TOO_LARGE).toBe('TOO_LARGE');
    expect(fileErrors.UPLOAD_FAILED).toBe('UPLOAD_FAILED');
    expect(fileErrors.CHECKSUM_HASH_FAILED).toBe('CHECKSUM_HASH_FAILED');
    expect(fileErrors.UNSUPPORTED_FORMAT).toBe('UNSUPPORTED_FORMAT');
  });
});

describe('MIME_TO_EXT', () => {
  it.each([
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/gif', 'gif'],
    ['video/mp4', 'mp4'],
    ['video/webm', 'webm'],
    ['audio/mpeg', 'mp3'],
    ['application/pdf', 'pdf'],
    ['application/zip', 'zip'],
    ['text/html', 'html'],
  ])('maps %s → %s', (mime, ext) => {
    expect(MIME_TO_EXT[mime]).toBe(ext);
  });
});

describe('EXT_TO_MIME', () => {
  it.each([
    ['jpg', 'image/jpeg'],
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['gif', 'image/gif'],
    ['mp4', 'video/mp4'],
    ['webm', 'video/webm'],
    ['mp3', 'audio/mpeg'],
    ['pdf', 'application/pdf'],
    ['zip', 'application/zip'],
    ['html', 'text/html'],
    ['svg', 'image/svg+xml'],
    ['vtt', 'text/vtt'],
    ['epub', 'application/epub+zip'],
    ['h5p', 'application/zip'],
    ['bloompub', 'application/zip'],
    ['bloomd', 'application/zip'],
  ])('maps %s → %s', (ext, mime) => {
    expect(EXT_TO_MIME[ext]).toBe(mime);
  });
});

describe('sync with shared/constants.js', () => {
  it('MAX_FILE_SIZE matches shared/constants.js', () => {
    expect(MAX_FILE_SIZE).toBe(SHARED_MAX_FILE_SIZE);
  });

  it('fileErrors matches shared/constants.js', () => {
    expect(fileErrors).toEqual(sharedFileErrors);
  });
});
