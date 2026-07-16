/**
 * WorkerDelegate - Main-thread task executor that dispatches work to Web Workers.
 *
 * Acquires a worker from the pool, sends a structured message, listens for
 * progress/result/error responses, and releases the worker when done.
 */

import { ResponseType, deserializeError } from './protocol.js';

let _nextId = 1;

function generateId() {
  return `task_${_nextId++}`;
}

// Exported for testing - allows resetting the ID counter
export function _resetIdCounter() {
  _nextId = 1;
}

export default class WorkerDelegate {
  /**
   * @param {import('./WorkerPool').default} pool - Worker pool to acquire workers from
   */
  constructor(pool) {
    this._pool = pool;
  }

  /**
   * Execute a task in a Web Worker.
   *
   * @param {string} taskType - Task type identifier (from TaskType constants)
   * @param {Object} payload - Data to send to the worker
   * @param {ArrayBuffer[]} [transferList] - Transferable objects (e.g., ArrayBuffers)
   * @param {Object} [options]
   * @param {Function} [options.onProgress] - Called with progress value (0-1) during execution
   * @returns {Promise<*>} - Resolves with the task result payload
   */
  async execute(taskType, payload, transferList = [], { onProgress } = {}) {
    const id = generateId();
    const worker = await this._pool.acquire();

    return new Promise((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', handler);
        worker.removeEventListener('error', errorHandler);
        this._pool.release(worker);
      };

      const handler = event => {
        const msg = event.data;

        // Only handle messages for this task
        if (msg.id !== id) {
          return;
        }

        if (msg.type === ResponseType.PROGRESS) {
          if (onProgress) {
            onProgress(msg.progress);
          }
          return;
        }

        if (msg.type === ResponseType.RESULT) {
          cleanup();
          resolve(msg.payload);
          return;
        }

        if (msg.type === ResponseType.ERROR) {
          cleanup();
          reject(deserializeError(msg.error));
          return;
        }
      };

      const errorHandler = error => {
        cleanup();
        reject(error);
      };

      worker.addEventListener('message', handler);
      worker.addEventListener('error', errorHandler);

      try {
        const message = { id, type: taskType, payload };
        worker.postMessage(message, transferList);
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  }
}
