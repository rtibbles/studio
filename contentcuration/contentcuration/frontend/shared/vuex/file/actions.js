import { storageUrl } from './utils';
import { File } from 'shared/data/resources';
import client from 'shared/client';
import { fileErrors, NOVALUE } from 'shared/constants';
import FormatPresetsMap from 'shared/leUtils/FormatPresets';
import { hexToBase64 } from 'shared/utils/files/utils/encoding';

export function loadFiles(context, params = {}) {
  return File.where(params).then(files => {
    context.commit('ADD_FILES', files);
    return files;
  });
}

export function loadFile(context, id) {
  return File.get(id)
    .then(file => {
      context.commit('ADD_FILE', file);
      return file;
    })
    .catch(() => {
      return;
    });
}

function generateFileData({
  checksum = NOVALUE,
  file_size = NOVALUE,
  file_on_disk = NOVALUE,
  contentnode = NOVALUE,
  assessment_item = NOVALUE,
  slideshow_slide = NOVALUE,
  file_format = NOVALUE,
  preset = NOVALUE,
  language = NOVALUE,
  original_filename = NOVALUE,
  source_url = NOVALUE,
  error = NOVALUE,
} = {}) {
  const fileData = {};
  if (checksum !== NOVALUE) {
    fileData.checksum = checksum;
  }
  if (file_size !== NOVALUE) {
    fileData.file_size = file_size;
  }
  if (file_on_disk !== NOVALUE) {
    fileData.file_on_disk = file_on_disk;
    fileData.url = file_on_disk;
  }
  if (contentnode !== NOVALUE) {
    fileData.contentnode = contentnode;
  }
  if (assessment_item !== NOVALUE) {
    fileData.assessment_item = assessment_item;
  }
  if (slideshow_slide !== NOVALUE) {
    fileData.slideshow_slide = slideshow_slide;
  }
  if (file_format !== NOVALUE) {
    fileData.file_format = file_format;
  }
  if (preset !== NOVALUE) {
    fileData.preset = (preset || {}).id || preset;
  }
  if (language !== NOVALUE) {
    fileData.language = (language || {}).id || language;
  }
  if (original_filename !== NOVALUE) {
    fileData.original_filename = original_filename;
  }
  if (source_url !== NOVALUE) {
    fileData.source_url = source_url;
  }
  if (error !== NOVALUE) {
    fileData.error = error;
  }
  return fileData;
}

export function updateFile(context, { id, ...payload }) {
  if (!id) {
    throw ReferenceError('id must be defined to update a file');
  }
  const fileData = generateFileData(payload);

  context.commit('ADD_FILE', { id, ...fileData });
  return File.update(id, fileData).then(() => {
    // Remove files with same preset/language combination
    if (fileData.contentnode) {
      const presetObj = FormatPresetsMap.get(fileData.preset);
      const files = context.getters.getContentNodeFiles(fileData.contentnode);
      for (const f of files) {
        if (
          f.preset.id === presetObj.id &&
          (!presetObj.multi_language || f.language.id === fileData.language) &&
          f.id !== id
        ) {
          context.dispatch('deleteFile', f);
        }
      }
    }
    return { id, ...fileData };
  });
}

export function deleteFile(context, file) {
  return File.delete(file.id).then(() => {
    context.commit('REMOVE_FILE', file);
  });
}

export { hexToBase64 };

export function uploadFileToStorage(
  context,
  { id, file_format, mightSkip, checksum, file, url, contentType },
) {
  return (mightSkip ? client.head(storageUrl(checksum, file_format)) : Promise.reject())
    .then(() => {
      context.commit('ADD_FILE', {
        id,
        loaded: file.size,
        total: file.size,
      });
    })
    .catch(() => {
      return client
        .put(url, file, {
          headers: {
            'Content-Type': contentType,
            'Content-MD5': hexToBase64(checksum),
          },
          onUploadProgress: progressEvent => {
            context.commit('ADD_FILE', {
              id,
              // Always assign loaded to a maximum of 1 less than the total
              // to prevent progress being shown as 100% until the upload has
              // completed
              loaded: Math.min(progressEvent.loaded, progressEvent.total - 1),
              total: progressEvent.total,
            });
          },
        })
        .then(() => {
          // Set download progress to 100% now as we have confirmation of the
          // completion of the file upload by the put request completing.
          context.commit('ADD_FILE', {
            id,
            loaded: file.size,
            total: file.size,
          });
        });
    });
}

