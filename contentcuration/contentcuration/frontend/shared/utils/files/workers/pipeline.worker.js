/**
 * Pipeline Web Worker
 * Handles CPU-intensive file processing tasks off the main thread.
 * Dispatches incoming messages to task-specific handlers.
 */

import { ResponseType, serializeError } from './protocol.js';
import checksumTask from './tasks/checksum.js';
import compressVideoTask from './tasks/video.js';
import compressAudioTask from './tasks/audio.js';
import processArchiveTask from './tasks/archive.js';

/**
 * Task handler registry.
 * Each handler receives (payload, postProgress) and returns a result.
 */
const taskHandlers = {
  checksum({ buffer }) {
    return { checksum: checksumTask(buffer) };
  },

  async compressVideo({ buffer, filename, mimeType, settings }, postProgress) {
    return compressVideoTask(buffer, filename, mimeType, settings, postProgress);
  },

  async compressAudio({ buffer, filename, mimeType, settings }, postProgress) {
    return compressAudioTask(buffer, filename, mimeType, settings, postProgress);
  },

  processArchive({ buffer, options }, postProgress) {
    return processArchiveTask(buffer, options, postProgress);
  },
};

self.onmessage = async function (e) {
  const { id, type, payload } = e.data;

  const postProgress = progress => {
    self.postMessage({ id, type: ResponseType.PROGRESS, progress });
  };

  const handler = taskHandlers[type];
  if (!handler) {
    self.postMessage({
      id,
      type: ResponseType.ERROR,
      error: serializeError(new Error(`Unknown task type: ${type}`)),
    });
    return;
  }

  try {
    const result = await handler(payload, postProgress);

    // Build transfer list for any ArrayBuffers in the result
    const transferList = [];
    if (result && result.buffer instanceof ArrayBuffer) {
      transferList.push(result.buffer);
    }

    self.postMessage({ id, type: ResponseType.RESULT, payload: result }, transferList);
  } catch (error) {
    self.postMessage({
      id,
      type: ResponseType.ERROR,
      error: serializeError(error),
    });
  }
};
