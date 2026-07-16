import { serializeError, deserializeError, TaskType, ResponseType } from '../protocol.js';
import {
  ExpectedFileException,
  InvalidFileException,
  InvalidHTML5ZipException,
  UnreadableFileException,
} from '../../pipeline/exceptions.js';

describe('protocol', () => {
  describe('TaskType constants', () => {
    it('should define all expected task types', () => {
      expect(TaskType.CHECKSUM).toBe('checksum');
      expect(TaskType.COMPRESS_VIDEO).toBe('compressVideo');
      expect(TaskType.COMPRESS_AUDIO).toBe('compressAudio');
      expect(TaskType.PROCESS_ARCHIVE).toBe('processArchive');
    });
  });

  describe('ResponseType constants', () => {
    it('should define all expected response types', () => {
      expect(ResponseType.PROGRESS).toBe('progress');
      expect(ResponseType.RESULT).toBe('result');
      expect(ResponseType.ERROR).toBe('error');
    });
  });

  describe('serializeError / deserializeError round-trip', () => {
    it('should round-trip InvalidFileException', () => {
      const original = new InvalidFileException('bad file');
      const serialized = serializeError(original);

      expect(serialized.name).toBe('InvalidFileException');
      expect(serialized.message).toBe('bad file');
      expect(serialized.isCustom).toBe(true);

      const deserialized = deserializeError(serialized);
      expect(deserialized).toBeInstanceOf(InvalidFileException);
      expect(deserialized.message).toBe('bad file');
      expect(deserialized.name).toBe('InvalidFileException');
    });

    it('should round-trip ExpectedFileException', () => {
      const original = new ExpectedFileException('expected error');
      const serialized = serializeError(original);

      expect(serialized.isCustom).toBe(true);

      const deserialized = deserializeError(serialized);
      expect(deserialized).toBeInstanceOf(ExpectedFileException);
      expect(deserialized.message).toBe('expected error');
    });

    it('should round-trip InvalidHTML5ZipException', () => {
      const original = new InvalidHTML5ZipException('bad zip');
      const serialized = serializeError(original);

      expect(serialized.isCustom).toBe(true);

      const deserialized = deserializeError(serialized);
      expect(deserialized).toBeInstanceOf(InvalidHTML5ZipException);
      // InvalidHTML5ZipException extends InvalidFileException
      expect(deserialized).toBeInstanceOf(InvalidFileException);
      expect(deserialized.message).toBe('bad zip');
    });

    it('should round-trip UnreadableFileException', () => {
      const original = new UnreadableFileException('unreadable');
      const serialized = serializeError(original);

      expect(serialized.isCustom).toBe(true);

      const deserialized = deserializeError(serialized);
      expect(deserialized).toBeInstanceOf(UnreadableFileException);
      expect(deserialized).toBeInstanceOf(InvalidFileException);
      expect(deserialized.message).toBe('unreadable');
    });

    it('should round-trip generic Error as plain Error', () => {
      const original = new Error('generic error');
      const serialized = serializeError(original);

      expect(serialized.name).toBe('Error');
      expect(serialized.message).toBe('generic error');
      expect(serialized.isCustom).toBe(false);

      const deserialized = deserializeError(serialized);
      expect(deserialized).toBeInstanceOf(Error);
      expect(deserialized).not.toBeInstanceOf(InvalidFileException);
      expect(deserialized.message).toBe('generic error');
      expect(deserialized.name).toBe('Error');
    });

    it('should round-trip TypeError as plain Error with preserved name', () => {
      const original = new TypeError('type error');
      const serialized = serializeError(original);

      expect(serialized.name).toBe('TypeError');
      expect(serialized.isCustom).toBe(false);

      const deserialized = deserializeError(serialized);
      expect(deserialized).toBeInstanceOf(Error);
      expect(deserialized.message).toBe('type error');
      expect(deserialized.name).toBe('TypeError');
    });

    it('should handle error with empty message', () => {
      const original = new InvalidFileException('');
      const serialized = serializeError(original);
      const deserialized = deserializeError(serialized);

      expect(deserialized).toBeInstanceOf(InvalidFileException);
      expect(deserialized.message).toBe('');
    });
  });
});
