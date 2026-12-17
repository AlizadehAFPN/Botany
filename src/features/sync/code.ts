/**
 * Sync codes: 24 characters of Crockford base32 (no I, L, O or U), made by the server.
 * The server applies the same normalization.
 */
const CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{24}$/;

/**
 * Accepts what a person might type or paste: any case, spaces, dashes, Persian or Arabic
 * digits (from a Persian keyboard), O for 0, I or L for 1.
 */
export function normalizeSyncCode(input: string): string | null {
  const code = input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .toUpperCase()
    .replace(/[\s\-‐-―]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return CODE_PATTERN.test(code) ? code : null;
}

/** "ABCD-EFGH-…" for reading and copying. */
export function formatSyncCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}
