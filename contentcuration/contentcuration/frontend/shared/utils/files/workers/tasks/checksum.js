/**
 * Checksum task for Web Worker
 * Computes MD5 hash of an ArrayBuffer using SparkMD5.
 */

import SparkMD5 from 'spark-md5';

const CHUNK_SIZE = 2097152; // 2MB chunks

/**
 * Calculate MD5 checksum of an ArrayBuffer.
 * Processes in chunks to avoid blocking for large buffers.
 * @param {ArrayBuffer} buffer - The data to hash
 * @returns {string} Hex-encoded MD5 hash
 */
export default function checksumTask(buffer) {
  const spark = new SparkMD5.ArrayBuffer();
  const uint8 = new Uint8Array(buffer);
  let offset = 0;

  while (offset < uint8.length) {
    const end = Math.min(offset + CHUNK_SIZE, uint8.length);
    spark.append(uint8.slice(offset, end).buffer);
    offset = end;
  }

  return spark.end();
}
