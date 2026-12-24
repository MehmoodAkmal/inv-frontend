/* global __APP_BUILD__ */

/**
 * Names this version of the app: a new value with every release (set by
 * vite.config.js). Always 'dev' in development and in tests.
 */
export const APP_BUILD = import.meta.env.DEV ? 'dev' : __APP_BUILD__;
