import { getTipTapEditorStrings } from '../TipTapEditorStrings';
import { storageUrl } from 'shared/vuex/file/utils';
import { fileErrors } from 'shared/constants';
import { FormatPresetsNames } from 'shared/leUtils/FormatPresets';
import { FilePipeline } from 'shared/utils/files/pipeline/index.js';

const MAX_FILE_SIZE_MB = 10;
// see: shared/leUtils/FormatPresets.js
const ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/svg+xml'];

const {
  noFileProvided$,
  invalidFileType$,
  fileTooLarge$,
  fileSizeUnit$,
  failedToProcessImage$,
  noEnoughStorageSpace$,
} = getTipTapEditorStrings();

/**
 * Validates a file based on type, size, and available storage.
 * @param {File} file - The file to validate.
 * @param {number} availableSpace - Available storage space in bytes.
 * @returns {{isValid: boolean, error?: string}}
 */
function validateFile(file, availableSpace = null) {
  if (!file) {
    return { isValid: false, error: noFileProvided$() };
  }

  if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
    return {
      isValid: false,
      error: invalidFileType$() + ACCEPTED_MIME_TYPES.join(', '),
    };
  }

  if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
    return {
      isValid: false,
      error: fileTooLarge$() + MAX_FILE_SIZE_MB + fileSizeUnit$(),
    };
  }

  if (availableSpace !== null && file.size > availableSpace) {
    return {
      isValid: false,
      error: noEnoughStorageSpace$(),
    };
  }

  return { isValid: true };
}

/** Singleton — lazily created on first use for worker pool reuse. */
let pipeline = null;
let idleTimer = null;
const IDLE_TIMEOUT_MS = 60000;

function resetIdleTimer() {
  if (idleTimer) {
    clearTimeout(idleTimer);
  }
  idleTimer = setTimeout(() => {
    if (pipeline) {
      pipeline.terminate();
      pipeline = null;
    }
    idleTimer = null;
  }, IDLE_TIMEOUT_MS);
}

function getPipeline() {
  if (!pipeline) {
    pipeline = new FilePipeline();
  }
  resetIdleTimer();
  return pipeline;
}

/**
 * Main file processing function that uploads to server.
 * Adapted from uploadFile action but simplified for image-specific use.
 * @param {File} file - The image file to process.
 * @param {Object} context - Vue component context with $store access.
 * @returns {Promise<{src: string, width: number, height: number, file: File, id: string}>}
 */
async function processFile(file, context = null) {
  let availableSpace = null;

  // Get available space if context is provided
  if (context && context.$store) {
    await context.$store.dispatch('fetchUserStorage');
    availableSpace = context.$store.getters.availableSpace;
  }

  const validation = validateFile(file, availableSpace);
  if (!validation.isValid) {
    throw new Error(validation.error);
  }

  try {
    // Process file through the pipeline (includes upload)
    const pipelineContext = { preset: FormatPresetsNames.EXERCISE_IMAGE };
    const fileMetadataList = await getPipeline().execute(file, pipelineContext);

    // Pipeline returns a list, take the first (primary) result
    const primaryFileMetadata = fileMetadataList[0];
    const processedFile = primaryFileMetadata.file;
    const checksum = primaryFileMetadata.checksum;
    const metadata = primaryFileMetadata.toDict();

    const fileObject = {
      ...primaryFileMetadata.serverFileData,
      metadata,
    };

    return {
      src: storageUrl(checksum, metadata.file_format),
      width: metadata.width || null,
      height: metadata.height || null,
      file: processedFile,
      id: fileObject.id,
      checksum,
      fileObject,
    };
  } catch (error) {
    // Handle specific error types
    if (error.message === fileErrors.NO_STORAGE) {
      throw new Error('Not enough storage space available');
    } else if (error.message === fileErrors.CHECKSUM_HASH_FAILED) {
      throw new Error('Failed to process file checksum');
    } else if (Object.values(fileErrors).includes(error.message)) {
      throw new Error(failedToProcessImage$() + ': ' + error.message);
    } else {
      throw new Error(failedToProcessImage$() + ': ' + error.message);
    }
  }
}

export function destroyPipeline() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  if (pipeline) {
    pipeline.terminate();
    pipeline = null;
  }
}

const EditorImageProcessor = {
  ACCEPTED_MIME_TYPES,
  processFile,
};

export default EditorImageProcessor;
