import { DownloadStageHandler } from '../transfer';

describe('DownloadStageHandler', () => {
  let handler;

  beforeEach(() => {
    handler = new DownloadStageHandler();
  });

  describe('shouldHandle', () => {
    it('returns true for File instances', () => {
      const file = new File(['content'], 'test.txt', { type: 'text/plain' });
      expect(handler.shouldHandle(file)).toBe(true);
    });

    it('returns true for data URLs', () => {
      const dataUrl = 'data:image/png;base64,iVBOR';
      expect(handler.shouldHandle(dataUrl)).toBe(true);
    });

    it('returns true even for unhandleable inputs (mandatory stage)', () => {
      expect(handler.shouldHandle(12345)).toBe(true);
    });

    it('returns true for null input', () => {
      expect(handler.shouldHandle(null)).toBe(true);
    });
  });

  describe('execute', () => {
    it('throws for unhandleable inputs', async () => {
      await expect(handler.execute(12345)).rejects.toThrow(/Could not handle download/);
    });

    it('throws with file.name in message for unhandled object types', async () => {
      const file = { name: 'mystery.xyz' };
      await expect(handler.execute(file)).rejects.toThrow('mystery.xyz');
    });

    it('throws with unknown_file fallback for null input', async () => {
      await expect(handler.execute(null)).rejects.toThrow('unknown_file');
    });

    it('succeeds for File instances', async () => {
      const file = new File(['content'], 'test.txt', { type: 'text/plain' });
      const result = await handler.execute(file);
      expect(result).toHaveLength(1);
      expect(result[0].file).toBeInstanceOf(File);
    });

    it('succeeds for data URLs', async () => {
      const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
      const result = await handler.execute(dataUrl);
      expect(result).toHaveLength(1);
      expect(result[0].file).toBeInstanceOf(File);
    });
  });
});
