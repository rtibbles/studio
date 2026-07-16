/**
 * Shared file format constants for the file pipeline.
 * Single source of truth — import from here, not from individual modules.
 */

// File format constants (subset of Python le_utils)
export const FILE_FORMATS = {
  MP4: 'mp4',
  WEBM: 'webm',
  MP3: 'mp3',
  PNG: 'png',
  JPG: 'jpg',
  JPEG: 'jpeg',
  GIF: 'gif',
  SVG: 'svg',
  PDF: 'pdf',
  HTML5: 'html5',
  KPUB: 'kpub',
  H5P: 'h5p',
  EPUB: 'epub',
  VTT: 'vtt',
  BLOOMPUB: 'bloompub',
  BLOOMD: 'bloomd',
};

// Simplified preset mappings
export const CONVERTIBLE_FORMATS = {
  video: ['avi', 'mov', 'mkv', 'flv', 'wmv'],
  audio: ['wav', 'flac', 'aac', 'ogg', 'm4a'],
  video_subtitle: ['srt'], // Only SRT to VTT conversion is supported
};

/**
 * Unified MIME type mappings — single source of truth.
 * Import these instead of defining inline maps in pipeline modules.
 */
export const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'text/html': 'html',
};

export const EXT_TO_MIME = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  pdf: 'application/pdf',
  html: 'text/html',
  zip: 'application/zip',
  vtt: 'text/vtt',
  epub: 'application/epub+zip',
  kpub: 'application/kpub+zip',
  h5p: 'application/zip',
  bloompub: 'application/zip',
  bloomd: 'application/zip',
};

// 200 MB — single source of truth (shared/constants.js re-exports from here)
export const MAX_FILE_SIZE = 209715200;

// Error codes — single source of truth (shared/constants.js re-exports from here)
export const fileErrors = {
  NO_STORAGE: 'NO_STORAGE',
  WRONG_TYPE: 'WRONG_TYPE',
  TOO_LARGE: 'TOO_LARGE',
  UPLOAD_FAILED: 'UPLOAD_FAILED',
  URL_EXPIRED: 'URL_EXPIRED',
  CHECKSUM_HASH_FAILED: 'CHECKSUM_HASH_FAILED',
  UNSUPPORTED_FORMAT: 'UNSUPPORTED_FORMAT',
};
