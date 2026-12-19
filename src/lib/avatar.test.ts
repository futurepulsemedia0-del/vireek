import { describe, it, expect } from 'vitest';
import { avatarObjectPath, ownAvatarPathFromUrl, squareCrop, validateAvatarFile, AVATAR_MAX_INPUT_BYTES } from './avatar';

const UID = '3f2b8c1e-9a4d-4c3b-8f6e-1a2b3c4d5e6f';
const OTHER = '11111111-2222-3333-4444-555555555555';
const base = 'https://abc.supabase.co/storage/v1/object/public/avatars';

describe('avatar helpers', () => {
  it('validates type and size', () => {
    expect(validateAvatarFile({ type: 'image/png', size: 1000 })).toBe('ok');
    expect(validateAvatarFile({ type: 'image/webp', size: AVATAR_MAX_INPUT_BYTES })).toBe('ok');
    expect(validateAvatarFile({ type: 'image/webp', size: AVATAR_MAX_INPUT_BYTES + 1 })).toBe('tooLarge');
    expect(validateAvatarFile({ type: 'image/svg+xml', size: 10 })).toBe('badType');
    expect(validateAvatarFile({ type: 'application/pdf', size: 10 })).toBe('badType');
    expect(validateAvatarFile({ type: 'image/jpeg', size: 0 })).toBe('empty');
  });

  it('computes a centred square crop', () => {
    expect(squareCrop(400, 200)).toEqual({ sx: 100, sy: 0, size: 200 });
    expect(squareCrop(200, 401)).toEqual({ sx: 0, sy: 100, size: 200 });
    expect(squareCrop(300, 300)).toEqual({ sx: 0, sy: 0, size: 300 });
    expect(squareCrop(0, 0).size).toBe(1);
  });

  it('builds an owner-scoped object path and rejects bad ids', () => {
    expect(avatarObjectPath(UID, 'webp', 1700000000000)).toBe(`${UID}/avatar-1700000000000.webp`);
    expect(avatarObjectPath(UID, 'jpg', 5.9)).toBe(`${UID}/avatar-5.jpg`);
    expect(() => avatarObjectPath('../etc', 'webp')).toThrow();
    expect(() => avatarObjectPath(`${UID}/x`, 'webp')).toThrow();
  });

  it('only resolves URLs that point at the caller\'s own avatar files', () => {
    expect(ownAvatarPathFromUrl(`${base}/${UID}/avatar-123.webp`, UID)).toBe(`${UID}/avatar-123.webp`);
    expect(ownAvatarPathFromUrl(`${base}/${UID}/avatar-123.jpg?t=1`, UID)).toBe(`${UID}/avatar-123.jpg`);
    expect(ownAvatarPathFromUrl(`${base}/${OTHER}/avatar-123.webp`, UID)).toBeNull();
    expect(ownAvatarPathFromUrl(`${base}/${UID}/../${OTHER}/avatar-1.webp`, UID)).toBeNull();
    expect(ownAvatarPathFromUrl(`${base}/${UID}/%2e%2e/${OTHER}/avatar-1.webp`, UID)).toBeNull();
    expect(ownAvatarPathFromUrl(`https://evil.test/x.png`, UID)).toBeNull();
    expect(ownAvatarPathFromUrl(`${base}/${UID}/notes.txt`, UID)).toBeNull();
    expect(ownAvatarPathFromUrl(null, UID)).toBeNull();
    expect(ownAvatarPathFromUrl(`${base}/${UID}/avatar-1.webp`, 'not-a-uuid')).toBeNull();
  });
});
