/**
 * JavaScript port of ricecooker.utils.pipeline.convert
 * File validation and conversion handlers for browser environment
 */

// Import fflate for archive processing
import { unzipSync, strFromU8 } from 'fflate';

// Import utilities
import { compressVideo, validateVideo } from '../utils/videos.js';
import { compressAudio, validateAudio } from '../utils/audio.js';
import { convertSubtitleToVTT } from '../utils/subtitles.js';
import { validateImageFile, convertImageFormat } from '../utils/images.js';
import { createPredictableZip, findCommonRoot, remapFiles } from '../utils/archives-core.js';

import { TaskType } from '../workers/protocol.js';
import { FILE_FORMATS, CONVERTIBLE_FORMATS, EXT_TO_MIME } from '../utils/constants.js';
import { ExtensionMatchingHandler, StageHandler, extractPathExt } from './file_handler.js';
import { ContextMetadata, FileMetadata } from './context.js';
import { InvalidFileException } from './exceptions.js';

class VideoCompressionContextMetadata extends ContextMetadata {
  constructor({ videoSettings = {} } = {}) {
    super();
    this.videoSettings = videoSettings;
  }
}

class VideoCompressionHandler extends ExtensionMatchingHandler {
  static CONTEXT_CLASS = VideoCompressionContextMetadata;
  static SUPPORTED_VIDEO_EXTS = new Set([FILE_FORMATS.MP4, FILE_FORMATS.WEBM]);
  static EXTENSIONS = new Set([
    ...VideoCompressionHandler.SUPPORTED_VIDEO_EXTS,
    ...CONVERTIBLE_FORMATS.video,
  ]);
  static HANDLED_EXCEPTIONS = []; // VideoCompressionError would go here

  async handleFile(file, { videoSettings = {} } = {}) {
    const ext = extractPathExt(file);

    // Validate video file on main thread (requires DOM)
    const objectUrl = URL.createObjectURL(file);
    try {
      await validateVideo(objectUrl);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }

    // If it's already in a supported format and no compression settings, just pass through
    if (this.constructor.SUPPORTED_VIDEO_EXTS.has(ext) && Object.keys(videoSettings).length === 0) {
      return new FileMetadata({ file });
    }

    // Delegate compression to worker if available
    if (this._workerDelegate) {
      try {
        const buffer = await file.arrayBuffer();
        const result = await this._workerDelegate.execute(
          TaskType.COMPRESS_VIDEO,
          {
            buffer,
            filename: file.name,
            mimeType: file.type,
            settings: videoSettings,
          },
          [buffer],
          {
            onProgress: progress => {
              this.emitProgress({ stageProgress: progress });
            },
          },
        );
        const convertedFile = new File([result.buffer], result.filename, { type: result.mimeType });
        return new FileMetadata({ file: convertedFile });
      } catch (error) {
        throw new InvalidFileException(`Video conversion failed: ${error.message}`);
      }
    }

    // Fallback: compress on main thread
    try {
      const convertedFile = await compressVideo(file, videoSettings, progress => {
        this.emitProgress({ stageProgress: progress });
      });
      return new FileMetadata({ file: convertedFile });
    } catch (error) {
      throw new InvalidFileException(`Video conversion failed: ${error.message}`);
    }
  }
}

class AudioCompressionContextMetadata extends ContextMetadata {
  constructor({ audioSettings = {} } = {}) {
    super();
    this.audioSettings = audioSettings;
  }
}

class AudioCompressionHandler extends ExtensionMatchingHandler {
  static CONTEXT_CLASS = AudioCompressionContextMetadata;
  static SUPPORTED_AUDIO_EXTS = new Set([FILE_FORMATS.MP3]);
  static EXTENSIONS = new Set([
    ...AudioCompressionHandler.SUPPORTED_AUDIO_EXTS,
    ...CONVERTIBLE_FORMATS.audio,
  ]);
  static HANDLED_EXCEPTIONS = []; // AudioCompressionError would go here

