/**
 * TV app (remote-only) detection. The Android TV shell appends `WhoPaysTV` to the WebView user agent;
 * `?tv` turns the same mode on in a desktop browser for testing. Read once at load, before any URL rewrite.
 */
export const isTv: boolean =
  typeof navigator !== 'undefined' &&
  typeof location !== 'undefined' &&
  (navigator.userAgent.includes('WhoPaysTV') || new URLSearchParams(location.search).has('tv'));
