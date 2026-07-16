<template>

  <div>
    <slot
      :openFileDialog="openFileDialog"
      :handleFiles="handleFiles"
    >
      <FileDropzone
        v-if="allowDrop"
        :disabled="readonly"
        @dropped="handleFiles"
        @click="openFileDialog"
      />
    </slot>
    <input
      v-if="!readonly"
      ref="fileUpload"
      style="display: none"
      type="file"
      :accept="acceptedFileTypes"
      :multiple="allowMultiple"
      data-test="upload-dialog"
      @change="handleFiles($event.target.files)"
    >
    <KModal
      v-if="showUnsupportedFilesAlert"
      :title="$tr('unsupportedFilesHeader')"
      :submitText="$tr('closeButtonLabel')"
      @submit="showUnsupportedFilesAlert = false"
    >
      <p>{{ unsupportedFilesText }}</p>
    </KModal>
    <KModal
      v-if="showTooLargeFilesAlert"
      :title="$tr('tooLargeFilesHeader')"
      :submitText="$tr('closeButtonLabel')"
      @submit="showTooLargeFilesAlert = false"
    >
      <p>
        {{
          $tr('maxFileSizeText', {
            count: tooLargeFiles.length,
            size: formatFileSize(maxFileSize),
          })
        }}
      </p>
    </KModal>
    <KModal
      v-if="showUploadFailedAlert"
      :title="$tr('uploadFailedHeader')"
      :submitText="$tr('closeButtonLabel')"
      @submit="showUploadFailedAlert = false"
    >
      <p>
        {{
          $tr('uploadFailedText', {
            count: uploadFailedFiles.length,
          })
        }}
      </p>
    </KModal>
    <KModal
      v-if="showStorageExceededAlert"
      :title="$tr('noStorageHeader')"
      :submitText="$tr('closeButtonLabel')"
      @submit="showStorageExceededAlert = false"
    >
      <div class="storage-alert">
        <p>
          {{ $tr('remainingStorage', { size: formatFileSize(availableSpace) }) }}
        </p>
        <div
          class="storage-usage"
          :style="{ color: $themeTokens.annotation }"
        >
          <FileStorage />
        </div>
      </div>
    </KModal>
  </div>

</template>


