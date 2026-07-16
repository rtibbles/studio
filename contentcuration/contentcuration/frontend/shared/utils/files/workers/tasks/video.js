/**
 * Video compression task for Web Worker
 * Wraps MediaBunny to compress video files in a worker context.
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

/**
 * Compress a video buffer using MediaBunny.
 * @param {ArrayBuffer} buffer - Raw video data
 * @param {string} filename - Original filename (used for format detection)
 * @param {string} mimeType - MIME type of the input video
 * @param {Object} [settings] - Video compression settings
 * @param {Function} [onProgress] - Progress callback (0-1)
 * @returns {Promise<{ buffer: ArrayBuffer, filename: string, mimeType: string }>}
 */
export default async function compressVideoTask(
  buffer,
  filename,
  mimeType,
  settings = {},
  onProgress = null,
) {
  const ext = filename.split('.').pop().toLowerCase();

  const blob = new Blob([buffer], { type: mimeType });
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(blob),
  });

  // Determine output format - WebM stays WebM, everything else goes to MP4
  const outputFormat = ext === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat();

  const output = new Output({
    format: outputFormat,
    target: new BufferTarget(),
  });

  const conversionOptions = {
    input,
    output,
    video: {
      codec: outputFormat instanceof Mp4OutputFormat ? 'avc' : 'vp9',
      bitrate: settings.bitrate || QUALITY_HIGH,
      ...settings,
    },
  };

  const conversion = await Conversion.init(conversionOptions);

  if (onProgress) {
    conversion.onProgress(onProgress);
  }

  await conversion.execute();

  const convertedBuffer = output.target.buffer;
  const convertedExt = outputFormat instanceof Mp4OutputFormat ? 'mp4' : 'webm';
  const convertedMimeType = outputFormat instanceof Mp4OutputFormat ? 'video/mp4' : 'video/webm';
  const convertedFilename = filename.replace(/\.[^.]+$/, `.${convertedExt}`);

  return {
    buffer: convertedBuffer,
    filename: convertedFilename,
    mimeType: convertedMimeType,
  };
}
