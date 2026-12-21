export function fitTextScale(availableWidth: number, naturalWidth: number): number {
  // Keep a small margin for platform-specific text measurement and rounding.
  return availableWidth > 0 && naturalWidth > availableWidth ? availableWidth / naturalWidth * 0.99 : 1;
}
