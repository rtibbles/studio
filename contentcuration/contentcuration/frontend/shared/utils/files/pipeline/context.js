/**
 * JavaScript port of ricecooker.utils.pipeline.context
 * Context and metadata classes for the pipeline system
 */

function recursiveUpdate(target, source) {
  const result = { ...target };
  for (const [k, v] of Object.entries(source)) {
    if (k in result && typeof v === 'object' && v !== null && !Array.isArray(v)) {
      result[k] = recursiveUpdate(result[k], v);
    } else {
      result[k] = v;
    }
  }
  return result;
}

class ContentNodeMetadata {
  constructor({
    title = null,
    description = null,
    thumbnail = null,
    license = null,
    licenseDescription = null,
    author = null,
    aggregator = null,
    copyrightHolder = null,
    provider = null,
    gradeLevels = null,
    categories = null,
    resourceTypes = null,
    learningActivities = null,
    accessibilityLabels = null,
    learnerNeeds = null,
    role = null,
    kind = null,
    extraFields = null,
  } = {}) {
    this.title = title;
    this.description = description;
    this.thumbnail = thumbnail;
    this.license = license;
    this.licenseDescription = licenseDescription;
    this.author = author;
    this.aggregator = aggregator;
    this.copyrightHolder = copyrightHolder;
    this.provider = provider;
    this.gradeLevels = gradeLevels;
    this.categories = categories;
    this.resourceTypes = resourceTypes;
    this.learningActivities = learningActivities;
    this.accessibilityLabels = accessibilityLabels;
    this.learnerNeeds = learnerNeeds;
    this.role = role;
    this.kind = kind;
    this.extraFields = extraFields;
  }
}

class FileMetadata {
  constructor({
    file = null,
    originalFilename = null,
    language = null,
    duration = null,
    preset = null,
    contentNodeMetadata = null,
    checksum = null,
    serverFileData = null,
  } = {}) {
    // File/Blob object instead of path
    this.file = file;
    this.originalFilename = originalFilename;
    this.language = language;
    this.duration = duration;
    this.preset = preset;
    this.contentNodeMetadata = contentNodeMetadata;
    this.checksum = checksum;
    this.serverFileData = serverFileData;
  }

  toDict() {
    const RUNTIME_ONLY = new Set(['file', 'serverFileData']);
    const result = {};
    for (const [key, value] of Object.entries(this)) {
      if (value !== null && value !== undefined && !RUNTIME_ONLY.has(key)) {
        result[key] = value;
      }
    }
    if (this.originalFilename) {
      result['file_format'] = this.originalFilename.split('.').pop().toLowerCase();
    }
    return result;
  }

  merge(other) {
    const newDict = recursiveUpdate(this.toDict(), other.toDict());
    const merged = new this.constructor(newDict);
    merged.file = other.file ?? this.file;
    merged.serverFileData = other.serverFileData ?? this.serverFileData;
    return merged;
  }
}

class ContextMetadata {
  toDict() {
    const result = {};
    for (const [key, value] of Object.entries(this)) {
      if (value !== null && value !== undefined) {
        result[key] = value;
      }
    }
    return result;
  }
}

export { ContentNodeMetadata, FileMetadata, ContextMetadata };
