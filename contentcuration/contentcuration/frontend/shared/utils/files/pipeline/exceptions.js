/**
 * JavaScript port of ricecooker.utils.pipeline.exceptions
 * Exception classes for the pipeline system
 */

class ExpectedFileException extends Error {
  constructor(message) {
    super(message);
    this.name = 'ExpectedFileException';
  }
}

class InvalidFileException extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidFileException';
  }
}

class InvalidHTML5ZipException extends InvalidFileException {
  constructor(message) {
    super(message);
    this.name = 'InvalidHTML5ZipException';
  }
}

class UnreadableFileException extends InvalidFileException {
  constructor(message) {
    super(message);
    this.name = 'UnreadableFileException';
  }
}

export {
  ExpectedFileException,
  InvalidFileException,
  InvalidHTML5ZipException,
  UnreadableFileException,
};
