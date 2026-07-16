/**
 * Core archive utilities — pure functions with no DOM or JSZip dependencies.
 * Safe for use in both main thread and Web Workers.
 *
 * Uses TextEncoder for UTF-8 filename support (fix #10).
 */

import { deflateRaw } from 'pako';
import crc32 from 'crc-32';

// Helper to write uint32 to a Uint8Array at specified offset
export function writeUInt32LE(array, value, offset) {
  array[offset] = value & 0xff;
  array[offset + 1] = (value >> 8) & 0xff;
  array[offset + 2] = (value >> 16) & 0xff;
  array[offset + 3] = (value >> 24) & 0xff;
}

// Helper to write uint16 to a Uint8Array at specified offset
export function writeUInt16LE(array, value, offset) {
  array[offset] = value & 0xff;
  array[offset + 1] = (value >> 8) & 0xff;
}

export function calculateCrc32(data) {
  return crc32.buf(data) >>> 0;
}

/**
 * Creates a local file header matching Python's zipfile implementation.
 * Uses TextEncoder for proper UTF-8 filename encoding and sets the
 * general purpose bit flag 11 (Language encoding flag / UTF-8).
 */
export function createLocalFileHeader(
  filename,
  compressedSize,
  uncompressedSize,
  fileCrc32,
  extraFieldLength = 0,
) {
  const filenameBytes = new TextEncoder().encode(filename);
  const filenameLength = filenameBytes.length;

  const EXTRACT_VERSION = 20;
  const FLAGS = 0x0800; // Bit 11: UTF-8 encoding
  const COMPRESSION = 8;

  const TIME = 0x3b80;
  const DATE = 0x4755;

  const header = new Uint8Array(30);

  writeUInt32LE(header, 0x04034b50, 0);
  header[4] = EXTRACT_VERSION;
  header[5] = 0;
  writeUInt16LE(header, FLAGS, 6);
  writeUInt16LE(header, COMPRESSION, 8);
  writeUInt16LE(header, TIME, 10);
  writeUInt16LE(header, DATE, 12);
  writeUInt32LE(header, fileCrc32, 14);
  writeUInt32LE(header, compressedSize, 18);
  writeUInt32LE(header, uncompressedSize, 22);
  writeUInt16LE(header, filenameLength, 26);
  writeUInt16LE(header, extraFieldLength, 28);

  const result = new Uint8Array(header.length + filenameLength + extraFieldLength);
  result.set(header);
  result.set(filenameBytes, header.length);

  return result;
}

/**
 * Creates a central directory entry matching Python's zipfile implementation.
 * Uses TextEncoder for proper UTF-8 filename encoding and sets the
 * general purpose bit flag 11 (Language encoding flag / UTF-8).
 */
export function createCentralDirectoryEntry(
  filename,
  compressedSize,
  uncompressedSize,
  headerOffset,
  fileCrc32,
) {
  const filenameBytes = new TextEncoder().encode(filename);
  const filenameLength = filenameBytes.length;

  const CREATE_VERSION = 20;
  const CREATE_SYSTEM = 0;
  const EXTRACT_VERSION = 20;
  const FLAG_BITS = 0x0800; // Bit 11: UTF-8 encoding
  const COMPRESSION = 8;
  const DISK_NUMBER = 0;
  const INTERNAL_ATTRS = 0;
  const EXTERNAL_ATTRS = 0o600 << 16;

  const TIME = 0x3b80;
  const DATE = 0x4755;

  const entry = new Uint8Array(46);

  writeUInt32LE(entry, 0x02014b50, 0);
  entry[4] = CREATE_VERSION;
  entry[5] = CREATE_SYSTEM;
  entry[6] = EXTRACT_VERSION;
  entry[7] = 0;

  writeUInt16LE(entry, FLAG_BITS, 8);
  writeUInt16LE(entry, COMPRESSION, 10);
  writeUInt16LE(entry, TIME, 12);
  writeUInt16LE(entry, DATE, 14);
  writeUInt32LE(entry, fileCrc32, 16);
  writeUInt32LE(entry, compressedSize, 20);
  writeUInt32LE(entry, uncompressedSize, 24);
  writeUInt16LE(entry, filenameLength, 28);
  writeUInt16LE(entry, 0, 30);
  writeUInt16LE(entry, 0, 32);
  writeUInt16LE(entry, DISK_NUMBER, 34);
  writeUInt16LE(entry, INTERNAL_ATTRS, 36);
  writeUInt32LE(entry, EXTERNAL_ATTRS, 38);
  writeUInt32LE(entry, headerOffset, 42);

  const result = new Uint8Array(entry.length + filenameBytes.length);
  result.set(entry);
  result.set(filenameBytes, entry.length);
  return result;
}

