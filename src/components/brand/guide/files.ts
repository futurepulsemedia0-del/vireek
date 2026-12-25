/** Browser-side helpers for logo downloads. No server, no extra packages. */
export const pngSize = (width: number, height: number, target: number) => ({
  width: target,
  height: Math.max(1, Math.round((target * height) / width)),
});

/** "14 20 19" (the token format) → "#0E1413". Returns null for anything else. */
export function channelsToHex(value: string): string | null {
  const parts = value.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return `#${parts.map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

export async function svgSource(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url}`);
  return (await res.text()).replace(/<metadata[\s\S]*?<\/metadata>/g, '');
}

export async function downloadPng(url: string, name: string, width: number, height: number): Promise<void> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.drawImage(image, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the PNG');
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
