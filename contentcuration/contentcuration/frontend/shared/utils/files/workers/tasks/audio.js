/**
 * Audio compression task for Web Worker
 * Wraps MediaBunny to compress audio files to MP3 in a worker context.
 */

import {
  Input,
  Output,
  Conversion,
  BlobSource,
  BufferTarget,
  Mp3OutputFormat,
  QUALITY_HIGH,
  ALL_FORMATS,
  canEncodeAudio,
} from 'mediabunny';
import { registerMp3Encoder } from '@mediabunny/mp3-encoder';

/**
 * Compress an audio buffer to MP3 using MediaBunny.
 * @param {ArrayBuffer} buffer - Raw audio data
 * @param {string} filename - Original filename
 * @param {string} mimeType - MIME type of the input audio
 * @param {Object} [settings] - Audio compression settings
 * @param {Function} [onProgress] - Progress callback (0-1)
 * @returns {Promise<{ buffer: ArrayBuffer, filename: string, mimeType: string }>}
 */
export default async function compressAudioTask(
  buffer,
  filename,
  mimeType,
  settings = {},
  onProgress = null,
) {
  // Register MP3 encoder if not already available
  if (!(await canEncodeAudio('mp3'))) {
    registerMp3Encoder();
  }

  const blob = new Blob([buffer], { type: mimeType });
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(blob),
  });

  const output = new Output({
    format: new Mp3OutputFormat(),
    target: new BufferTarget(),
  });

  const conversionOptions = {
    input,
    output,
    audio: {
      codec: 'mp3',
      bitrate: settings.bitrate || QUALITY_HIGH,
      numberOfChannels: settings.numberOfChannels,
      sampleRate: settings.sampleRate,
      ...settings,
    },
  };

  const conversion = await Conversion.init(conversionOptions);

  if (onProgress) {
    conversion.onProgress(onProgress);
  }

  await conversion.execute();

  const convertedBuffer = output.target.buffer;
  const convertedFilename = filename.replace(/\.[^.]+$/, '.mp3');

  return {
    buffer: convertedBuffer,
    filename: convertedFilename,
    mimeType: 'audio/mpeg',
  };
}
