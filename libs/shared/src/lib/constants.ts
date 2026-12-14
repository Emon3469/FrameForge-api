export const API_PREFIX = 'api/v1';

export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isValidObjectId(id: string | undefined | null): boolean {
  return typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);
}
