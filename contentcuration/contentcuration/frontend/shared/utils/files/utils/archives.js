/**
 * Archive processing utilities for the file pipeline.
 * JSZip-dependent functions live here; pure functions are in archives-core.js.
 */

import JSZip from 'jszip';
import { InvalidHTML5ZipException, UnreadableFileException } from '../pipeline/exceptions.js';

// Import findCommonRoot for use in this module
import { findCommonRoot as _findCommonRoot } from './archives-core.js';

// Re-export pure functions from archives-core for backward compatibility
export { createPredictableZip, findCommonRoot } from './archives-core.js';

/**
 * Finds the first HTML file in a zip file, prioritizing index.html
 * @param {File} file - The zip file to analyze
 * @returns {Promise<string|null>} - Path to the HTML file or null if none found
 */
export async function findFirstHtml(file) {
  const zip = new JSZip();

  const zipContent = await zip.loadAsync(file);
  const files = zipContent.files;
  const htmlFiles = Object.keys(files).filter(path => path.toLowerCase().endsWith('.html'));

  if (htmlFiles.length === 0) {
    return null;
  }

  const commonRoot = _findCommonRoot(files);
  const rootPrefix = commonRoot ? commonRoot + '/' : '';

  const normalizedPaths = htmlFiles.map(path => ({
    original: path,
    normalized: commonRoot ? path.slice(rootPrefix.length) : path,
  }));

  const rootIndex = normalizedPaths.find(p => p.normalized === 'index.html');
  if (rootIndex) {
    return rootIndex.original;
  }

  const indexFile = normalizedPaths.find(p => p.normalized.split('/').pop() === 'index.html');
  if (indexFile) {
    return indexFile.original;
  }

  return normalizedPaths.sort((a, b) => {
    const depthA = a.normalized.split('/').length;
    const depthB = b.normalized.split('/').length;
    if (depthA !== depthB) {
      return depthA - depthB;
    }
    return a.normalized.length - b.normalized.length;
  })[0].original;
}

/**
 * Creates a new files object with common root directory removed.
 * Async version that handles JSZip file objects with .async() method.
 * @param {Object} files - Object with file paths as keys
 * @param {string} commonRoot - Common root path to remove
 * @returns {Promise<Object>} New files object with paths remapped
 */
export async function remapFiles(files, commonRoot) {
  const cleanedFiles = {};
  const prefix = commonRoot === '' ? '' : commonRoot + '/';
  const prefixLength = prefix.length;

  for (const [path, file] of Object.entries(files)) {
    if (path.endsWith('/')) continue; // skip directories
    const newPath = path.slice(prefixLength);
    if (!newPath) continue; // skip empty paths
    cleanedFiles[newPath] = file.async ? await file.async('uint8array') : file;
  }

  return cleanedFiles;
}

/**
 * Validates an HTML5 zip file by checking for index.html
 * @param {File} file - The zip file to validate
 * @throws {InvalidHTML5ZipException} If no HTML entry point is found
 * @throws {UnreadableFileException} If the file cannot be read
 */
export async function validateHTML5Zip(file) {
  try {
    const entryPoint = await findFirstHtml(file);
    if (!entryPoint) {
      throw new InvalidHTML5ZipException(
        `HTML5 ZIP file ${file.name} does not contain an index.html entry point`,
      );
    }
  } catch (error) {
    if (error instanceof InvalidHTML5ZipException) {
      throw error;
    }
    throw new UnreadableFileException(
      `Failed to read HTML5 ZIP file ${file.name}: ${error.message}`,
    );
  }
}