<script>

  import { mapActions, mapGetters } from 'vuex';
  import uniq from 'lodash/uniq';
  import flatMap from 'lodash/flatMap';
  import isFunction from 'lodash/isFunction';

  import FileStorage from './FileStorage';
  import FileDropzone from './FileDropzone';
  import { MAX_FILE_SIZE, fileErrors } from 'shared/constants';
  import { fileSizeMixin } from 'shared/mixins';

  import { FormatPresetsList } from 'shared/leUtils/FormatPresets';
  import { FilePipeline } from 'shared/utils/files/pipeline/index.js';

  /** Singleton — lazily created on first use for worker pool reuse. */
  let pipeline = null;
  let pipelineRefCount = 0;

  function acquirePipeline() {
    if (!pipeline) {
      // Processing only — the upload itself goes through the vuex file
      // actions so upload progress is tracked in the store.
      pipeline = new FilePipeline(null, { upload: false });
    }
    pipelineRefCount++;
    return pipeline;
  }

  function releasePipeline() {
    pipelineRefCount--;
    if (pipelineRefCount <= 0 && pipeline) {
      pipeline.terminate();
      pipeline = null;
      pipelineRefCount = 0;
    }
  }

  /** Force-terminate the pipeline singleton regardless of refCount. */
  export function destroyPipeline() {
    if (pipeline) {
      pipeline.terminate();
      pipeline = null;
    }
    pipelineRefCount = 0;
  }

  function getPipeline() {
    return pipeline;
  }

  export default {
    name: 'Uploader',
    components: {
      FileStorage,
      FileDropzone,
    },
    mixins: [fileSizeMixin],
    props: {
      readonly: {
        type: Boolean,
        default: false,
      },
      presetID: {
        type: String,
        required: false,
        default: null,
      },
      allowDrop: {
        type: Boolean,
        default: true,
      },
      allowMultiple: {
        type: Boolean,
        default: false,
      },
      displayOnly: {
        type: Boolean,
        default: false,
      },
      uploadingHandler: {
        type: Function,
        required: false,
        default: () => {},
      },
      uploadCompleteHandler: {
        type: Function,
        required: false,
        default: () => {},
      },
      // Extra context passed to the file pipeline (e.g. language for
      // subtitle conversion). Null/undefined values are dropped.
      pipelineContext: {
        type: Object,
        required: false,
        default: () => ({}),
      },
    },
    data() {
      return {
        unsupportedFiles: [],
        tooLargeFiles: [],
        uploadFailedFiles: [],
        showUnsupportedFilesAlert: false,
        showTooLargeFilesAlert: false,
        showStorageExceededAlert: false,
        showUploadFailedAlert: false,
      };
    },
    computed: {
      ...mapGetters(['availableSpace']),
      ...mapGetters('file', ['getFileUpload']),
      acceptedFiles() {
        return FormatPresetsList.filter(fp =>
          this.presetID
            ? this.presetID === fp.id
            : !fp.supplementary && (!this.displayOnly || fp.display),
        );
      },
      acceptedFileTypes() {
        return uniq(
          flatMap(this.acceptedFiles, f => f.associated_mimetypes).concat(
            this.acceptedExtensions.map(ext => `.${ext}`),
          ),
        ).join(',');
      },
      acceptedExtensions() {
        return uniq(flatMap(this.acceptedFiles, f => f.allowed_formats));
      },
      unsupportedFilesText() {
        return this.$tr('unsupportedFilesText', {
          count: this.unsupportedFiles.length,
          extensions: this.acceptedExtensions.join(this.$tr('listDelimiter')),
          extensionCount: this.acceptedExtensions.length,
        });
      },
      maxFileSize() {
        return MAX_FILE_SIZE;
      },
    },
    created() {
      acquirePipeline();
      this.fetchUserStorage();
    },
    beforeDestroy() {
      releasePipeline();
    },
    methods: {
      ...mapActions(['fetchUserStorage']),
      ...mapActions('file', ['uploadFile']),
      openFileDialog() {
        if (!this.readonly) {
          this.$refs.fileUpload.click();
        }
      },
      pipelineContextForFile() {
        const context = { preset: this.presetID, ...this.pipelineContext };
        return Object.fromEntries(
          Object.entries(context).filter(([, value]) => value !== null && value !== undefined),
        );
      },
      async processFiles(files) {
        const context = this.pipelineContextForFile();
        const promises = Array.from(files).map(async file => {
          // Check extension before sending through pipeline
          const ext = (file.name || '').split('.').pop().toLowerCase();
          if (!this.acceptedExtensions.includes(ext)) {
            return { file, error: new Error(fileErrors.UNSUPPORTED_FORMAT) };
          }

          try {
            const fileMetadataList = await getPipeline().execute(file, context);
            const result = fileMetadataList[0];
            // Post-processing size check (the pipeline no longer uploads,
            // so the upload stage's size guard does not run here)
            if (result.file && result.file.size >= MAX_FILE_SIZE) {
              return { file, error: new Error(fileErrors.TOO_LARGE) };
            }
            return result;
          } catch (error) {
            return { file, error };
          }
        });
        return Promise.all(promises);
      },
      async handleFiles(files) {
        this.$emit('upload');

        if (!this.readonly) {
          files = this.allowMultiple ? files : [files[0]];

          // Pre-flight storage check
          const totalSize = Array.from(files).reduce((sum, f) => sum + (f.size || 0), 0);
          if (totalSize > this.availableSpace) {
            await this.fetchUserStorage();
            this.showStorageExceededAlert = true;
            this.resetFileInput();
            return;
          }

          // Process files through pipeline (compress + upload happens in workers)
          const processedResults = await this.processFiles(files);

          // Separate successes from failures
          this.unsupportedFiles = [];
          this.tooLargeFiles = [];
          this.uploadFailedFiles = [];
          const validResults = [];
          let storageExceeded = false;

          for (const result of processedResults) {
            if (result.error) {
              if (result.error.message === fileErrors.NO_STORAGE) {
                storageExceeded = true;
              } else if (result.error.message === fileErrors.TOO_LARGE) {
                this.tooLargeFiles.push(result.file);
              } else if (
                result.error.message === fileErrors.UPLOAD_FAILED ||
                result.error.message === fileErrors.CHECKSUM_HASH_FAILED
              ) {
                this.uploadFailedFiles.push(result.file);
              } else {
                this.unsupportedFiles.push(result.file);
              }
            } else {
              validResults.push(result);
            }
          }

          if (storageExceeded) {
            await this.fetchUserStorage();
            this.showStorageExceededAlert = true;
          }
          if (this.tooLargeFiles.length) {
            this.showTooLargeFilesAlert = true;
          }
          if (this.uploadFailedFiles.length) {
            this.showUploadFailedAlert = true;
          }
          if (this.unsupportedFiles.length) {
            this.showUnsupportedFilesAlert = true;
          }

          // Create file objects in Vuex store
          const fileUploads = await Promise.all(
            validResults.map(result => this.uploadFile(result).catch(() => null)),
          ).then(uploads => uploads.filter(Boolean));

          const objects = fileUploads.map(f => f.fileObject).filter(f => !f.error);
          if (fileUploads.length) {
            for (const fileUpload of fileUploads) {
              fileUpload.uploadPromise
                .then(fileObject => {
                  if (isFunction(this.uploadCompleteHandler)) {
                    this.uploadCompleteHandler(this.getFileUpload(fileObject.id));
                  }
                })
                .catch(() => {});
            }
            if (isFunction(this.uploadingHandler)) {
              this.uploadingHandler(this.allowMultiple ? objects : objects[0]);
            }
          }
          this.resetFileInput();
          return objects;
        }
      },
      resetFileInput() {
        this.$refs.fileUpload.value = '';
      },
    },
    $trs: {
      unsupportedFilesHeader: 'Unsupported files',
      unsupportedFilesText:
        '{count, plural,\n =1 {# file will not be uploaded.}\n other {# files will not be uploaded.}} \n {extensionCount, plural,\n =1 {Supported file type is}\n other {Supported file types are}} {extensions}',
      listDelimiter: ', ',
      noStorageHeader: 'Not enough space',
      remainingStorage: 'Remaining storage: {size}',
      tooLargeFilesHeader: 'Max file size exceeded',
      maxFileSizeText:
        '{count, plural,\n =1 {# file will not be uploaded.}\n other {# files will not be uploaded.}} File size must be under {size}',
      uploadFailedHeader: 'Upload failed',
      uploadFailedText:
        '{count, plural,\n =1 {# file could not be uploaded.}\n other {# files could not be uploaded.}} Please try again.',
      closeButtonLabel: 'OK',
    },
  };

</script>


<style lang="scss" scoped>

  .storage-alert {
    font-size: 12pt;
  }

  .storage-usage {
    margin-top: -5px;
    font-size: 10pt;
  }

</style>
