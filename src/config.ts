/**
 * Public Google OAuth 2.0 Web Client ID for browser-side Google Identity Services.
 * Safe to embed in frontend code (no client secret; restricted by Authorized JavaScript Origins).
 * Set via VITE_GOOGLE_CLIENT_ID build env var or directly here once created.
 */
export const DEFAULT_GOOGLE_CLIENT_ID: string =
  ((import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '').trim();
