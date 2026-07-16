/**
 * Shared encoding utilities for the file pipeline.
 * Pure functions with no DOM dependencies — safe for both main thread and workers.
 */

/**
 * Convert a hex-encoded string to Base64.
 * Used for Content-MD5 headers in upload requests.
 * @param {string} hex - Hex-encoded string (e.g. MD5 hash)
 * @returns {string} Base64-encoded string
 */
export function hexToBase64(hex) {
  if (!hex) return '';
  const bytes = hex.match(/.{1,2}/g).map(byte => parseInt(byte, 16));
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}
