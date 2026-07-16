/**
 * JavaScript port of ricecooker.utils.pipeline.extract_metadata
 * Metadata extraction handlers for browser environment
 */

// Import utility functions
import { extractAudioMetadata } from '../utils/audio.js';
import { extractVideoMetadata } from '../utils/videos.js';
import { findFirstHtml } from '../utils/archives.js';

// Import utilities from the existing codebase
import { getH5PMetadata } from '../utils/h5p.js';
import { FILE_FORMATS, CONVERTIBLE_FORMATS } from './convert.js';
import { ContentNodeMetadata, ContextMetadata, FileMetadata } from './context.js';
import { ExtensionMatchingHandler, StageHandler, extractPathExt } from './file_handler.js';
import { FormatPresetsList } from 'shared/leUtils/FormatPresets';

const PRESETS_FROM_EXTENSIONS = FormatPresetsList.reduce((map, value) => {
  if (value.display) {
    value.allowed_formats.forEach(format => {
      if (!map[format]) {
        map[format] = [];
      }
      map[format].push(value.id);
    });
  }
  return map;
}, {});

// Content kinds from presets (simplified)
const KIND_FROM_PRESET = {};

for (const preset of FormatPresetsList) {
  KIND_FROM_PRESET[preset.id] = preset.kind_id;
}

class MetadataExtractorContextMetadata extends ContextMetadata {
  constructor({ preset = null } = {}) {
    super();
    this.preset = preset;
  }
}

class MetadataExtractor extends ExtensionMatchingHandler {
  static CONTEXT_CLASS = MetadataExtractorContextMetadata;

  async inferMetadata() {
    // Base implementation returns empty metadata
    return {};
  }

  async inferPreset(file) {
    const ext = extractPathExt(file);
    return PRESETS_FROM_EXTENSIONS[ext]?.[0] || null;
  }

  async handleFile(file, { preset: contextPreset = null } = {}) {
    const metadata = await this.inferMetadata(file);
    // An explicitly requested preset (e.g. Uploader presetID) takes priority
    // over extension-based inference, which is ambiguous when several presets
    // share an extension (high_res_video vs low_res_video).
    const preset = contextPreset || (await this.inferPreset(file));

    if (preset && !metadata.preset) {
      metadata.preset = preset;
    }
    if (metadata.preset) {
      const kind = KIND_FROM_PRESET[metadata.preset];
      if (kind) {
        if (!metadata.contentNodeMetadata) {
          metadata.contentNodeMetadata = new ContentNodeMetadata();
        }
        metadata.contentNodeMetadata.kind = kind;
      }
    }

    // Emit content node metadata as part of progress
    this.emitProgress({
      stageProgress: 1,
      contentNodeMetadata: metadata.contentNodeMetadata,
    });

    return new FileMetadata(metadata);
  }
}

class AudioMetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set([FILE_FORMATS.MP3, ...CONVERTIBLE_FORMATS.audio]);

  async inferMetadata(file) {
    try {
      return await extractAudioMetadata(file);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('Audio metadata extraction failed:', error);
      return {};
    }
  }

  async inferPreset(file) {
    const ext = extractPathExt(file);

    // For convertible formats, return preset for target format (MP3)
    if (CONVERTIBLE_FORMATS.audio.includes(ext)) {
      return PRESETS_FROM_EXTENSIONS[FILE_FORMATS.MP3]?.[0] || null;
    }

    // For native formats, use standard logic
    return PRESETS_FROM_EXTENSIONS[ext]?.[0] || null;
  }
}

class EPUBMetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set([FILE_FORMATS.EPUB]);

  async inferMetadata() {
    // EPUB metadata extraction would require parsing the OPF file
    // This could be implemented by reading the archive and extracting metadata
    return {
      // Could extract: title, author, language, etc. from OPF
    };
  }
}

class PDFMetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set([FILE_FORMATS.PDF]);

  async inferMetadata() {
    // PDF metadata extraction would require a PDF parser library
    return {
      // Could extract: title, author, subject, etc. from PDF metadata
    };
  }
}

class HTML5MetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set(['zip']);

  async inferMetadata(file) {
    try {
      const htmlFile = await findFirstHtml(file);
      const metadata = {};

      if (htmlFile) {
        metadata.extra_fields = metadata.extra_fields || {};
        metadata.extra_fields.options = metadata.extra_fields.options || {};
        metadata.extra_fields.options.entry = htmlFile;
      }

      return metadata;
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('HTML5 metadata extraction failed:', error);
      return {};
    }
  }
}

class KPUBMetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set([FILE_FORMATS.KPUB]);
}

class H5PMetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set([FILE_FORMATS.H5P]);

  async inferMetadata(file) {
    try {
      return await getH5PMetadata(file);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('H5P metadata extraction failed:', error);
      return {};
    }
  }
}

class BloomPubMetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set([FILE_FORMATS.BLOOMPUB, FILE_FORMATS.BLOOMD]);

  async inferMetadata() {
    // BloomPub metadata extraction would parse meta.json from the archive
    return {
      // Could extract: title, language, etc. from meta.json
    };
  }
}

class VideoMetadataExtractor extends MetadataExtractor {
  static EXTENSIONS = new Set([FILE_FORMATS.MP4, FILE_FORMATS.WEBM, ...CONVERTIBLE_FORMATS.video]);

  async inferMetadata(file) {
    try {
      return await extractVideoMetadata(file);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('Video metadata extraction failed:', error);
      return {};
    }
  }

  async inferPreset(file) {
    const ext = extractPathExt(file);

    // For convertible formats, return preset for target format (MP4)
    if (CONVERTIBLE_FORMATS.video.includes(ext)) {
      const targetFormat = FILE_FORMATS.MP4;
      return PRESETS_FROM_EXTENSIONS[targetFormat]?.[0] || null;
    }

    // For native formats, use standard logic
    return PRESETS_FROM_EXTENSIONS[ext]?.[0] || null;
  }
}

class ExtractContentMetadataStageHandler extends StageHandler {
  static STAGE = 'EXTRACT_CONTENT_METADATA';
  static DEFAULT_CHILDREN = [
    // Content metadata extractors - focus on user-facing info
    EPUBMetadataExtractor,
    H5PMetadataExtractor,
    BloomPubMetadataExtractor,
  ];
}

class ExtractTechnicalMetadataStageHandler extends StageHandler {
  static STAGE = 'EXTRACT_TECHNICAL_METADATA';
  static DEFAULT_CHILDREN = [
    // Technical metadata extractors - focus on implementation details
    AudioMetadataExtractor,
    VideoMetadataExtractor,
    HTML5MetadataExtractor,
    KPUBMetadataExtractor,
    PDFMetadataExtractor,
  ];
}

export {
  PRESETS_FROM_EXTENSIONS,
  KIND_FROM_PRESET,
  MetadataExtractor,
  AudioMetadataExtractor,
  EPUBMetadataExtractor,
  PDFMetadataExtractor,
  HTML5MetadataExtractor,
  KPUBMetadataExtractor,
  H5PMetadataExtractor,
  BloomPubMetadataExtractor,
  VideoMetadataExtractor,
  ExtractContentMetadataStageHandler,
  ExtractTechnicalMetadataStageHandler,
};