// Creates end of central directory record matching Python's implementation
export function createEndOfCentralDirectory(entryCount, centralDirSize, centralDirOffset) {
  const eocdr = new Uint8Array(22);

  const DISK_NUM = 0;
  const CD_DISK_NUM = 0;
  const COMMENT_LENGTH = 0;

  writeUInt32LE(eocdr, 0x06054b50, 0);
  writeUInt16LE(eocdr, DISK_NUM, 4);
  writeUInt16LE(eocdr, CD_DISK_NUM, 6);
  writeUInt16LE(eocdr, entryCount, 8);
  writeUInt16LE(eocdr, entryCount, 10);
  writeUInt32LE(eocdr, centralDirSize, 12);
  writeUInt32LE(eocdr, centralDirOffset, 16);
  writeUInt16LE(eocdr, COMMENT_LENGTH, 20);

  return eocdr;
}

/**
 * Creates a predictable ZIP file from the given files.
 * Synchronous — takes a map of {path: Uint8Array|string}.
 * @param {Object.<string, string|Uint8Array>} files - File paths to contents mapping
 * @returns {Uint8Array} ZIP file data
 */
export function createPredictableZip(files) {
  const sortedPaths = Object.keys(files).sort();
  const entries = [];
  let offset = 0;
  const centralDir = [];
  let centralDirSize = 0;

  for (const path of sortedPaths) {
    const content = files[path];
    const rawData =
      typeof content === 'string'
        ? new TextEncoder().encode(content)
        : content instanceof Uint8Array
          ? content
          : new Uint8Array(content);

    const compressed = deflateRaw(rawData, {
      level: 6,
      windowBits: -15,
      memLevel: 8,
      strategy: 0,
    });

    const filenameCleaned = path.replace(/\\/g, '/');
    const checksum = calculateCrc32(rawData);

    const header = createLocalFileHeader(
      filenameCleaned,
      compressed.length,
      rawData.length,
      checksum,
    );

    const entry = {
      header,
      compressed: new Uint8Array(compressed),
      path: filenameCleaned,
      crc32: checksum,
      compressedSize: compressed.length,
      uncompressedSize: rawData.length,
      offset,
    };

    entries.push(entry);

    const dirEntry = createCentralDirectoryEntry(
      entry.path,
      entry.compressedSize,
      entry.uncompressedSize,
      entry.offset,
      entry.crc32,
    );
    centralDir.push(dirEntry);
    centralDirSize += dirEntry.length;

    offset += header.length + compressed.length;
  }

  const endOfCentralDir = createEndOfCentralDirectory(entries.length, centralDirSize, offset);

  let totalSize = 0;
  for (const entry of entries) totalSize += entry.header.length + entry.compressed.length;
  for (const dir of centralDir) totalSize += dir.length;
  totalSize += endOfCentralDir.length;

  const result = new Uint8Array(totalSize);
  let pos = 0;
  for (const entry of entries) {
    result.set(entry.header, pos);
    pos += entry.header.length;
    result.set(entry.compressed, pos);
    pos += entry.compressed.length;
  }
  for (const dir of centralDir) {
    result.set(dir, pos);
    pos += dir.length;
  }
  result.set(endOfCentralDir, pos);
  return result;
}

/**
 * Finds the common root directory in a file structure.
 * @param {Object} files - Object with file paths as keys
 * @returns {string} Common root path or empty string if none
 */
export function findCommonRoot(files) {
  const paths = Object.keys(files)
    // Skip directory-only entries (trailing slash with no filename)
    .filter(path => !path.endsWith('/'))
    .map(path => path.split('/').slice(0, -1));

  if (paths.length === 0) {
    return '';
  }

  if (paths.length === 1) {
    return paths[0].join('/');
  }

  const firstPath = paths[0];
  const commonParts = [];
  let index = 0;

  while (index < firstPath.length) {
    const part = firstPath[index];

    for (const path of paths.slice(1)) {
      if (index >= path.length || path[index] !== part) {
        return commonParts.join('/');
      }
    }

    commonParts.push(part);
    index++;
  }
  return commonParts.join('/');
}

/**
 * Creates a new files object with common root directory removed.
 * Synchronous, pure version — no JSZip .async() handling.
 * @param {Object} files - Object with file paths as keys and Uint8Array values
 * @param {string} commonRoot - Common root path to remove
 * @returns {Object} New files object with paths remapped
 */
export function remapFiles(files, commonRoot) {
  const cleanedFiles = {};
  const prefix = commonRoot === '' ? '' : commonRoot + '/';
  const prefixLength = prefix.length;

  for (const [path, data] of Object.entries(files)) {
    // Skip directory-only entries
    if (path.endsWith('/')) continue;
    const newPath = path.slice(prefixLength);
    if (newPath) {
      cleanedFiles[newPath] = data;
    }
  }

  return cleanedFiles;
}
