/**
 * Archive processing task for Web Worker
 * Handles ZIP decompression, internal media compression, and recompression.
 * Uses fflate for decompression; predictable ZIP creation is in archives-core.js.
 */

import { unzipSync } from 'fflate';
import { createPredictableZip, findCommonRoot, remapFiles } from '../../utils/archives-core.js';
import checksumTask from './checksum.js';

/**
 * Decompress a ZIP archive from an ArrayBuffer.
 * @param {ArrayBuffer} buffer - ZIP file data
 * @returns {Object.<string, Uint8Array>} File map
 */
export function decompressArchive(buffer) {
  return unzipSync(new Uint8Array(buffer));
}

/**
 * Recompress files into a predictable ZIP.
 * @param {Object.<string, Uint8Array>} files - File map
 * @returns {Uint8Array} ZIP data
 */
export function recompressArchive(files) {
  return createPredictableZip(files);
}

/**
 * Process an archive: decompress, optionally clean/remap, recompress, and checksum.
 *
 * @param {ArrayBuffer} buffer - ZIP file data
 * @param {Object} [options]
 * @param {string} [options.commonRoot] - If provided, remove this root from paths
 * @param {boolean} [options.removeCommonRoot] - Auto-detect and remove common root
 * @param {Function} [onProgress] - Progress callback
 * @returns {{ buffer: ArrayBuffer, checksum: string }}
 */
export default function processArchiveTask(buffer, options = {}, onProgress = null) {
  if (onProgress) onProgress(0.1);

  // 1. Decompress
  let files = decompressArchive(buffer);

  if (onProgress) onProgress(0.3);

  // 2. Clean: remove common root if requested
  if (options.removeCommonRoot) {
    const commonRoot = findCommonRoot(files);
    if (commonRoot) {
      files = remapFiles(files, commonRoot);
    }
  } else if (options.commonRoot) {
    files = remapFiles(files, options.commonRoot);
  }

  if (onProgress) onProgress(0.5);

  // 3. Recompress into predictable ZIP
  const zipData = recompressArchive(files);

  if (onProgress) onProgress(0.8);

  // 4. Checksum
  const checksum = checksumTask(zipData.buffer);

  if (onProgress) onProgress(1.0);

  return {
    buffer: zipData.buffer,
    checksum,
  };
}
