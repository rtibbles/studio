/**
 * JavaScript port of ricecooker.utils.subtitles
 * Subtitle format conversion utilities
 */

import { parse, stringify } from 'subtitle';
import { extractPathExt } from '../pipeline/file_handler.js';
import { InvalidFileException } from '../pipeline/exceptions.js';
import { FILE_FORMATS } from './constants.js';

/**
 * Convert SRT subtitle file to WebVTT format
 * @param {File} file - Input SRT subtitle file
 * @returns {File} Converted VTT file
 */
async function convertSubtitleToVTT(file) {
  const ext = extractPathExt(file);
  const text = await file.text();

  // If already VTT, just return it
  if (ext === FILE_FORMATS.VTT) {
    return file;
  }

  // Only support SRT conversion
  if (ext !== 'srt') {
    throw new InvalidFileException(
      `Unsupported subtitle format: ${ext}. Only SRT to VTT conversion is supported.`,
    );
  }

  // Parse SRT and convert to WebVTT
  let parsedSubtitles;
  try {
    parsedSubtitles = parse(text, { format: 'srt' });

    // Convert to WebVTT format
    const vttContent = stringify(parsedSubtitles, { format: 'vtt' });

    // Create new VTT file
    const vttFileName = file.name.replace(/\.[^.]+$/, '.vtt');
    const vttFile = new File([vttContent], vttFileName, {
      type: 'text/vtt',
    });

    return vttFile;
  } catch (error) {
    throw new InvalidFileException(`Failed to convert SRT subtitle file: ${error.message}`);
  }
}

export { convertSubtitleToVTT };
