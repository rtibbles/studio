/**
 * JavaScript port of ricecooker.utils.pipeline.file_handler
 * Base handler classes for the pipeline system - using Blobs/Files instead of paths
 */

import { calculateChecksumViaWorker } from '../utils/checksum.js';
import { MIME_TO_EXT, EXT_TO_MIME } from '../utils/constants.js';
import { ContextMetadata, FileMetadata } from './context.js';
import { ExpectedFileException, InvalidFileException } from './exceptions.js';

// Utility function to extract extension from filename or File object
function extractPathExt(fileOrPath, defaultExt = null) {
  let filename;

  if (fileOrPath instanceof File) {
    filename = fileOrPath.name;
  } else if (typeof fileOrPath === 'string') {
    if (fileOrPath.startsWith('data:')) {
      // For data URLs, extract from MIME type
      const mimeMatch = fileOrPath.match(/^data:([^;]+)/);
      if (mimeMatch) {
        const mimeType = mimeMatch[1];
        return MIME_TO_EXT[mimeType] || defaultExt;
      }
    } else {
      // Regular path/URL
      filename = fileOrPath.split('?')[0].split('#')[0]; // Remove query/fragment
      filename = filename.split('/').pop();
    }
  } else {
    throw new Error('Invalid input type for extractPathExt');
  }

  if (!filename || !filename.includes('.')) {
    if (defaultExt) return defaultExt;
    throw new Error('No extension found and no default provided');
  }

  return filename.split('.').pop().toLowerCase();
}

class Handler {
  constructor() {
    this.parent = null;
    this.progressListeners = [];
  }

  shouldHandle() {
    throw new Error('shouldHandle must be implemented by subclass');
  }

  async execute() {
    throw new Error('execute must be implemented by subclass');
  }

  emitProgress(data) {
    this.progressListeners.forEach(listener => {
      try {
        listener(data);
      } catch (error) {
        // eslint-disable-next-line no-console
        console.warn('Progress listener error:', error);
      }
    });
  }

  onProgress(listener) {
    this.progressListeners.push(listener);
    return () => {
      const index = this.progressListeners.indexOf(listener);
      if (index > -1) {
        this.progressListeners.splice(index, 1);
      }
    };
  }

  removeAllProgressListeners() {
    this.progressListeners = [];
  }
}

// Simple wrapper for creating output blobs
class FileWriter {
  constructor(mimeType = 'application/octet-stream') {
    this.mimeType = mimeType;
    this.chunks = [];
  }

  write(data) {
    if (data instanceof ArrayBuffer) {
      this.chunks.push(data);
    } else if (data instanceof Uint8Array) {
      this.chunks.push(data);
    } else if (typeof data === 'string') {
      this.chunks.push(new TextEncoder().encode(data).buffer);
    } else {
      throw new Error('Unsupported data type for write');
    }
  }

  flush() {
    // No-op for browser
  }

  fileNotEmpty() {
    return this.chunks.length > 0;
  }

  toBlob() {
    return new Blob(this.chunks, { type: this.mimeType });
  }

  toFile(filename) {
    return new File(this.chunks, filename, { type: this.mimeType });
  }
}

class FileHandler extends Handler {
  static CONTEXT_CLASS = ContextMetadata;
  static HANDLED_EXCEPTIONS = [];

  constructor() {
    super();
    this._outputFile = null;
    this._workerDelegate = null;
  }

  get workerDelegate() {
    return this._workerDelegate;
  }

  set workerDelegate(delegate) {
    this._workerDelegate = delegate;
  }

  getContext(context = null) {
    const CtxClass = this.constructor.CONTEXT_CLASS;
    if (!CtxClass._cachedFields) {
      CtxClass._cachedFields = Object.keys(new CtxClass());
    }
    const fields = CtxClass._cachedFields;
    const filteredContext = {};

    if (context) {
      for (const [k, v] of Object.entries(context)) {
        if (fields.includes(k)) {
          filteredContext[k] = v;
        }
      }
    }

    try {
      return new this.constructor.CONTEXT_CLASS(filteredContext);
    } catch (error) {
      const missing = fields.filter(f => !(f in filteredContext));
      throw new Error(`Missing required context for ${this.constructor.name}: ${missing}`);
    }
  }

