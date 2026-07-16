/**
 * Worker message protocol
 * Defines message types and error serialization for worker communication.
 */

import {
  ExpectedFileException,
  InvalidFileException,
  InvalidHTML5ZipException,
  UnreadableFileException,
} from '../pipeline/exceptions.js';

// Message types sent from main thread to worker
export const TaskType = {
  CHECKSUM: 'checksum',
  COMPRESS_VIDEO: 'compressVideo',
  COMPRESS_AUDIO: 'compressAudio',
  PROCESS_ARCHIVE: 'processArchive',
};

// Message types sent from worker to main thread
export const ResponseType = {
  PROGRESS: 'progress',
  RESULT: 'result',
  ERROR: 'error',
};

// Registry of serializable error classes
const ERROR_CLASSES = {
  InvalidHTML5ZipException,
  UnreadableFileException,
  InvalidFileException,
  ExpectedFileException,
};

/**
 * Serialize an Error into a plain object for postMessage.
 * @param {Error} error
 * @returns {{ name: string, message: string, isCustom: boolean }}
 */
export function serializeError(error) {
  return {
    name: error.name || 'Error',
    message: error.message || '',
    isCustom: error.name in ERROR_CLASSES,
  };
}

/**
 * Deserialize a plain object back into an Error instance.
 * Reconstructs the original exception class if it was a known pipeline exception.
 * @param {{ name: string, message: string, isCustom?: boolean }} serialized
 * @returns {Error}
 */
export function deserializeError(serialized) {
  if (serialized.isCustom && serialized.name in ERROR_CLASSES) {
    const ErrorClass = ERROR_CLASSES[serialized.name];
    return new ErrorClass(serialized.message);
  }
  const error = new Error(serialized.message);
  error.name = serialized.name;
  return error;
}
