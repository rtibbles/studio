/**
 * JavaScript port of ricecooker.utils.audio
 * Audio compression utilities using MediaBunny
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

import { InvalidFileException, UnreadableFileException } from '../pipeline/exceptions.js';
import { FILE_FORMATS } from './constants.js';

/**
 * Compress an audio file to MP3 using MediaBunny
 * @param {File} file - Input audio file
 * @param {Object} audioSettings - Compression settings
 * @param {Function} onProgress - Progress callback function
 * @returns {File} Compressed MP3 file
 */
async function compressAudio(file, audioSettings = {}, onProgress = null) {
  // Validate that it's an audio file
  if (!file.type.startsWith('audio/')) {
    throw new InvalidFileException(`File ${file.name} is not a valid audio file`);
  }

  // Register MP3 encoder if not already available
  if (!(await canEncodeAudio('mp3'))) {
    registerMp3Encoder();
  }

  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  const output = new Output({
    format: new Mp3OutputFormat(),
    target: new BufferTarget(),
  });

  // Configure conversion with audio settings
  const conversionOptions = {
    input,
    output,
    audio: {
      codec: 'mp3',
      bitrate: audioSettings.bitrate || QUALITY_HIGH,
      numberOfChannels: audioSettings.numberOfChannels,
      sampleRate: audioSettings.sampleRate,
      ...audioSettings,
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
  const convertedFile = new File(
    [convertedBuffer],
    file.name.replace(/\.[^.]+$/, `.${FILE_FORMATS.MP3}`),
    { type: 'audio/mpeg' },
  );

  return convertedFile;
}

/**
 * Extract metadata from audio files
 * @param {File} file - Audio file to extract metadata from
 * @returns {Object} Audio metadata object with duration
 */
async function extractAudioMetadata(file) {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  const duration = await input.computeDuration();
  return { duration: Math.round(duration) };
}

/**
 * Validates an audio file using an Audio object
 * @param {string} objectUrl - Object URL for the media file
 * @throws {UnreadableFileException} If the audio cannot be loaded
 */
export function validateAudio(objectUrl) {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    audio.onloadedmetadata = () => {
      audio.src = '';
      resolve();
    };
    audio.onerror = () => {
      audio.src = '';
      reject(new UnreadableFileException('Failed to load audio file'));
    };
    audio.src = objectUrl;
  });
}

export { compressAudio, extractAudioMetadata };