/**
 * @return {Promise<{uploadPromise: Promise, fileObject: Object}>}
 */
export async function uploadFile(context, fileMetadata) {
  if (!fileMetadata || typeof fileMetadata.toDict !== 'function') {
    throw new Error('uploadFile: argument must be a FileMetadata instance with a toDict() method');
  }

  try {
    const processedFile = fileMetadata.file;
    const metadata = fileMetadata.toDict();

    // Pipeline already uploaded — use server file data directly
    if (fileMetadata.serverFileData) {
      const serverFile = fileMetadata.serverFileData;
      serverFile.metadata = metadata;
      const fileObject = {
        ...serverFile,
        loaded: processedFile?.size || 0,
        total: processedFile?.size || 0,
      };
      context.commit('ADD_FILE', fileObject);

      // Asynchronously generate file preview
      if (processedFile) {
        setTimeout(() => {
          const reader = new FileReader();
          reader.readAsDataURL(processedFile);
          reader.onloadend = () => {
            if (reader.result) {
              context.commit('ADD_FILE', {
                id: serverFile.id,
                previewSrc: reader.result,
              });
            }
          };
        }, 0);
      }

      return { fileObject, uploadPromise: Promise.resolve(fileObject) };
    }

    // Fallback: upload not done by pipeline
    const uploadData = await File.uploadUrl({
      size: processedFile.size,
      type: processedFile.type,
      name: fileMetadata.originalFilename,
      ...metadata,
    }).catch(error => {
      let errorType = fileErrors.UPLOAD_FAILED;
      if (error.response && error.response.status === 412) {
        errorType = fileErrors.NO_STORAGE;
      }
      throw errorType;
    });

    uploadData.file.metadata = metadata;
    const fileObject = {
      ...uploadData.file,
      loaded: 0,
      total: processedFile.size,
    };
    context.commit('ADD_FILE', fileObject);

    // Asynchronously generate file preview
    setTimeout(() => {
      const reader = new FileReader();
      reader.readAsDataURL(processedFile);
      reader.onloadend = () => {
        if (reader.result) {
          context.commit('ADD_FILE', {
            id: uploadData.file.id,
            previewSrc: reader.result,
          });
        }
      };
    }, 0);

    const uploadPromise = context
      .dispatch('uploadFileToStorage', {
        id: fileObject.id,
        checksum: metadata.checksum,
        file: processedFile,
        file_format: metadata.file_format,
        url: uploadData.uploadURL,
        contentType: uploadData.mimetype,
        mightSkip: uploadData.might_skip,
      })
      .then(() => fileObject)
      .catch(() => {
        context.commit('ADD_FILE', {
          id: fileObject.id,
          loaded: 0,
          error: fileErrors.UPLOAD_FAILED,
        });
        throw fileErrors.UPLOAD_FAILED;
      });

    return { fileObject, uploadPromise };
  } catch (error) {
    const errorType = Object.values(fileErrors).includes(error) ? error : fileErrors.UPLOAD_FAILED;
    const dict = fileMetadata.toDict ? fileMetadata.toDict() : {};

    const fileObject = {
      checksum: null,
      loaded: 0,
      total: fileMetadata.file?.size || 0,
      file_size: fileMetadata.file?.size || 0,
      original_filename: fileMetadata.file?.name || fileMetadata.originalFilename || null,
      file_format: dict.file_format || null,
      preset: fileMetadata.preset || null,
      error: errorType,
    };
    context.commit('ADD_FILE', fileObject);
    // Use a deferred rejection so callers have a chance to attach .catch()
    // before Node's unhandled rejection detection fires.
    const uploadPromise = new Promise((_, reject) => setTimeout(() => reject(errorType), 0));
    return { fileObject, uploadPromise };
  }
}

export function getAudioData(context, url) {
  return new Promise((resolve, reject) => {
    client
      .get(url, { responseType: 'arraybuffer' })
      .then(response => {
        const audioContext = new AudioContext();
        audioContext
          .decodeAudioData(response.data, buffer => {
            resolve(buffer.getChannelData(0));
          })
          .catch(reject);
      })
      .catch(reject);
  });
}

export function downloadFile(context, { url, fileName }) {
  const anchor = document.createElement('a');
  anchor.download = fileName;
  anchor.href = url;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
