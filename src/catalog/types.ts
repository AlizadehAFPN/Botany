/**
 * The compiled content model. It lives in packages/content-core, which the app, the content
 * scripts, the server and the admin panel share, so every one of them reads and writes the
 * same shapes. See packages/content-core/src/types.ts.
 */
export * from '../../packages/content-core/src/types';