  async handleFile(file, { audioSettings = {} } = {}) {
    const ext = extractPathExt(file);

    // Validate audio file on main thread (requires DOM)
    const objectUrl = URL.createObjectURL(file);
    try {
      await validateAudio(objectUrl);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }

    // If it's already MP3 and no compression settings, just pass through
    if (this.constructor.SUPPORTED_AUDIO_EXTS.has(ext) && Object.keys(audioSettings).length === 0) {
      return new FileMetadata({ file });
    }

    // Delegate compression to worker if available
    if (this._workerDelegate) {
      try {
        const buffer = await file.arrayBuffer();
        const result = await this._workerDelegate.execute(
          TaskType.COMPRESS_AUDIO,
          {
            buffer,
            filename: file.name,
            mimeType: file.type,
            settings: audioSettings,
          },
          [buffer],
          {
            onProgress: progress => {
              this.emitProgress({ stageProgress: progress });
            },
          },
        );
        const convertedFile = new File([result.buffer], result.filename, { type: result.mimeType });
        return new FileMetadata({ file: convertedFile });
      } catch (error) {
        throw new InvalidFileException(`Audio conversion failed: ${error.message}`);
      }
    }

    // Fallback: compress on main thread
    try {
      const convertedFile = await compressAudio(file, audioSettings, progress => {
        this.emitProgress({ stageProgress: progress });
      });
      return new FileMetadata({ file: convertedFile });
    } catch (error) {
      throw new InvalidFileException(`Audio conversion failed: ${error.message}`);
    }
  }
}

class ArchiveProcessingContextMetadata extends ContextMetadata {
  constructor({ audioSettings = {}, videoSettings = {} } = {}) {
    super();
    this.audioSettings = audioSettings;
    this.videoSettings = videoSettings;
  }
}

class ArchiveProcessingBaseHandler extends ExtensionMatchingHandler {
  static CONTEXT_CLASS = ArchiveProcessingContextMetadata;

  static get FILE_TYPE() {
    throw new Error('FILE_TYPE must be defined by subclass');
  }

  get FILE_TYPE() {
    return this.constructor.FILE_TYPE;
  }

  async validateArchive() {
    throw new Error('validateArchive must be implemented by subclass');
  }

  async handleFile(file, { audioSettings = {}, videoSettings = {} } = {}) {
    await this.validateArchive(file);

    // Delegate to worker if available
    if (this._workerDelegate) {
      try {
        const buffer = await file.arrayBuffer();
        const options = {
          removeCommonRoot: this.shouldRemoveCommonRoot(),
        };
        const result = await this._workerDelegate.execute(
          TaskType.PROCESS_ARCHIVE,
          { buffer, options },
          [buffer],
          {
            onProgress: progress => {
              this.emitProgress({ stageProgress: progress });
            },
          },
        );
        const processedFile = new File([result.buffer], file.name, { type: file.type });
        return new FileMetadata({
          file: processedFile,
          checksum: result.checksum,
        });
      } catch (error) {
        throw new InvalidFileException(`Archive processing failed: ${error.message}`);
      }
    }

    // Fallback: process on main thread
    const ext = extractPathExt(file);
    const archive = await this.openAndVerifyArchive(file);

    const totalFiles = Object.keys(archive.files).length;
    let processedCount = 0;

    let processedFiles = {};

    for (const [filepath, fileData] of Object.entries(archive.files)) {
      const processedData = await this.readAndCompressArchiveFile(
        filepath,
        fileData,
        { audioSettings, videoSettings, ext },
        fileProgress => {
          const overallProgress = (processedCount + fileProgress) / totalFiles;
          this.emitProgress({ stageProgress: overallProgress });
        },
      );
      processedFiles[filepath] = processedData;
      processedCount++;
      this.emitProgress({ stageProgress: processedCount / totalFiles });
    }

    processedFiles = await this.cleanArchiveFiles(processedFiles);

    const processedZipData = await createPredictableZip(processedFiles);

    const processedFile = new File([processedZipData], file.name, {
      type: file.type,
    });

    return new FileMetadata({ file: processedFile });
  }

  /**
   * Whether this handler should remove the common root directory.
   * Override in subclasses (e.g., HTML5ConversionHandler returns true).
   * @returns {boolean}
   */
  shouldRemoveCommonRoot() {
    return false;
  }

  /**
   * Clean archive files before creating the final ZIP.
   * Override this method in subclasses to implement archive-specific cleaning.
   * @param {Object} files - Object mapping file paths to file data
   * @returns {Promise<Object>} - Cleaned files object
   */
  async cleanArchiveFiles(files) {
    // Default implementation: no cleaning, just pass through
    return files;
  }

