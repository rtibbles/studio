/**
 * File checksum utilities for the pipeline
 * Provides MD5 checksum calculation functionality
 */

import SparkMD5 from 'spark-md5';
import { TaskType } from '../workers/protocol.js';

const CHUNK_SIZE = 2097152; // 2MB chunks

/**
 * Calculate MD5 checksum of a file on the main thread.
 * @param {File} file - The file to calculate checksum for
 * @returns {Promise<string>} - Promise that resolves to MD5 checksum
 */
export function calculateChecksum(file) {
  return new Promise((resolve, reject) => {
    const slice = (file.slice || file.mozSlice || file.webkitSlice).bind(file);
    const fileReader = new FileReader();
    const spark = new SparkMD5.ArrayBuffer();
    let currentChunk = 0;
    const chunks = Math.ceil(file.size / CHUNK_SIZE);

    fileReader.onload = function (e) {
      spark.append(e.target.result);
      currentChunk++;

      if (currentChunk < chunks) {
        loadNext();
      } else {
        resolve(spark.end());
      }
    };

    fileReader.onerror = reject;

    function loadNext() {
      const start = currentChunk * CHUNK_SIZE;
      const end = start + CHUNK_SIZE >= file.size ? file.size : start + CHUNK_SIZE;
      fileReader.readAsArrayBuffer(slice(start, end));
    }

    loadNext();
  });
}

/**
 * Calculate MD5 checksum via Web Worker (zero-copy transfer).
 * Falls back to main-thread calculation if no delegate is provided.
 * @param {File} file - The file to calculate checksum for
 * @param {import('../workers/WorkerDelegate').default} [workerDelegate] - Worker delegate
 * @returns {Promise<string>} - Promise that resolves to MD5 checksum hex string
 */
export async function calculateChecksumViaWorker(file, workerDelegate) {
  if (!workerDelegate) {
    return calculateChecksum(file);
  }

  const buffer = await file.arrayBuffer();
  const result = await workerDelegate.execute(TaskType.CHECKSUM, { buffer }, [buffer]);
  return result.checksum;
}
