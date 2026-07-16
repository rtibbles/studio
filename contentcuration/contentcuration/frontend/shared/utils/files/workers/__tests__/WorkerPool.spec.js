import WorkerPool from '../WorkerPool.js';

function createMockWorker() {
  return {
    postMessage: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    terminate: jest.fn(),
  };
}

describe('WorkerPool', () => {
  let workerFactory;
  let createdWorkers;

  beforeEach(() => {
    createdWorkers = [];
    workerFactory = jest.fn(() => {
      const worker = createMockWorker();
      createdWorkers.push(worker);
      return worker;
    });
  });

  describe('constructor', () => {
    it('should respect maxWorkers option', () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 3 });
      expect(pool.maxWorkers).toBe(3);
    });

    it('should start with zero workers', () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });
      expect(pool.size).toBe(0);
      expect(pool.activeCount).toBe(0);
    });
  });

  describe('acquire', () => {
    it('should create a worker lazily on first acquire', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });
      expect(workerFactory).not.toHaveBeenCalled();

      const worker = await pool.acquire();
      expect(workerFactory).toHaveBeenCalledTimes(1);
      expect(worker).toBe(createdWorkers[0]);
      expect(pool.activeCount).toBe(1);
    });

    it('should create workers up to maxWorkers', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });

      const w1 = await pool.acquire();
      const w2 = await pool.acquire();

      expect(workerFactory).toHaveBeenCalledTimes(2);
      expect(w1).not.toBe(w2);
      expect(pool.size).toBe(2);
      expect(pool.activeCount).toBe(2);
    });

    it('should queue when all workers are busy', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      const w1 = await pool.acquire();
      expect(pool.activeCount).toBe(1);

      // This acquire should queue since maxWorkers = 1
      let resolved = false;
      const acquirePromise = pool.acquire().then(w => {
        resolved = true;
        return w;
      });

      // Should not have resolved yet
      await Promise.resolve(); // flush microtasks
      expect(resolved).toBe(false);
      expect(pool.queueLength).toBe(1);

      // Release the first worker
      pool.release(w1);

      const w2 = await acquirePromise;
      expect(resolved).toBe(true);
      expect(w2).toBe(w1); // Same worker recycled
      expect(pool.queueLength).toBe(0);
    });

    it('should return idle worker instead of creating new one', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });

      const w1 = await pool.acquire();
      pool.release(w1);

      // Should reuse the idle worker, not create a new one
      const w2 = await pool.acquire();
      expect(w2).toBe(w1);
      expect(workerFactory).toHaveBeenCalledTimes(1); // Only created once
    });

    it('should reject after terminate', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });
      pool.terminate();

      await expect(pool.acquire()).rejects.toThrow('terminated');
    });
  });

  describe('release', () => {
    it('should return worker to idle pool', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });

      const w1 = await pool.acquire();
      expect(pool.activeCount).toBe(1);

      pool.release(w1);
      expect(pool.activeCount).toBe(0);
      expect(pool.size).toBe(1); // Still in pool as idle
    });

    it('should give worker to queued acquire when released', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      const w1 = await pool.acquire();

      const acquirePromise = pool.acquire();
      expect(pool.queueLength).toBe(1);

      pool.release(w1);
      const w2 = await acquirePromise;

      expect(w2).toBe(w1);
      expect(pool.queueLength).toBe(0);
      expect(pool.activeCount).toBe(1);
    });
  });

  describe('terminate', () => {
    it('should terminate all idle workers', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });

      const w1 = await pool.acquire();
      const w2 = await pool.acquire();
      pool.release(w1);
      pool.release(w2);

      pool.terminate();

      expect(w1.terminate).toHaveBeenCalled();
      expect(w2.terminate).toHaveBeenCalled();
      expect(pool.size).toBe(0);
    });

    it('should terminate all active workers', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 2 });

      const w1 = await pool.acquire();
      const w2 = await pool.acquire();

      pool.terminate();

      expect(w1.terminate).toHaveBeenCalled();
      expect(w2.terminate).toHaveBeenCalled();
    });

    it('should clear the queue', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      await pool.acquire();
      pool.acquire().catch(() => {}); // queued
      pool.acquire().catch(() => {}); // queued

      expect(pool.queueLength).toBe(2);

      pool.terminate();
      expect(pool.queueLength).toBe(0);
    });

    it('should reject queued acquire() promises on terminate', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      await pool.acquire();
      const p1 = pool.acquire();
      const p2 = pool.acquire();

      expect(pool.queueLength).toBe(2);

      pool.terminate();

      await expect(p1).rejects.toThrow('terminated');
      await expect(p2).rejects.toThrow('terminated');
    });

    it('should be safe to call release after terminate', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });
      const w1 = await pool.acquire();

      pool.terminate();

      // Should not throw
      expect(() => pool.release(w1)).not.toThrow();
    });
  });

  describe('acquire timeout', () => {
    it('should reject after timeout when all workers are busy', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      await pool.acquire(); // Take the only worker

      await expect(pool.acquire({ timeout: 50 })).rejects.toThrow('timed out');
    });

    it('should resolve before timeout if worker released in time', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      const w1 = await pool.acquire();

      const acquirePromise = pool.acquire({ timeout: 500 });

      // Release quickly
      pool.release(w1);

      const w2 = await acquirePromise;
      expect(w2).toBe(w1);
    });

    it('should have no timeout by default (backwards compatible)', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      const w1 = await pool.acquire();

      // This acquire should queue without timeout
      let resolved = false;
      const acquirePromise = pool.acquire().then(w => {
        resolved = true;
        return w;
      });

      // Wait a bit — should still be queued
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(resolved).toBe(false);

      pool.release(w1);
      await acquirePromise;
      expect(resolved).toBe(true);
    });

    it('should clear timeout on resolution', async () => {
      jest.useFakeTimers();
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      const w1 = await pool.acquire();

      const acquirePromise = pool.acquire({ timeout: 1000 });

      // Release before timeout fires
      pool.release(w1);

      const w2 = await acquirePromise;
      expect(w2).toBe(w1);

      // Advance timers past the timeout — should NOT reject
      jest.advanceTimersByTime(2000);

      jest.useRealTimers();
    });
  });

  describe('concurrent operations', () => {
    it('should handle multiple queued acquires in order', async () => {
      const pool = new WorkerPool(workerFactory, { maxWorkers: 1 });

      const w1 = await pool.acquire();

      const order = [];
      const p1 = pool.acquire().then(w => {
        order.push(1);
        return w;
      });
      const p2 = pool.acquire().then(w => {
        order.push(2);
        return w;
      });

      expect(pool.queueLength).toBe(2);

      pool.release(w1);
      const w2 = await p1;
      expect(order).toEqual([1]);

      pool.release(w2);
      await p2;
      expect(order).toEqual([1, 2]);
    });
  });
});
