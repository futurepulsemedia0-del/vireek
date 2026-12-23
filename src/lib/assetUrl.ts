const ASSET_BASE_URL = 'https://cdn.vireek.com';

/** Full links (https:, data:, blob:, //host) are returned unchanged. */
const ABSOLUTE_URL = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/**
 * Public URL of a file stored in the R2 bucket.
 * assetUrl('images/team.webp') -> https://cdn.vireek.com/images/team.webp
 * Public marketing files only: never use this for customer or private data.
 */
export function assetUrl(path: string): string {
  const value = path.trim();
  if (ABSOLUTE_URL.test(value)) return value;
  return `${ASSET_BASE_URL}/${value.replace(/^\/+/, '')}`;
}
