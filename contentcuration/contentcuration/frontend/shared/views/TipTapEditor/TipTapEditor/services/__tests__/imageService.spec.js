import { fileErrors } from 'shared/constants';

const mockExecute = jest.fn();
const mockTerminate = jest.fn();

jest.mock('shared/utils/files/pipeline/index.js', () => {
  function FilePipeline() {
    this.execute = mockExecute;
    this.terminate = mockTerminate;
  }
  return { FilePipeline };
});

jest.mock('shared/vuex/file/utils', () => ({
  storageUrl: jest.fn(() => 'http://test/storage/url'),
}));

describe('imageService lazy initialization', () => {
  it('does NOT create FilePipeline at import time', () => {
    let constructorCallCount = 0;
    jest.isolateModules(() => {
      jest.doMock('shared/utils/files/pipeline/index.js', () => {
        function FP() {
          constructorCallCount++;
          this.execute = jest.fn();
          this.terminate = jest.fn();
        }
        return { FilePipeline: FP };
      });
      require('../imageService');
    });
    expect(constructorCallCount).toBe(0);
  });
});

describe('EditorImageProcessor.processFile', () => {
  // Import after mock setup — the singleton pipeline will be lazily created
  // eslint-disable-next-line global-require
  const EditorImageProcessor = require('../imageService').default;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should throw storage error when pipeline rejects with NO_STORAGE', async () => {
    mockExecute.mockRejectedValue(new Error(fileErrors.NO_STORAGE));

    const file = new File(['data'], 'test.png', { type: 'image/png' });

    await expect(EditorImageProcessor.processFile(file)).rejects.toThrow(
      'Not enough storage space available',
    );
  });

  it('should throw checksum error when pipeline rejects with CHECKSUM_HASH_FAILED', async () => {
    mockExecute.mockRejectedValue(new Error(fileErrors.CHECKSUM_HASH_FAILED));

    const file = new File(['data'], 'test.png', { type: 'image/png' });

    await expect(EditorImageProcessor.processFile(file)).rejects.toThrow(
      'Failed to process file checksum',
    );
  });
});

describe('pipeline lifecycle', () => {
  // eslint-disable-next-line global-require
  const { destroyPipeline } = require('../imageService');

  function successfulResult() {
    return [
      {
        file: new File(['x'], 'out.png', { type: 'image/png' }),
        checksum: 'abc',
        serverFileData: { id: 's1' },
        toDict() {
          return { file_format: 'png' };
        },
      },
    ];
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    // Clean up any lingering pipeline
    destroyPipeline();
  });

  it('terminates the singleton pipeline', async () => {
    mockExecute.mockResolvedValue(successfulResult());
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await require('../imageService').default.processFile(file);

    destroyPipeline();
    expect(mockTerminate).toHaveBeenCalled();
  });

  it('is safe to call when no pipeline exists', () => {
    destroyPipeline();
  });

  it('auto-terminates pipeline after idle timeout', async () => {
    mockExecute.mockResolvedValue(successfulResult());
    const file = new File(['data'], 'test.png', { type: 'image/png' });
    await require('../imageService').default.processFile(file);

    // Pipeline should not be terminated yet
    expect(mockTerminate).not.toHaveBeenCalled();

    // Advance past the idle timeout
    jest.advanceTimersByTime(60000);

    expect(mockTerminate).toHaveBeenCalled();
  });

  it('resets idle timeout on each processFile call', async () => {
    mockExecute.mockResolvedValue(successfulResult());
    const file = new File(['data'], 'test.png', { type: 'image/png' });

    await require('../imageService').default.processFile(file);

    // Advance partway through timeout
    jest.advanceTimersByTime(30000);
    expect(mockTerminate).not.toHaveBeenCalled();

    // Another call resets the timer
    await require('../imageService').default.processFile(file);

    // Advance another 30s — not enough since timer was reset
    jest.advanceTimersByTime(30000);
    expect(mockTerminate).not.toHaveBeenCalled();

    // Advance the remaining 30s
    jest.advanceTimersByTime(30000);
    expect(mockTerminate).toHaveBeenCalled();
  });
});
