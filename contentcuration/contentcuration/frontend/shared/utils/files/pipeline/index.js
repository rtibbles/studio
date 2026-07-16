/**
 * JavaScript port of ricecooker.utils.pipeline.__init__
 * Main FilePipeline class and stage handlers with progress tracking
 */

import WorkerPool from '../workers/WorkerPool.js';
import WorkerDelegate from '../workers/WorkerDelegate.js';
import { FileMetadata } from './context.js';
import { CompositeHandler } from './file_handler.js';
import { DownloadStageHandler } from './transfer.js';
import { ConversionStageHandler } from './convert.js';
import {
  ExtractContentMetadataStageHandler,
  ExtractTechnicalMetadataStageHandler,
} from './extract_metadata.js';
import { UploadStageHandler } from './upload.js';

class FilePipeline extends CompositeHandler {
  static DEFAULT_CHILDREN = [
    DownloadStageHandler,
    ExtractContentMetadataStageHandler, // User-facing metadata (title, author, kind)
    ConversionStageHandler,
    ExtractTechnicalMetadataStageHandler, // Technical metadata (presets, entry points)
    UploadStageHandler,
  ];

  constructor(children = null, options = {}) {
    if (children === null && options.upload === false) {
      // Processing-only pipeline: the caller handles the upload itself
      // (e.g. Uploader.vue uploads via the vuex file actions so upload
      // progress can be tracked in the store).
      children = FilePipeline.DEFAULT_CHILDREN.filter(
        ChildClass => ChildClass !== UploadStageHandler,
      ).map(ChildClass => new ChildClass());
    }
    super(children);
    this.options = options;
    this.currentStageIndex = 0;
    this.totalStages = this._children.length;

    // Initialize worker infrastructure
    this._workerPool = null;
    this._ownWorkerDelegate = null;
    this._initWorkers();
  }

  _initWorkers() {
    try {
      this._workerPool = new WorkerPool(
        () =>
          new Worker(
            /* webpackChunkName: "pipeline-worker" */
            new URL('../workers/pipeline.worker.js', import.meta.url),
          ),
        { maxWorkers: this.options.maxWorkers },
      );
      this._ownWorkerDelegate = new WorkerDelegate(this._workerPool);
      this.workerDelegate = this._ownWorkerDelegate;
    } catch {
      // Workers not available (e.g., in test environment)
      // Pipeline works without workers, falling back to main thread
    }
  }

  async execute(file, context = null) {
    context = context || {};
    let fileMetadataList = [new FileMetadata({ file })];
    let stageIndex = 0;

    this.emitProgress({
      stageIndex,
      totalStages: this.totalStages,
      stageProgress: 0,
      overallProgress: 0,
    });

    for (const handler of this._children) {
      const updatedFileMetadataList = [];

      for (const fileMetadata of fileMetadataList) {
        if (handler.shouldHandle(fileMetadata.file)) {
          // Pass in any context from the previous handler
          const scopedContext = { ...context, ...fileMetadata.toDict() };

          // Execute the handler and get the new list of metadata
          const newMetadataList = await handler.execute(fileMetadata.file, scopedContext);

          for (const newMetadata of newMetadataList) {
            updatedFileMetadataList.push(fileMetadata.merge(newMetadata));
          }
        } else {
          updatedFileMetadataList.push(fileMetadata);
        }
      }
      fileMetadataList = updatedFileMetadataList;
      stageIndex += 1;

      this.emitProgress({
        stageIndex,
        totalStages: this.totalStages,
        stageProgress: 1,
        overallProgress: stageIndex / this.totalStages,
      });
    }

    return fileMetadataList;
  }

  /**
   * Terminate all workers and clean up resources.
   * Call this when the pipeline is no longer needed.
   */
  terminate() {
    if (this._workerPool) {
      this._workerPool.terminate();
      this._workerPool = null;
      this._ownWorkerDelegate = null;
    }
  }
}

export { FilePipeline };
