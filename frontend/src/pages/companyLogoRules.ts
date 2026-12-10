export const MAX_LOGO_SIZE_BYTES = 100 * 1024; // 100 KB
export const LOGO_HELP_TEXT = 'PNG or JPG, up to 100 KB. About 400 pixels wide is plenty.';
const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/jpg'];

export function formatLogoFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function logoFileProblem(file: Pick<File, 'size' | 'type'>): string {
  if (file.size > MAX_LOGO_SIZE_BYTES) {
    return `This file is ${formatLogoFileSize(file.size)}. A logo must be under 100 KB. Make the picture smaller (400 pixels wide is plenty) and choose it again.`;
  }
  if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
    return 'Only PNG, JPG, and JPEG formats are supported.';
  }
  return '';
}
