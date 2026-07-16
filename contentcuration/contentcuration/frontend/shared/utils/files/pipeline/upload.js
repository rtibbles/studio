/**
 * Upload stage handler for the file processing pipeline
 * Uses event-driven approach for progress updates and data emission
 */

import { fileErrors, MAX_FILE_SIZE } from '../utils/constants.js';
import { storageUrl } from '../../../vuex/file/utils';
import { hexToBase64 } from '../utils/encoding.js';
import { FileHandler, StageHandler } from './file_handler.js';
import { ContextMetadata, FileMetadata } from './context.js';
import { InvalidFileException } from './exceptions.js';
import { File as FileResource } from 'shared/data/resources';
import client from 'shared/client';

class UploadContextMetadata extends ContextMetadata {
  constructor({
    checksum = null,
    file_format = null,
    originalFilename = null,
    preset = null,
    language = null,
    duration = null,
  } = {}) {
    super();
    this.checksum = checksum;
    this.file_format = file_format;
    this.originalFilename = originalFilename;
    this.preset = preset;
    this.language = language;
    this.duration = duration;
  }
}

class FileUploadHandler extends FileHandler {
  static CONTEXT_CLASS = UploadContextMetadata;
  static HANDLED_EXCEPTIONS = [];

  shouldHandle(file) {
    return file instanceof window.File || file instanceof Blob;
  }

  async handleFile(file, kwargs) {
    // Check post-compression file size against the hard limit
    if (file.size >= MAX_FILE_SIZE) {
      throw new InvalidFileException(fileErrors.TOO_LARGE);
    }

    try {
      // Emit start of upload
      this.emitProgress({
        stageProgress: 0,
      });

      // 1. Get upload URL from the server
      const uploadData = await FileResource.uploadUrl({
        size: file.size,
        type: file.type,
        name: kwargs.originalFilename || file.name,
        checksum: kwargs.checksum,
        file_format: kwargs.file_format,
        preset: kwargs.preset,
        language: kwargs.language,
        duration: kwargs.duration,
      }).catch(error => {
        let errorType = fileErrors.UPLOAD_FAILED;
        if (error.response && error.response.status === 412) {
          errorType = fileErrors.NO_STORAGE;
        }
        throw new InvalidFileException(errorType);
      });

      // 2. Upload file to storage with progress tracking
      await this.uploadToStorage({
        file,
        uploadData,
        checksum: kwargs.checksum,
        file_format: kwargs.file_format,
        onProgress: progressEvent => {
          this.emitProgress({
            stageProgress: progressEvent.loaded / progressEvent.total,
          });
        },
      });

      return new FileMetadata({ serverFileData: uploadData.file });
    } catch (error) {
      if (error instanceof InvalidFileException) {
        throw error;
      }
      // eslint-disable-next-line no-console
      console.warn('Upload failed with unexpected error:', error);
      throw new InvalidFileException(fileErrors.UPLOAD_FAILED);
    }
  }

  async uploadToStorage({ file, uploadData, checksum, file_format, onProgress }) {
    const mightSkip = uploadData.might_skip;

    // Check if file already exists on server
    if (mightSkip) {
      try {
        await client.head(storageUrl(checksum, file_format));
        // File exists, skip upload but still emit progress
        if (onProgress) {
          onProgress({ loaded: file.size, total: file.size });
        }
        return;
      } catch {
        // File doesn't exist, proceed with upload
      }
    }

    // Upload file
    await client.put(uploadData.uploadURL, file, {
      headers: {
        'Content-Type': uploadData.mimetype,
        'Content-MD5': hexToBase64(checksum),
      },
      onUploadProgress: onProgress,
    });
  }
}

class UploadStageHandler extends StageHandler {
  static STAGE = 'UPLOAD';
  static DEFAULT_CHILDREN = [FileUploadHandler];

  shouldHandle(file) {
    return file instanceof window.File || file instanceof Blob;
  }
}

export { FileUploadHandler, UploadStageHandler };
