/**
 * WorkerPool - Manages a pool of reusable Web Workers.
 *
 * Workers are spawned lazily up to maxWorkers and reused via acquire/release.
 * When all workers are busy, acquire() queues and resolves when one is released.
 */

export default class WorkerPool {
  /**
   * @param {Function} workerFactory - Factory function that returns a new Worker instance
   * @param {Object} [options]
   * @param {number} [options.maxWorkers] - Maximum number of concurrent workers
   */
  constructor(workerFactory, { maxWorkers } = {}) {
    this._workerFactory = workerFactory;
    this._maxWorkers = maxWorkers || Math.min(navigator.hardwareConcurrency || 2, 4);
    this._idle = []; // Workers available for use
    this._active = new Set(); // Workers currently in use
    this._queue = []; // Pending acquire() callbacks
    this._terminated = false;
  }

  get maxWorkers() {
    return this._maxWorkers;
  }

  get size() {
    return this._idle.length + this._active.size;
  }

  get activeCount() {
    return this._active.size;
  }

  get queueLength() {
    return this._queue.length;
  }

  /**
   * Acquire a worker from the pool.
   * Returns immediately if one is idle, spawns a new one if under the limit,
   * or queues until one becomes available.
   * @param {Object} [options]
   * @param {number} [options.timeout] - Optional timeout in ms; rejects if none available in time
   * @returns {Promise<Worker>}
   */
  acquire({ timeout } = {}) {
    if (this._terminated) {
      return Promise.reject(new Error('WorkerPool has been terminated'));
    }

    // Return an idle worker if available
    if (this._idle.length > 0) {
      const worker = this._idle.pop();
      this._active.add(worker);
      return Promise.resolve(worker);
    }

    // Spawn a new worker if under the limit
    if (this.size < this._maxWorkers) {
      const worker = this._workerFactory();
      this._active.add(worker);
      return Promise.resolve(worker);
    }

    // Queue until a worker is released
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject, timeoutId: null };

      if (timeout != null && timeout > 0) {
        entry.timeoutId = setTimeout(() => {
          const idx = this._queue.indexOf(entry);
          if (idx !== -1) {
            this._queue.splice(idx, 1);
          }
          reject(new Error('WorkerPool acquire timed out'));
        }, timeout);
      }

      this._queue.push(entry);
    });
  }

  /**
   * Release a worker back to the pool.
   * If there are queued acquire() calls, the worker is given to the next in line.
   * @param {Worker} worker
   */
  release(worker) {
    if (this._terminated) {
      return;
    }

    this._active.delete(worker);

    if (this._queue.length > 0) {
      // Give the worker to the next queued request
      const entry = this._queue.shift();
      if (entry.timeoutId) {
        clearTimeout(entry.timeoutId);
      }
      this._active.add(worker);
      entry.resolve(worker);
    } else {
      this._idle.push(worker);
    }
  }

  /**
   * Terminate all workers and reject any queued requests.
   */
  terminate() {
    this._terminated = true;

    for (const worker of this._idle) {
      worker.terminate();
    }
    for (const worker of this._active) {
      worker.terminate();
    }

    this._idle = [];
    this._active.clear();
    for (const entry of this._queue) {
      if (entry.timeoutId) {
        clearTimeout(entry.timeoutId);
      }
      entry.reject(new Error('WorkerPool has been terminated'));
    }
    this._queue = [];
  }
}
