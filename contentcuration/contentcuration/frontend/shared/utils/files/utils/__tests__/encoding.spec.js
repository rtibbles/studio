import { hexToBase64 } from '../encoding';

describe('hexToBase64', () => {
  it('converts known hex to base64', () => {
    // hex "48656c6c6f" = "Hello" => base64 "SGVsbG8="
    expect(hexToBase64('48656c6c6f')).toBe('SGVsbG8=');
  });

  it('handles typical MD5 hex strings', () => {
    const md5Hex = 'd41d8cd98f00b204e9800998ecf8427e'; // MD5 of empty string
    const result = hexToBase64(md5Hex);
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
    // Verify round-trip: decode base64 back to bytes, then to hex
    const bytes = atob(result);
    const hex = Array.from(bytes)
      .map(c => c.charCodeAt(0).toString(16).padStart(2, '0'))
      .join('');
    expect(hex).toBe(md5Hex);
  });

  it('handles all-zero bytes', () => {
    const hex = '00000000';
    const result = hexToBase64(hex);
    expect(result).toBe(btoa('\0\0\0\0'));
  });

  it('handles all-ff bytes', () => {
    const hex = 'ffffffff';
    const result = hexToBase64(hex);
    const bytes = atob(result);
    expect(bytes.charCodeAt(0)).toBe(0xff);
    expect(bytes.length).toBe(4);
  });

  it('returns empty string for empty string input', () => {
    expect(hexToBase64('')).toBe('');
  });

  it('returns empty string for null input', () => {
    expect(hexToBase64(null)).toBe('');
  });

  it('returns empty string for undefined input', () => {
    expect(hexToBase64(undefined)).toBe('');
  });
});
