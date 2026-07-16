/**
 * JavaScript port of ricecooker.utils.videos
 * Video compression utilities using MediaBunny
 */

import {
  Input,
  Output,
  Conversion,
  BlobSource,
  BufferTarget,
  Mp4OutputFormat,
  WebMOutputFormat,
  QUALITY_HIGH,
  ALL_FORMATS,
} from 'mediabunny';

import { extractPathExt } from '../pipeline/file_handler.js';
import { InvalidFileException, UnreadableFileException } from '../pipeline/exceptions.js';
import { FILE_FORMATS } from './constants.js';
import { FormatPresetsNames } from 'shared/leUtils/FormatPresets';

/**
 * Compress a video file using MediaBunny
 * @param {File} file - Input video file
 * @param {Object} videoSettings - Compression settings
 * @param {Function} onProgress - Progress callback function
 * @returns {File} Compressed video file
 */
async function compressVideo(file, videoSettings = {}, onProgress = null) {
  const ext = extractPathExt(file);

  // Validate that it's a video file
  if (!file.type.startsWith('video/')) {
    throw new InvalidFileException(`File ${file.name} is not a valid video file`);
  }

  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  // Determine output format - WebM stays WebM, everything else goes to MP4
  const outputFormat = ext === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat();

  const output = new Output({
    format: outputFormat,
    target: new BufferTarget(),
  });

  // Configure conversion with video settings
  const conversionOptions = {
    input,
    output,
    video: {
      codec: outputFormat instanceof Mp4OutputFormat ? 'avc' : 'vp9',
      bitrate: videoSettings.bitrate || QUALITY_HIGH,
      ...videoSettings,
    },
  };

  const conversion = await Conversion.init(conversionOptions);

  // Set up progress tracking if callback provided
  if (onProgress) {
    conversion.onProgress(progress => {
      onProgress(progress);
    });
  }

  await conversion.execute();

  const convertedBuffer = output.target.buffer;
  const convertedExt =
    outputFormat instanceof Mp4OutputFormat ? FILE_FORMATS.MP4 : FILE_FORMATS.WEBM;
  const convertedFile = new File(
    [convertedBuffer],
    file.name.replace(/\.[^.]+$/, `.${convertedExt}`),
    { type: outputFormat.mimeType },
  );

  return convertedFile;
}

/**
 * Extract comprehensive video metadata including resolution, frame rate, etc.
 * @param {File} file - Video file to extract metadata from
 * @returns {Object} Video metadata object
 */
async function extractVideoMetadata(file) {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  const duration = await input.computeDuration();
  const videoTrack = await input.getPrimaryVideoTrack();

  const metadata = {
    duration: Math.round(duration),
  };

  if (videoTrack) {
    // Extract additional video metadata
    metadata.width = videoTrack.displayWidth;
    metadata.height = videoTrack.displayHeight;
    metadata.rotation = videoTrack.rotation;

    // Estimate frame rate
    const packetStats = await videoTrack.computePacketStats(100);
    metadata.frameRate = packetStats.averagePacketRate;
  }

  if (metadata.height) {
    // Determine preset based on resolution (matching Python logic)
    metadata.preset =
      metadata.height >= 720 ? FormatPresetsNames.HIGH_RES_VIDEO : FormatPresetsNames.LOW_RES_VIDEO;
  }

  return metadata;
}

/**
 * Validates a video file using a Video element
 * @param {string} objectUrl - Object URL for the media file
 * @throws {UnreadableFileException} If the video cannot be loaded
 */
export function validateVideo(objectUrl) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.onloadedmetadata = () => {
      video.src = '';
      resolve();
    };
    video.onerror = () => {
      video.src = '';
      reject(new UnreadableFileException('Failed to load video file'));
    };
    video.src = objectUrl;
  });
}

export { compressVideo, extractVideoMetadata };