  async readAndCompressArchiveFile(
    filepath,
    fileData,
    { audioSettings = {}, videoSettings = {}, ext = null } = {},
    onProgress = null,
  ) {
    const extension = extractPathExt(filepath, ext);

    // If it's a media file that we should compress, process it
    if (extension && this.shouldCompressFile(extension)) {
      try {
        return await this.compressMediaFile(
          fileData,
          extension,
          { audioSettings, videoSettings },
          onProgress,
        );
      } catch (error) {
        // eslint-disable-next-line no-console
        console.warn(`Failed to compress ${filepath}:`, error);
        // Fall back to original data if compression fails
        if (onProgress) onProgress(1); // Mark as complete even if failed
        return fileData;
      }
    }

    // For non-media files or files we don't compress, mark as complete immediately
    if (onProgress) onProgress(1);
    return fileData;
  }

  shouldCompressFile(extension) {
    const compressibleExtensions = new Set([FILE_FORMATS.MP4, FILE_FORMATS.WEBM, FILE_FORMATS.MP3]);
    return compressibleExtensions.has(extension);
  }

  async compressMediaFile(
    fileData,
    extension,
    { audioSettings = {}, videoSettings = {} } = {},
    onProgress = null,
  ) {
    // Create a temporary file from the data
    const tempFile = new File([fileData], `temp.${extension}`, {
      type: this.getMimeTypeForExtension(extension),
    });

    let compressedFile;

    if (extension === FILE_FORMATS.MP3) {
      compressedFile = await compressAudio(tempFile, audioSettings, onProgress);
    } else if (extension === FILE_FORMATS.MP4 || extension === FILE_FORMATS.WEBM) {
      compressedFile = await compressVideo(tempFile, videoSettings, onProgress);
    } else {
      // Shouldn't happen, but just return original data
      if (onProgress) onProgress(1);
      return fileData;
    }

    // Convert the compressed File back to Uint8Array for archive storage
    const buffer = await compressedFile.arrayBuffer();
    return new Uint8Array(buffer);
  }

  getMimeTypeForExtension(extension) {
    return EXT_TO_MIME[extension] || 'application/octet-stream';
  }

  // Helper methods for archive processing using fflate
  async openAndVerifyArchive(file) {
    try {
      const buffer = await file.arrayBuffer();
      const uint8Array = new Uint8Array(buffer);

      // Use fflate to parse the zip file
      const unzipped = unzipSync(uint8Array);
      return { files: unzipped, _filename: file.name };
    } catch (error) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid ${this.FILE_TYPE} file, it is not a valid zip archive.`,
      );
    }
  }

  readFileFromArchive(archive, filepath) {
    if (!(filepath in archive.files)) {
      throw new InvalidFileException(
        `File ${archive._filename} is not a valid ${this.FILE_TYPE} file, ${filepath} is missing.`,
      );
    }
    return archive.files[filepath];
  }

  getFileTextFromArchive(archive, filepath) {
    const fileData = this.readFileFromArchive(archive, filepath);
    return strFromU8(fileData);
  }

  /**
   * Validate that index.html exists and has a non-empty body.
   * Mirrors ricecooker's ArchiveProcessingBaseHandler._validate_index_html_body.
   * @param {Object} archive - Archive from openAndVerifyArchive
   * @param {File} file - The original file (for error messages)
   * @param {string} indexPath - Path to index.html within the archive
   * @returns {Document} - The parsed HTML document for further checks
   */
  validateIndexHtmlBody(archive, file, indexPath = 'index.html') {
    const htmlText = this.getFileTextFromArchive(archive, indexPath);

    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');

    const parseErrors = doc.getElementsByTagName('parsererror');
    if (parseErrors.length > 0) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid ${this.FILE_TYPE} file, index.html is not well-formed.`,
      );
    }

    const body = doc.querySelector('body');
    if (!body) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid ${this.FILE_TYPE} file, index.html is missing a body element.`,
      );
    }

    // Check that the body has text content or at least one child element
    const hasTextContent = body.textContent && body.textContent.trim();
    const hasChildElements = body.children.length > 0;

    if (!hasTextContent && !hasChildElements) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid ${this.FILE_TYPE} file, index.html is empty.`,
      );
    }

    return doc;
  }
}

