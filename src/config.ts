/**
 * Public Google OAuth 2.0 Web Client ID for browser-side Google Identity Services.
 * Safe to embed in frontend code (no client secret; restricted by Authorized JavaScript Origins).
 * Can still be overridden via the VITE_GOOGLE_CLIENT_ID build env var.
 */
const BUILTIN_GOOGLE_CLIENT_ID =
  '807896471998-pl2uvhhr4c43da94d7vnighg7hqt3jb2.apps.googleusercontent.com';

export const DEFAULT_GOOGLE_CLIENT_ID: string =
  ((import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '').trim() ||
  BUILTIN_GOOGLE_CLIENT_ID;
