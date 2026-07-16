/**
 * JavaScript port of ricecooker.utils.pipeline.transfer
 * Download and file transfer handlers for browser environment
 *
 * NOTE: Web resource, Google Drive and YouTube handlers are deliberately not implemented
 * at this time due to browser environment limitations:
 * - CORS restrictions prevent fetching from arbitrary URLs
 * - CSP policies often block cross-origin requests
 * - OAuth authentication flows complexity for Drive/YouTube
 * - yt-dlp equivalent functionality would require significant browser-compatible rewrites
 *
 * These could be added later as separate modules, browser extensions, or server-side proxies.
 */

import { MIME_TO_EXT } from '../utils/constants.js';
import { FileHandler, StageHandler } from './file_handler.js';
import { ContextMetadata, FileMetadata } from './context.js';
import { InvalidFileException } from './exceptions.js';

class GenericFileContextMetadata extends ContextMetadata {
  constructor({ defaultExt = null } = {}) {
    super();
    this.defaultExt = defaultExt;
  }
}

class FileResourceHandler extends FileHandler {
  static CONTEXT_CLASS = GenericFileContextMetadata;
  static HANDLED_EXCEPTIONS = [];

  shouldHandle(file) {
    return file instanceof File || file instanceof Blob;
  }

  async handleFile(file) {
    // File is already in memory, just pass it through
    const originalFilename = file instanceof File ? file.name : 'blob_file';
    return new FileMetadata({
      originalFilename,
      file,
    });
  }
}

// NOTE: WebResourceHandler is not implemented due to CORS and CSP limitations.
// See module header comment for details.

class Base64FileHandler extends FileHandler {
  static HANDLED_EXCEPTIONS = [];

  shouldHandle(dataUrl) {
    return typeof dataUrl === 'string' && dataUrl.startsWith('data:');
  }

  async handleFile(dataUrl) {
    // Parse data URL
    const [header, data] = dataUrl.split(',');
    const mimeMatch = header.match(/^data:([^;]+)/);
    const isBase64 = header.includes('base64');

    if (!mimeMatch) {
      throw new InvalidFileException('Invalid data URL format');
    }

    const mimeType = mimeMatch[1];

    let blob;
    if (isBase64) {
      // Decode base64
      const binaryString = atob(data);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      blob = new Blob([bytes], { type: mimeType });
    } else {
      // URL-decoded text
      const text = decodeURIComponent(data);
      blob = new Blob([text], { type: mimeType });
    }

    // Determine filename from MIME type
    const ext = MIME_TO_EXT[mimeType] || 'bin';
    const filename = `data_file.${ext}`;

    const file = new File([blob], filename, { type: mimeType });

    return new FileMetadata({
      originalFilename: filename,
      file,
    });
  }
}

// NOTE: Additional handlers not implemented due to browser environment limitations.
// See module header comment for details.

class DownloadStageHandler extends StageHandler {
  static STAGE = 'DOWNLOAD';
  static DEFAULT_CHILDREN = [
    FileResourceHandler,
    Base64FileHandler,
    // WebResourceHandler - not implemented (see module header)
    // YouTubeDownloadHandler - not implemented (see module header)
    // GoogleDriveHandler - not implemented (see module header)
  ];

  /**
   * Always returns true — download is a mandatory stage for all files.
   * This ensures the pipeline always dispatches to this stage.
   *
   * Note: execute() separately calls super.shouldHandle() to check whether
   * any child handler (FileResourceHandler, Base64FileHandler, etc.) can
   * actually process the input. If no child matches, execute() throws.
   */
  shouldHandle() {
    return true;
  }

  async execute(file, context = null) {
    if (!super.shouldHandle(file)) {
      throw new InvalidFileException(
        `Could not handle download from ${(file && file.name) || file || 'unknown_file'}`,
      );
    }
    const metadataList = await super.execute(file, context);
    if (!metadataList || metadataList.length === 0) {
      const fileName = file.name || file || 'unknown_file';
      throw new InvalidFileException(`No file could be downloaded from ${fileName}`);
    }

    return metadataList;
  }
}

export { GenericFileContextMetadata, FileResourceHandler, Base64FileHandler, DownloadStageHandler };