class HTML5ConversionHandler extends ArchiveProcessingBaseHandler {
  static EXTENSIONS = new Set(['zip']);
  static FILE_TYPE = 'HTML5';

  shouldRemoveCommonRoot() {
    return true;
  }

  async validateArchive(file) {
    // Validate entirely with fflate (no JSZip)
    const archive = await this.openAndVerifyArchive(file);

    // Find index.html — may be nested inside a common root directory
    const indexPath = Object.keys(archive.files).find(
      p => p === 'index.html' || p.endsWith('/index.html'),
    );
    if (!indexPath) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid HTML5 file, index.html is missing.`,
      );
    }
    this.validateIndexHtmlBody(archive, file, indexPath);
  }

  /**
   * Clean HTML5 archive by removing common root directory structure
   * Uses the same logic as the existing cleanHTML5Zip function
   * @param {Object} files - Object mapping file paths to file data
   * @returns {Promise<Object>} - Cleaned files object with flattened structure
   */
  async cleanArchiveFiles(files) {
    // Find common root directory using existing utility
    const commonRoot = findCommonRoot(files);

    if (!commonRoot) {
      return files;
    }

    return remapFiles(files, commonRoot);
  }
}

class H5PConversionHandler extends ArchiveProcessingBaseHandler {
  static EXTENSIONS = new Set([FILE_FORMATS.H5P]);
  static FILE_TYPE = 'H5P';

  async validateArchive(file) {
    const archive = await this.openAndVerifyArchive(file);

    // Validate h5p.json
    const h5pText = this.getFileTextFromArchive(archive, 'h5p.json');
    try {
      JSON.parse(h5pText);
    } catch (jsonError) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid H5P file, h5p.json is not valid JSON.`,
      );
    }

    // Validate content/content.json
    const contentText = this.getFileTextFromArchive(archive, 'content/content.json');
    try {
      JSON.parse(contentText);
    } catch (jsonError) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid H5P file, content/content.json is not valid JSON.`,
      );
    }
  }
}

class EPUBConversionHandler extends ArchiveProcessingBaseHandler {
  static EXTENSIONS = new Set([FILE_FORMATS.EPUB]);
  static FILE_TYPE = 'EPUB';

  validateMimetype(archive, file) {
    const mimetypeText = this.getFileTextFromArchive(archive, 'mimetype').trim();
    if (mimetypeText !== 'application/epub+zip') {
      throw new InvalidFileException(
        `File ${file.name} is not a valid EPUB file, mimetype is incorrect.`,
      );
    }
  }

  getOpfPath(archive, file) {
    // Read the container manifest to get the path to the OPF file
    const containerText = this.getFileTextFromArchive(archive, 'META-INF/container.xml');

    try {
      const parser = new DOMParser();
      const containerDoc = parser.parseFromString(containerText, 'application/xml');

      // Check for parser errors
      const parseErrors = containerDoc.getElementsByTagName('parsererror');
      if (parseErrors.length > 0) {
        throw new InvalidFileException(
          `File ${file.name} is not a valid EPUB file, container manifest is not well-formed.`,
        );
      }

      const rootfiles = containerDoc.getElementsByTagName('rootfile');
      if (rootfiles.length === 0) {
        throw new InvalidFileException(
          `File ${file.name} is not a valid EPUB file, rootfile is missing from container manifest.`,
        );
      }

      const opfPath = rootfiles[0].getAttribute('full-path');
      if (!opfPath) {
        throw new InvalidFileException(
          `File ${file.name} is not a valid EPUB file, rootfile path is empty.`,
        );
      }

      return opfPath;
    } catch (error) {
      if (error instanceof InvalidFileException) {
        throw error;
      }
      throw new InvalidFileException(
        `File ${file.name} is not a valid EPUB file, container manifest is not well-formed.`,
      );
    }
  }

  validateOpf(archive, file, opfPath) {
    // Read and validate the OPF file
    const opfText = this.getFileTextFromArchive(archive, opfPath);

    try {
      const parser = new DOMParser();
      const opfDoc = parser.parseFromString(opfText, 'application/xml');

      // Check for parser errors
      const parseErrors = opfDoc.getElementsByTagName('parsererror');
      if (parseErrors.length > 0) {
        throw new InvalidFileException(
          `File ${file.name} is not a valid EPUB file, OPF file is not well-formed.`,
        );
      }

      const manifest = opfDoc.getElementsByTagName('manifest');
      if (manifest.length === 0) {
        throw new InvalidFileException(
          `File ${file.name} is not a valid EPUB file, manifest is missing from OPF.`,
        );
      }
    } catch (error) {
      if (error instanceof InvalidFileException) {
        throw error;
      }
      throw new InvalidFileException(
        `File ${file.name} is not a valid EPUB file, OPF file is not well-formed.`,
      );
    }
  }

  async validateArchive(file) {
    const archive = await this.openAndVerifyArchive(file);

    this.validateMimetype(archive, file);
    const opfPath = this.getOpfPath(archive, file);
    this.validateOpf(archive, file, opfPath);
  }
}

class KPUBConversionHandler extends ArchiveProcessingBaseHandler {
  static EXTENSIONS = new Set([FILE_FORMATS.KPUB]);
  static FILE_TYPE = 'KPUB';

  async validateArchive(file) {
    const archive = await this.openAndVerifyArchive(file);

    const doc = this.validateIndexHtmlBody(archive, file);

    // Check for inline <script> tags
    if (doc.getElementsByTagName('script').length > 0) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid KPUB file, inline JavaScript (<script> tags) is not allowed.`,
      );
    }

    // Check for disallowed file types
    for (const filename of Object.keys(archive.files)) {
      const lowerName = filename.toLowerCase();
      if (lowerName.endsWith('.js')) {
        throw new InvalidFileException(
          `File ${file.name} is not a valid KPUB file, JavaScript files (.js) are not allowed.`,
        );
      }
      if (lowerName.endsWith('.css')) {
        throw new InvalidFileException(
          `File ${file.name} is not a valid KPUB file, external CSS files (.css) are not allowed.`,
        );
      }
    }
  }
}

