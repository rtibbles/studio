/**
 * JavaScript port of ricecooker image utilities
 * Canvas-based image conversion and processing for browser environment
 */

import { InvalidFileException, UnreadableFileException } from '../pipeline/exceptions.js';
import { EXT_TO_MIME } from './constants.js';

// Supported image formats
const SUPPORTED_FORMATS = {
  PNG: 'png',
  JPG: 'jpg',
  JPEG: 'jpeg',
  GIF: 'gif',
  WEBP: 'webp',
};

// MIME type lookup — delegates to the shared EXT_TO_MIME map, with webp fallback
const MIME_TYPES = Object.fromEntries(
  Object.values(SUPPORTED_FORMATS).map(ext => [ext, EXT_TO_MIME[ext] || `image/${ext}`]),
);

/**
 * Validate that a file is a proper image
 * @param {File} file - Image file to validate
 * @returns {Promise<boolean>} True if valid image
 */
async function validateImageFile(file) {
  // Check MIME type
  if (!file.type.startsWith('image/')) {
    throw new InvalidFileException(`File ${file.name} is not an image`);
  }

  // Try to load the image to validate it's actually an image
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(true);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new InvalidFileException(`File ${file.name} is not a valid image file`));
    };

    img.src = url;
  });
}

/**
 * Convert image to specified format using Canvas
 * @param {File} file - Input image file
 * @param {string} outputFormat - Target format ('png', 'jpg', 'webp', etc.)
 * @param {number} quality - Quality for lossy formats (0.0-1.0), defaults to 0.9
 * @returns {Promise<File>} Converted image file
 */
async function convertImageFormat(file, outputFormat, quality = 0.9) {
  // Validate input
  await validateImageFile(file);

  const format = outputFormat.toLowerCase();
  if (!Object.values(SUPPORTED_FORMATS).includes(format)) {
    throw new InvalidFileException(`Unsupported output format: ${outputFormat}`);
  }

  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      try {
        // Create canvas and draw image
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        canvas.width = img.width;
        canvas.height = img.height;

        ctx.drawImage(img, 0, 0);

        // Convert to blob
        const mimeType = MIME_TYPES[format];
        canvas.toBlob(
          blob => {
            if (!blob) {
              reject(new Error(`Failed to convert image to ${format}`));
              return;
            }

            // Create new file with converted data
            const newFileName = file.name.replace(/\.[^.]+$/, `.${format}`);
            const convertedFile = new File([blob], newFileName, { type: mimeType });

            resolve(convertedFile);
          },
          mimeType,
          quality,
        );
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(img.src);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new InvalidFileException(`Failed to load image: ${file.name}`));
    };

    img.src = URL.createObjectURL(file);
  });
}

/**
 * Resize image while maintaining aspect ratio
 * @param {File} file - Input image file
 * @param {number} maxWidth - Maximum width (optional)
 * @param {number} maxHeight - Maximum height (optional)
 * @param {string} outputFormat - Output format, defaults to original format
 * @param {number} quality - Quality for lossy formats (0.0-1.0), defaults to 0.9
 * @returns {Promise<File>} Resized image file
 */
async function resizeImage(
  file,
  maxWidth = null,
  maxHeight = null,
  outputFormat = null,
  quality = 0.9,
) {
  // Validate input
  await validateImageFile(file);

  // Determine output format
  const format = outputFormat || file.name.split('.').pop().toLowerCase();

  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      try {
        // Calculate new dimensions
        const { width, height } = calculateResizeDimensions(
          img.width,
          img.height,
          maxWidth,
          maxHeight,
        );

        // Create canvas and draw resized image
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        canvas.width = width;
        canvas.height = height;

        // Use high quality scaling
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        ctx.drawImage(img, 0, 0, width, height);

        // Convert to blob
        const mimeType = MIME_TYPES[format] || file.type;
        canvas.toBlob(
          blob => {
            if (!blob) {
              reject(new Error(`Failed to resize image to ${width}x${height}`));
              return;
            }

            // Create new file with resized data
            const newFileName = outputFormat
              ? file.name.replace(/\.[^.]+$/, `.${format}`)
              : file.name;

            const resizedFile = new File([blob], newFileName, { type: mimeType });
            resolve(resizedFile);
          },
          mimeType,
          quality,
        );
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(img.src);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new InvalidFileException(`Failed to load image: ${file.name}`));
    };

    img.src = URL.createObjectURL(file);
  });
}

/**
 * Calculate new dimensions maintaining aspect ratio
 * @param {number} originalWidth - Original image width
 * @param {number} originalHeight - Original image height
 * @param {number} maxWidth - Maximum allowed width
 * @param {number} maxHeight - Maximum allowed height
 * @returns {Object} New dimensions {width, height}
 */
function calculateResizeDimensions(originalWidth, originalHeight, maxWidth, maxHeight) {
  let width = originalWidth;
  let height = originalHeight;

  // If no constraints, return original dimensions
  if (!maxWidth && !maxHeight) {
    return { width, height };
  }

  const aspectRatio = originalWidth / originalHeight;

  // Apply width constraint
  if (maxWidth && width > maxWidth) {
    width = maxWidth;
    height = width / aspectRatio;
  }

  // Apply height constraint
  if (maxHeight && height > maxHeight) {
    height = maxHeight;
    width = height * aspectRatio;
  }

  return {
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * Validates an image file using an Image object
 * @param {string} objectUrl - Object URL for the media file
 * @throws {UnreadableFileException} If the image cannot be loaded
 */
export function validateImage(objectUrl) {
  return new Promise((resolve, reject) => {
    const img = document.createElement('img');
    img.onload = () => {
      img.src = '';
      resolve();
    };
    img.onerror = () => {
      img.src = '';
      reject(new UnreadableFileException('Failed to load image file'));
    };
    img.src = objectUrl;
  });
}

export { validateImageFile, convertImageFormat, resizeImage, SUPPORTED_FORMATS };
