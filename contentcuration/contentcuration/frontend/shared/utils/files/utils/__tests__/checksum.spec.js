describe('checksum module', () => {
  it('should import without error', () => {
    expect(() => {
      require('../checksum');
    }).not.toThrow();
  });

  it('calculateChecksum should return 32-char hex string for a small file', async () => {
    const { calculateChecksum } = require('../checksum');
    const file = new File(['hello world'], 'test.txt', { type: 'text/plain' });
    const result = await calculateChecksum(file);

    expect(typeof result).toBe('string');
    expect(result).toMatch(/^[0-9a-f]{32}$/);
  });
});