class BloomConversionHandler extends ArchiveProcessingBaseHandler {
  static EXTENSIONS = new Set([FILE_FORMATS.BLOOMPUB, FILE_FORMATS.BLOOMD]);
  static FILE_TYPE = 'Bloom';

  async validateArchive(file) {
    const archive = await this.openAndVerifyArchive(file);

    // Check meta.json exists and is valid
    const metaText = this.getFileTextFromArchive(archive, 'meta.json');

    let meta;
    try {
      meta = JSON.parse(metaText);
    } catch (jsonError) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid bloom file, meta.json is not valid JSON.`,
      );
    }

    // Check required fields in meta.json
    const requiredMetaFields = ['bookInstanceId', 'title'];
    const missingFields = requiredMetaFields.filter(field => !(field in meta));
    if (missingFields.length > 0) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid bloom file, meta.json missing required fields: ${missingFields.join(', ')}`,
      );
    }

    // Check for at least one .htm file
    const htmFiles = Object.keys(archive.files).filter(filename =>
      filename.toLowerCase().endsWith('.htm'),
    );
    if (htmFiles.length === 0) {
      throw new InvalidFileException(
        `File ${file.name} is not a valid bloom file, no .htm files found.`,
      );
    }
  }
}

class PDFValidationHandler extends ExtensionMatchingHandler {
  static EXTENSIONS = new Set([FILE_FORMATS.PDF]);

  async handleFile(file) {
    // Check PDF header signature first (primary validation)
    const buffer = await file.slice(0, 8).arrayBuffer();
    const header = new TextDecoder().decode(buffer);
    if (!header.startsWith('%PDF-')) {
      throw new InvalidFileException(`File ${file.name} is not a valid PDF (missing header)`);
    }

    // MIME type check is advisory — some browsers don't set it on drag-drop
    if (file.type && file.type !== 'application/pdf') {
      // eslint-disable-next-line no-console
      console.warn(`PDF file ${file.name} has unexpected MIME type: ${file.type}`);
    }

    return new FileMetadata({ file });
  }
}

class ImageConversionHandler extends ExtensionMatchingHandler {
  static SUPPORTED_IMAGE_EXTENSIONS = new Set([
    FILE_FORMATS.PNG,
    FILE_FORMATS.JPG,
    FILE_FORMATS.JPEG,
    FILE_FORMATS.GIF,
  ]);
  // In browser, we support whatever the browser supports
  static EXTENSIONS = new Set([
    ...ImageConversionHandler.SUPPORTED_IMAGE_EXTENSIONS,
    'bmp',
    'tiff',
    'tif',
    'webp',
  ]);

