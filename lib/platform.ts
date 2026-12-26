// travel-map-video/lib/platform.ts
// What depends on where the app runs. Change this file to embed the editor somewhere with fewer permissions.

/** True when the app's own /api routes can be used: road routes, wider search and online maps. */
export const ONLINE = true;
export const CAN_LOCATE = true;

export const dataUrl = (path: string) => `/${path}`;

/** Saves a finished video. Resolves to a message for the person. */
export async function saveFile(blob: Blob, filename: string): Promise<string> {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return `Saved as ${filename}`;
}
