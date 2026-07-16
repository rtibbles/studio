import { FilePipeline } from '../index.js';
import { Handler } from '../file_handler.js';
import { FileMetadata } from '../context.js';

// Minimal mock stage that accepts all files and tags metadata
class MockStage extends Handler {
  constructor(tag, { shouldHandle = true, extraMetadata = {} } = {}) {
    super();
    this.tag = tag;
    this._shouldHandle = shouldHandle;
    this._extraMetadata = extraMetadata;
    this.executeCalls = [];
  }

  // CompositeHandler.addChild needs these
  set workerDelegate(_d) {}

  shouldHandle() {
    return this._shouldHandle;
  }

  async execute(file, context = null) {
    this.executeCalls.push({ file, context });
    return [new FileMetadata({ file, ...this._extraMetadata })];
  }
}

// Stage that produces multiple FileMetadata entries (simulating archive extraction)
class SplittingStage extends Handler {
  constructor() {
    super();
    this.executeCalls = [];
  }

  set workerDelegate(_d) {}

  shouldHandle() {
    return true;
  }

  async execute(file) {
    this.executeCalls.push({ file });
    return [
      new FileMetadata({ file: new File(['a'], 'part1.txt'), originalFilename: 'part1.txt' }),
      new FileMetadata({ file: new File(['b'], 'part2.txt'), originalFilename: 'part2.txt' }),
    ];
  }
}

describe('FilePipeline', () => {
  it('builds all default stages including upload', () => {
    const pipeline = new FilePipeline();
    expect(pipeline._children.map(child => child.STAGE)).toEqual([
      'DOWNLOAD',
      'EXTRACT_CONTENT_METADATA',
      'CONVERT',
      'EXTRACT_TECHNICAL_METADATA',
      'UPLOAD',
    ]);
    pipeline.terminate();
  });

  it('excludes the upload stage with { upload: false }', () => {
    const pipeline = new FilePipeline(null, { upload: false });
    expect(pipeline._children.map(child => child.STAGE)).toEqual([
      'DOWNLOAD',
      'EXTRACT_CONTENT_METADATA',
      'CONVERT',
      'EXTRACT_TECHNICAL_METADATA',
    ]);
    pipeline.terminate();
  });

  it('executes stages in order and accumulates metadata', async () => {
    const stage1 = new MockStage('download', {
      extraMetadata: { originalFilename: 'test.mp4' },
    });
    const stage2 = new MockStage('convert', {
      extraMetadata: { checksum: 'abc123' },
    });
    const stage3 = new MockStage('upload', {
      extraMetadata: { serverFileData: { id: 's1' } },
    });

    const pipeline = new FilePipeline([stage1, stage2, stage3]);
    const inputFile = new File(['x'], 'input.mp4', { type: 'video/mp4' });

    const results = await pipeline.execute(inputFile);

    // Each stage was called exactly once
    expect(stage1.executeCalls).toHaveLength(1);
    expect(stage2.executeCalls).toHaveLength(1);
    expect(stage3.executeCalls).toHaveLength(1);

    // Final result has accumulated metadata from all stages
    expect(results).toHaveLength(1);
    expect(results[0].originalFilename).toBe('test.mp4');
    expect(results[0].checksum).toBe('abc123');
    expect(results[0].serverFileData).toEqual({ id: 's1' });

    pipeline.terminate();
  });

  it('emits progress at each stage boundary', async () => {
    const stage1 = new MockStage('s1');
    const stage2 = new MockStage('s2');

    const pipeline = new FilePipeline([stage1, stage2]);
    const progressEvents = [];
    pipeline.onProgress(data => progressEvents.push(data));

    const inputFile = new File(['x'], 'input.mp4');
    await pipeline.execute(inputFile);

    // Should have: initial (0/2), after stage1 (1/2), after stage2 (2/2)
    expect(progressEvents.length).toBeGreaterThanOrEqual(3);

    // First event: stageIndex=0, overallProgress=0
    expect(progressEvents[0].stageIndex).toBe(0);
    expect(progressEvents[0].overallProgress).toBe(0);

    // Last event: overallProgress should be 1
    const lastEvent = progressEvents[progressEvents.length - 1];
    expect(lastEvent.overallProgress).toBe(1);

    pipeline.terminate();
  });

  it('passes files through stages that return shouldHandle=false', async () => {
    const stage1 = new MockStage('download', {
      extraMetadata: { originalFilename: 'test.mp4' },
    });
    const skippedStage = new MockStage('skipped', { shouldHandle: false });
    const stage3 = new MockStage('upload', {
      extraMetadata: { checksum: 'final' },
    });

    const pipeline = new FilePipeline([stage1, skippedStage, stage3]);
    const inputFile = new File(['x'], 'input.mp4');

    const results = await pipeline.execute(inputFile);

    // Skipped stage was never executed
    expect(skippedStage.executeCalls).toHaveLength(0);

    // But metadata from other stages is present
    expect(results).toHaveLength(1);
    expect(results[0].originalFilename).toBe('test.mp4');
    expect(results[0].checksum).toBe('final');

    pipeline.terminate();
  });

  it('handles archive extraction producing multiple files', async () => {
    const splitter = new SplittingStage();
    const finalStage = new MockStage('upload');

    const pipeline = new FilePipeline([splitter, finalStage]);
    const inputFile = new File(['zip'], 'archive.zip');

    const results = await pipeline.execute(inputFile);

    // Splitter produced 2 files, final stage processed each
    expect(finalStage.executeCalls).toHaveLength(2);
    expect(results).toHaveLength(2);

    pipeline.terminate();
  });

  it('terminate cleans up worker pool', () => {
    const pipeline = new FilePipeline([]);
    // Should not throw even without workers
    expect(() => pipeline.terminate()).not.toThrow();
    // Double-terminate is safe
    expect(() => pipeline.terminate()).not.toThrow();
  });
});
