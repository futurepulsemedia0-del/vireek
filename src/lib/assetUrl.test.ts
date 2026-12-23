import { describe, expect, it } from 'vitest';
import { assetUrl } from './assetUrl';

describe('assetUrl', () => {
  it('builds a CDN link from a bucket path', () => {
    expect(assetUrl('images/team.webp')).toBe('https://cdn.vireek.com/images/team.webp');
  });

  it('never produces a double slash', () => {
    expect(assetUrl('/images/team.webp')).toBe('https://cdn.vireek.com/images/team.webp');
  });

  it('ignores surrounding spaces', () => {
    expect(assetUrl('  videos/demo-v1.mp4 ')).toBe('https://cdn.vireek.com/videos/demo-v1.mp4');
  });

  it('leaves full links unchanged', () => {
    const links = [
      'https://example.com/a.png',
      '//cdn.example.com/a.png',
      'data:image/png;base64,AA==',
      'blob:https://vireek.com/1',
    ];
    for (const url of links) expect(assetUrl(url)).toBe(url);
  });
});
