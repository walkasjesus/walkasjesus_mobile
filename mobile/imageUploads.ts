export const maxImageBytes = 10_000_000;

export function imageUploadData(asset: { base64?: string | null; fileSize?: number } | undefined): string {
  const image = asset?.base64;
  const bytes = image ? image.length / 4 * 3 - (image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0) : 0;
  if (!image || bytes > maxImageBytes || (asset?.fileSize !== undefined && asset.fileSize > maxImageBytes)) {
    throw new Error('Choose an image up to 10 MB.');
  }
  return image;
}