  createFileWriter(extension, originalFilename = null) {
    // Map extension to MIME type
    const mimeType = EXT_TO_MIME[extension.toLowerCase()] || 'application/octet-stream';
    const writer = new FileWriter(mimeType);

    return {
      writer,
      finish: () => {
        if (!writer.fileNotEmpty()) {
          throw new InvalidFileException(
            `File with extension ${extension} failed to write (corrupted).`,
          );
        }

        const filename = originalFilename
          ? originalFilename.replace(/\.[^.]*$/, `.${extension}`)
          : `processed.${extension}`;

        this._outputFile = writer.toFile(filename);
        return this._outputFile;
      },
    };
  }

  async handleFile() {
    throw new Error('handleFile must be implemented by subclass');
  }

  get STAGE() {
    return this.parent?.STAGE;
  }

  getFileKwargs(context) {
    return [context.toDict()];
  }

  async execute(file, context = null) {
    const contextObj = this.getContext(context);
    const kwargsList = this.getFileKwargs(contextObj);
    const fileMetadataList = [];

    for (const kwargs of kwargsList) {
      this._outputFile = null;

      const fileName = file.name || 'unknown_file';

      // Emit stage start
      this.emitProgress({
        stageProgress: 0,
      });

      try {
        const fileMetadata = (await this.handleFile(file, kwargs)) || new FileMetadata();

        const outputFile = this._outputFile || fileMetadata.file || file;

        if (outputFile instanceof File) {
          fileMetadata.originalFilename = outputFile.name;
          fileMetadata.file = outputFile;

          // Calculate checksum for all processed files
          if (!fileMetadata.checksum) {
            fileMetadata.checksum = await calculateChecksumViaWorker(
              outputFile,
              this._workerDelegate,
            );
          }
        } else {
          fileMetadata.originalFilename = fileName;
          fileMetadata.file = outputFile;
        }

        this._outputFile = null;
        fileMetadataList.push(fileMetadata);

        // Emit stage completion
        this.emitProgress({
          stageProgress: 1,
        });
      } catch (error) {
        if (
          this.constructor.HANDLED_EXCEPTIONS.some(
            ExceptionClass => error instanceof ExceptionClass,
          )
        ) {
          throw new ExpectedFileException(error.message);
        }
        throw error;
      }
    }

    return fileMetadataList;
  }
}

class ExtensionMatchingHandler extends FileHandler {
  static get EXTENSIONS() {
    throw new Error('EXTENSIONS must be defined by subclass');
  }

  shouldHandle(file) {
    try {
      const ext = extractPathExt(file);
      return this.constructor.EXTENSIONS.has(ext);
    } catch {
      return false;
    }
  }
}

class CompositeHandler extends Handler {
  static DEFAULT_CHILDREN = [];

  constructor(children = null) {
    super();
    this._workerDelegate = null;

    if (children === null) {
      children = this.constructor.DEFAULT_CHILDREN.map(ChildClass => new ChildClass());
    }
    this._children = children.map(handler => this.addChild(handler));
  }

  get workerDelegate() {
    return this._workerDelegate;
  }

  set workerDelegate(delegate) {
    this._workerDelegate = delegate;
    // Propagate to all children
    for (const child of this._children) {
      child.workerDelegate = delegate;
    }
  }

  shouldHandle(file) {
    return this._children.some(handler => handler.shouldHandle(file));
  }

  addChild(child) {
    child.parent = this;

    // Propagate current delegate to new child
    if (this._workerDelegate) {
      child.workerDelegate = this._workerDelegate;
    }

    // Listen to child's progress events and re-emit them
    child.onProgress(progressData => {
      this.emitProgress({
        ...progressData,
        childHandler: child.constructor.name,
      });
    });

    return child;
  }
}

class FirstHandlerOnly extends CompositeHandler {
  async execute(file, context = null) {
    for (const handler of this._children) {
      if (handler.shouldHandle(file)) {
        return await handler.execute(file, context);
      }
    }
    return [];
  }
}

class StageHandler extends FirstHandlerOnly {
  static get STAGE() {
    throw new Error('STAGE must be defined by subclass');
  }

  get STAGE() {
    return this.constructor.STAGE;
  }
}

export {
  Handler,
  FileWriter,
  FileHandler,
  ExtensionMatchingHandler,
  CompositeHandler,
  FirstHandlerOnly,
  StageHandler,
  extractPathExt,
};
