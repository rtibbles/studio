<template>

  <div class="renderer">
    <VLayout
      :key="fileId"
      :class="{ fullscreen }"
    >
      <VCard
        v-if="!file"
        flat
        class="message-card"
      >
        <VLayout
          align-center
          justify-center
          fill-height
        >
          {{ $tr('noFileText') }}
        </VLayout>
      </VCard>
      <VCard
        v-else-if="file.uploading || file.error"
        flat
        class="message-card"
      >
        <VLayout
          align-center
          justify-center
          fill-height
          data-test="progress"
        >
          <FileStatus
            :fileId="file.id"
            large
          />
        </VLayout>
      </VCard>
      <VFlex v-else>
        <!--
          ContentViewer is registered globally on the Vue instance shared with
          the Kolibri core frontend bundle, and renders the node's files using
          the Kolibri content renderer plugins loaded by that bundle.
        -->
        <ContentViewer
          :files="files"
          @error="onError"
          @itemError="onError"
        />
      </VFlex>
    </VLayout>
  </div>

</template>


<script>

  import { mapGetters } from 'vuex';
  import FileStatus from 'shared/views/files/FileStatus';

  export default {
    name: 'ContentRenderer',
    components: {
      FileStatus,
    },
    props: {
      fileId: {
        type: String,
        required: false,
        default: null,
      },
      nodeId: {
        type: String,
        required: false,
        default: null,
      },
      fullscreen: {
        type: Boolean,
        default: false,
      },
    },
    computed: {
      ...mapGetters('file', ['getContentNodeFileById', 'getContentNodeFiles']),
      file() {
        return this.getContentNodeFileById(this.nodeId, this.fileId);
      },
      files() {
        // Map Studio's file metadata to the shape the Kolibri content
        // renderers expect (see contentViewerProps in
        // kolibri/composables/useContentViewer).
        const files = this.nodeId ? this.getContentNodeFiles(this.nodeId) : [];
        return files.map(file => ({
          storage_url: file.url,
          id: file.id,
          priority: file.preset ? file.preset.order : 0,
          available: true,
          file_size: file.file_size,
          checksum: file.checksum,
          extension: file.file_format,
          preset: file.preset ? file.preset.id : null,
          lang: file.language || null,
          supplementary: file.preset ? file.preset.supplementary : false,
          thumbnail: file.preset ? file.preset.thumbnail : false,
        }));
      },
    },
    methods: {
      onError(error) {
        // The viewer displays its own error state; log for diagnosis.
        // eslint-disable-next-line no-console
        console.error('Error rendering content preview', error);
      },
    },
    $trs: {
      noFileText: 'Select a file to preview',
    },
  };

</script>


<style lang="scss" scoped>

  $max-height: calc(100vh - 96px);

  .renderer {
    position: relative;
    width: 100%;
  }

  .v-card {
    width: 100%;
    outline: none;
  }

  .v-card,
  .v-card > .layout {
    min-height: 200px;
    max-height: $max-height;
  }

  .message-card {
    /* stylelint-disable-next-line custom-property-pattern */
    border-color: var(--v-greyBorder-base) !important;
    border-style: solid;
    border-width: 1px;
  }

  .fullscreen {
    min-height: $max-height;

    .v-card {
      min-height: $max-height;
    }
  }

</style>
