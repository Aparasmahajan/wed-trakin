import { describe, expect, it } from 'vitest';
import { formatINR, formatINRCompact, groupIndian, rupeesToPaise } from './money';

describe('money', () => {
  it('groups digits the Indian way', () => {
    expect(groupIndian('1250000')).toBe('12,50,000');
    expect(groupIndian('100')).toBe('100');
    expect(groupIndian('1000')).toBe('1,000');
    expect(groupIndian('123456789')).toBe('12,34,56,789');
  });

  it('formats paise as rupees', () => {
    expect(formatINR(125000000)).toBe('₹12,50,000');
    expect(formatINR(4800050)).toBe('₹48,000.50');
    expect(formatINR(-50000)).toBe('-₹500');
  });

  it('formats compact lakh/crore', () => {
    expect(formatINRCompact(125000000)).toBe('₹12.5L');
    expect(formatINRCompact(1200000000)).toBe('₹1.2Cr');
    expect(formatINRCompact(4800000)).toBe('₹48K');
    expect(formatINRCompact(95000)).toBe('₹950');
  });

  it('parses rupee strings to paise', () => {
    expect(rupeesToPaise('12,50,000')).toBe(125000000);
    expect(rupeesToPaise('₹ 48,000.5')).toBe(4800050);
    expect(() => rupeesToPaise('abc')).toThrow();
  });
});
