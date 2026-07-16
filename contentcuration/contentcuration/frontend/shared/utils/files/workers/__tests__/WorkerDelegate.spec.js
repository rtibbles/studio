import WorkerDelegate, { _resetIdCounter } from '../WorkerDelegate.js';
import { TaskType, ResponseType } from '../protocol.js';

function createMockWorker() {
  const listeners = {};
  return {
    postMessage: jest.fn(),
    addEventListener: jest.fn((event, fn) => {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(fn);
    }),
    removeEventListener: jest.fn((event, fn) => {
      if (listeners[event]) {
        listeners[event] = listeners[event].filter(f => f !== fn);
      }
    }),
    terminate: jest.fn(),
    // Test helper: simulate receiving a message
    _emit(data) {
      const event = { data };
      (listeners['message'] || []).forEach(fn => fn(event));
    },
    // Test helper: simulate a worker error event
    _emitError(error) {
      (listeners['error'] || []).forEach(fn => fn(error));
    },
  };
}

function createMockPool(worker) {
  return {
    acquire: jest.fn(() => Promise.resolve(worker)),
    release: jest.fn(),
  };
}

// Helper: flush microtasks so that the async acquire() in execute() resolves
// and the postMessage/addEventListener calls actually happen
function flushMicrotasks() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

describe('WorkerDelegate', () => {
  let mockWorker;
  let mockPool;
  let delegate;

  beforeEach(() => {
    _resetIdCounter();
    mockWorker = createMockWorker();
    mockPool = createMockPool(mockWorker);
    delegate = new WorkerDelegate(mockPool);
  });

  describe('execute', () => {
    it('should send correctly structured message with transfer list', async () => {
      const buffer = new ArrayBuffer(8);
      const payload = { buffer, filename: 'test.mp4' };

      const resultPromise = delegate.execute(TaskType.CHECKSUM, payload, [buffer]);

      await flushMicrotasks();

      // Check the postMessage call
      expect(mockWorker.postMessage).toHaveBeenCalledTimes(1);
      const [msg, transfers] = mockWorker.postMessage.mock.calls[0];
      expect(msg.id).toBe('task_1');
      expect(msg.type).toBe(TaskType.CHECKSUM);
      expect(msg.payload).toBe(payload);
      expect(transfers).toEqual([buffer]);

      // Complete the task
      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.RESULT,
        payload: { checksum: 'abc123' },
      });

      const result = await resultPromise;
      expect(result).toEqual({ checksum: 'abc123' });
    });

    it('should resolve promise on result message', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, { data: 'test' });

      await flushMicrotasks();

      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.RESULT,
        payload: { hash: 'deadbeef' },
      });

      await expect(resultPromise).resolves.toEqual({ hash: 'deadbeef' });
    });

    it('should reject promise with deserialized error on error message', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, { data: 'test' });

      await flushMicrotasks();

      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.ERROR,
        error: {
          name: 'InvalidFileException',
          message: 'bad file',
          isCustom: true,
        },
      });

      await expect(resultPromise).rejects.toThrow('bad file');
    });

    it('should reconstruct custom error classes', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, { data: 'test' });

      await flushMicrotasks();

      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.ERROR,
        error: {
          name: 'InvalidFileException',
          message: 'bad file',
          isCustom: true,
        },
      });

      try {
        await resultPromise;
      } catch (error) {
        expect(error.name).toBe('InvalidFileException');
      }
    });

    it('should call onProgress callback on progress messages', async () => {
      const onProgress = jest.fn();

      const resultPromise = delegate.execute(TaskType.COMPRESS_VIDEO, { data: 'test' }, [], {
        onProgress,
      });

      await flushMicrotasks();

      // Send progress messages
      mockWorker._emit({ id: 'task_1', type: ResponseType.PROGRESS, progress: 0.25 });
      mockWorker._emit({ id: 'task_1', type: ResponseType.PROGRESS, progress: 0.5 });
      mockWorker._emit({ id: 'task_1', type: ResponseType.PROGRESS, progress: 0.75 });

      expect(onProgress).toHaveBeenCalledTimes(3);
      expect(onProgress).toHaveBeenCalledWith(0.25);
      expect(onProgress).toHaveBeenCalledWith(0.5);
      expect(onProgress).toHaveBeenCalledWith(0.75);

      // Complete the task
      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.RESULT,
        payload: { done: true },
      });

      await resultPromise;
    });

    it('should generate unique IDs for concurrent tasks', async () => {
      // Create two separate workers for concurrent tasks
      const worker2 = createMockWorker();
      let acquireCount = 0;
      mockPool.acquire = jest.fn(() => {
        acquireCount++;
        return Promise.resolve(acquireCount === 1 ? mockWorker : worker2);
      });

      const p1 = delegate.execute(TaskType.CHECKSUM, { file: 'a.mp4' });
      const p2 = delegate.execute(TaskType.CHECKSUM, { file: 'b.mp4' });

      await flushMicrotasks();

      const id1 = mockWorker.postMessage.mock.calls[0][0].id;
      const id2 = worker2.postMessage.mock.calls[0][0].id;

      expect(id1).not.toBe(id2);
      expect(id1).toBe('task_1');
      expect(id2).toBe('task_2');

      // Complete both
      mockWorker._emit({ id: id1, type: ResponseType.RESULT, payload: { r: 1 } });
      worker2._emit({ id: id2, type: ResponseType.RESULT, payload: { r: 2 } });

      await expect(p1).resolves.toEqual({ r: 1 });
      await expect(p2).resolves.toEqual({ r: 2 });
    });

    it('should release worker back to pool on completion', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, {});

      await flushMicrotasks();

      expect(mockPool.release).not.toHaveBeenCalled();

      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.RESULT,
        payload: {},
      });

      await resultPromise;
      expect(mockPool.release).toHaveBeenCalledWith(mockWorker);
    });

    it('should release worker back to pool on error', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, {});

      await flushMicrotasks();

      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.ERROR,
        error: { name: 'Error', message: 'fail', isCustom: false },
      });

      await expect(resultPromise).rejects.toThrow('fail');
      expect(mockPool.release).toHaveBeenCalledWith(mockWorker);
    });

    it('should remove message listener on completion', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, {});

      await flushMicrotasks();

      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.RESULT,
        payload: {},
      });

      await resultPromise;
      expect(mockWorker.removeEventListener).toHaveBeenCalledWith('message', expect.any(Function));
    });

    it('should reject promise on worker error event', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, {});

      await flushMicrotasks();

      const workerError = new ErrorEvent('error', { message: 'Worker crashed' });
      mockWorker._emitError(workerError);

      await expect(resultPromise).rejects.toBeTruthy();
    });

    it('should release worker back to pool on worker error event', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, {});

      await flushMicrotasks();

      mockWorker._emitError(new ErrorEvent('error', { message: 'Worker crashed' }));

      try {
        await resultPromise;
      } catch (e) {
        /* expected */
      }
      expect(mockPool.release).toHaveBeenCalledWith(mockWorker);
    });

    it('should remove both message and error listeners on completion', async () => {
      const resultPromise = delegate.execute(TaskType.CHECKSUM, {});

      await flushMicrotasks();

      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.RESULT,
        payload: {},
      });

      await resultPromise;
      expect(mockWorker.removeEventListener).toHaveBeenCalledWith('message', expect.any(Function));
      expect(mockWorker.removeEventListener).toHaveBeenCalledWith('error', expect.any(Function));
    });

    it('should reject and release worker if postMessage throws', async () => {
      mockWorker.postMessage.mockImplementation(() => {
        throw new DOMException('Buffer already detached');
      });

      const resultPromise = delegate.execute(TaskType.CHECKSUM, { data: 'test' });

      await expect(resultPromise).rejects.toThrow('Buffer already detached');
      expect(mockPool.release).toHaveBeenCalledWith(mockWorker);
    });

    it('should ignore messages with different task IDs', async () => {
      const onProgress = jest.fn();
      const resultPromise = delegate.execute(TaskType.CHECKSUM, {}, [], { onProgress });

      await flushMicrotasks();

      // Send a message with a different ID
      mockWorker._emit({
        id: 'task_999',
        type: ResponseType.PROGRESS,
        progress: 0.5,
      });

      expect(onProgress).not.toHaveBeenCalled();

      // Now send the correct completion
      mockWorker._emit({
        id: 'task_1',
        type: ResponseType.RESULT,
        payload: {},
      });

      await resultPromise;
    });
  });
});
