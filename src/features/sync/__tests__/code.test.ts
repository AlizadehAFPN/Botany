import { describe, expect, it } from '@jest/globals';

import { formatSyncCode, normalizeSyncCode } from '../code';

const CODE = '0123456789ABCDEFGHJKMNPQ';

describe('sync codes', () => {
  it('accepts a code as the server makes it', () => {
    expect(normalizeSyncCode(CODE)).toBe(CODE);
  });

  it('accepts the formatted code in any case, with spaces or dashes', () => {
    expect(normalizeSyncCode(formatSyncCode(CODE).toLowerCase())).toBe(CODE);
    expect(normalizeSyncCode(` ${CODE.slice(0, 12)} ${CODE.slice(12)} `)).toBe(CODE);
    expect(normalizeSyncCode(formatSyncCode(CODE).replace(/-/g, '‐'))).toBe(CODE);
  });

  it('forgives letters that look like digits', () => {
    expect(normalizeSyncCode('O123456789ABCDEFGHJKMNPQ')).toBe(CODE);
    expect(normalizeSyncCode('0L23456789ABCDEFGHJKMNPQ')).toBe(CODE);
    expect(normalizeSyncCode('0i23456789ABCDEFGHJKMNPQ')).toBe(CODE);
  });

  it('reads Persian and Arabic digits from a Persian keyboard', () => {
    expect(normalizeSyncCode('۰۱۲۳۴۵۶۷۸۹ABCDEFGHJKMNPQ')).toBe(CODE);
    expect(normalizeSyncCode('٠١٢٣٤٥٦٧٨٩ABCDEFGHJKMNPQ')).toBe(CODE);
  });

  it('rejects wrong lengths and letters outside the alphabet', () => {
    expect(normalizeSyncCode(CODE.slice(1))).toBeNull();
    expect(normalizeSyncCode(`${CODE}0`)).toBeNull();
    expect(normalizeSyncCode('U123456789ABCDEFGHJKMNPQ')).toBeNull();
    expect(normalizeSyncCode('')).toBeNull();
  });

  it('formats in groups of four', () => {
    expect(formatSyncCode(CODE)).toBe('0123-4567-89AB-CDEF-GHJK-MNPQ');
  });
});
