import { FileMetadata } from '../context';

describe('FileMetadata', () => {
  describe('serverFileData', () => {
    it('should accept serverFileData in constructor', () => {
      const serverData = { id: 'abc123', checksum: 'def456', file_size: 1024 };
      const metadata = new FileMetadata({ serverFileData: serverData });
      expect(metadata.serverFileData).toBe(serverData);
    });

    it('should default serverFileData to null', () => {
      const metadata = new FileMetadata();
      expect(metadata.serverFileData).toBeNull();
    });

    it('should survive merge when present on source', () => {
      const serverData = { id: 'abc123', checksum: 'def456' };
      const base = new FileMetadata({ originalFilename: 'test.mp4', checksum: 'aaa' });
      const other = new FileMetadata({ serverFileData: serverData });

      const merged = base.merge(other);
      expect(merged.serverFileData).toEqual(serverData);
      expect(merged.originalFilename).toBe('test.mp4');
      expect(merged.checksum).toBe('aaa');
    });

    it('should survive merge when present on base', () => {
      const serverData = { id: 'abc123' };
      const base = new FileMetadata({ serverFileData: serverData });
      const other = new FileMetadata({ preset: 'video' });

      const merged = base.merge(other);
      expect(merged.serverFileData).toEqual(serverData);
      expect(merged.preset).toBe('video');
    });

    it('should NOT be included in toDict()', () => {
      const serverData = { id: 'abc123' };
      const metadata = new FileMetadata({ serverFileData: serverData });
      const dict = metadata.toDict();
      expect('serverFileData' in dict).toBe(false);
    });

    it('file should NOT be included in toDict()', () => {
      const file = new File(['data'], 'test.txt');
      const metadata = new FileMetadata({ file });
      const dict = metadata.toDict();
      expect('file' in dict).toBe(false);
    });
  });

  describe('merge preserves runtime-only fields', () => {
    it('should preserve file through merge even though toDict() excludes it', () => {
      const file = new File(['data'], 'test.txt');
      const base = new FileMetadata({ file, originalFilename: 'test.txt' });
      const other = new FileMetadata({ checksum: 'abc' });

      const merged = base.merge(other);
      expect(merged.file).toBe(file);
      expect(merged.checksum).toBe('abc');
    });

    it('should preserve serverFileData through merge even though toDict() excludes it', () => {
      const serverData = { id: 'srv-1' };
      const base = new FileMetadata({ serverFileData: serverData });
      const other = new FileMetadata({ checksum: 'abc' });

      const merged = base.merge(other);
      expect(merged.serverFileData).toEqual(serverData);
    });

    it('should prefer other.file over this.file', () => {
      const file1 = new File(['a'], 'a.txt');
      const file2 = new File(['b'], 'b.txt');
      const base = new FileMetadata({ file: file1 });
      const other = new FileMetadata({ file: file2 });

      const merged = base.merge(other);
      expect(merged.file).toBe(file2);
    });
  });

  describe('merge (no mutation)', () => {
    it('should not mutate original FileMetadata fields', () => {
      const base = new FileMetadata({ originalFilename: 'a.mp4', checksum: 'aaa' });
      const other = new FileMetadata({ checksum: 'bbb', preset: 'video' });

      const merged = base.merge(other);
      expect(merged.checksum).toBe('bbb');
      expect(merged.preset).toBe('video');
      // Original must be unchanged
      expect(base.checksum).toBe('aaa');
      expect(base.preset).toBeNull();
    });

    it('should not mutate nested contentNodeMetadata on original after merge', () => {
      const base = new FileMetadata({
        originalFilename: 'a.mp4',
        contentNodeMetadata: { title: 'Original', description: 'Desc' },
      });
      const other = new FileMetadata({
        contentNodeMetadata: { title: 'Updated' },
      });

      const merged = base.merge(other);
      expect(merged.contentNodeMetadata.title).toBe('Updated');
      expect(merged.contentNodeMetadata.description).toBe('Desc');
      // Original must be unchanged
      expect(base.contentNodeMetadata.title).toBe('Original');
    });
  });
});