  async handleFile(file) {
    // Validate image (checks MIME type and loads to verify it's a real image)
    await validateImageFile(file);

    const ext = extractPathExt(file);

    // If it's already in a supported format, just validate and pass through
    if (this.constructor.SUPPORTED_IMAGE_EXTENSIONS.has(ext)) {
      return new FileMetadata({ file });
    }

    // Convert unsupported formats to PNG
    try {
      const convertedFile = await convertImageFormat(file, 'png');
      return new FileMetadata({ file: convertedFile });
    } catch (error) {
      throw new InvalidFileException(`Image conversion failed: ${error.message}`);
    }
  }
}

class SVGValidationHandler extends ExtensionMatchingHandler {
  static EXTENSIONS = new Set([FILE_FORMATS.SVG]);

  async handleFile(file) {
    if (file.type !== 'image/svg+xml' && !file.name.toLowerCase().endsWith('.svg')) {
      throw new InvalidFileException(`File ${file.name} is not an SVG file`);
    }

    // Parse and validate SVG structure
    const text = await file.text();
    if (!text.includes('<svg')) {
      throw new InvalidFileException(`File ${file.name} does not contain valid SVG markup`);
    }

    // In full implementation, would use DOMParser to validate XML structure
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(text, 'image/svg+xml');
      const parseErrors = doc.getElementsByTagName('parsererror');
      if (parseErrors.length > 0) {
        throw new InvalidFileException(`File ${file.name} contains invalid XML`);
      }
    } catch (e) {
      throw new InvalidFileException(
        `SVG file ${file.name} did not pass verification: ${e.message}`,
      );
    }

    return new FileMetadata({ file });
  }
}

class SubtitleContextMetadata extends ContextMetadata {
  constructor({ language, subtitleFormat = null } = {}) {
    super();
    this.language = language;
    this.subtitleFormat = subtitleFormat;
  }
}

class SubtitleConversionHandler extends ExtensionMatchingHandler {
  static CONTEXT_CLASS = SubtitleContextMetadata;
  static EXTENSIONS = new Set([FILE_FORMATS.VTT, ...CONVERTIBLE_FORMATS.video_subtitle]);
  static HANDLED_EXCEPTIONS = []; // InvalidSubtitleFormatError, etc.

  async handleFile(file, { language } = {}) {
    if (!language) {
      throw new InvalidFileException('Subtitles must have a language specified');
    }

    // Basic subtitle validation
    const text = await file.text();
    if (!text.trim()) {
      throw new InvalidFileException(`Subtitle file ${file.name} is empty`);
    }

    try {
      const convertedFile = await convertSubtitleToVTT(file, language);
      return new FileMetadata({
        file: convertedFile,
        language,
      });
    } catch (error) {
      throw new InvalidFileException(`Subtitle conversion failed: ${error.message}`);
    }
  }
}

class ConversionStageHandler extends StageHandler {
  static STAGE = 'CONVERT';
  static DEFAULT_CHILDREN = [
    SubtitleConversionHandler,
    SVGValidationHandler,
    PDFValidationHandler,
    ImageConversionHandler,
    BloomConversionHandler,
    EPUBConversionHandler,
    H5PConversionHandler,
    HTML5ConversionHandler,
    KPUBConversionHandler,
    VideoCompressionHandler,
    AudioCompressionHandler,
  ];
}

export {
  FILE_FORMATS,
  CONVERTIBLE_FORMATS,
  VideoCompressionContextMetadata,
  VideoCompressionHandler,
  AudioCompressionContextMetadata,
  AudioCompressionHandler,
  ArchiveProcessingContextMetadata,
  ArchiveProcessingBaseHandler,
  HTML5ConversionHandler,
  KPUBConversionHandler,
  H5PConversionHandler,
  EPUBConversionHandler,
  BloomConversionHandler,
  PDFValidationHandler,
  ImageConversionHandler,
  SVGValidationHandler,
  SubtitleContextMetadata,
  SubtitleConversionHandler,
  ConversionStageHandler,
};
