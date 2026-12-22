export type AvatarColor = { h: number; s: number; v: number };

export function avatarColorHex({ h, s, v }: AvatarColor): string {
  if (![h, s, v].every(Number.isFinite) || h < 0 || h > 360 || s < 0 || s > 100 || v < 0 || v > 100) {
    throw new Error('Invalid avatar color');
  }
  const channel = (offset: number) => {
    const k = (offset + h / 60) % 6;
    return Math.round((v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

export function avatarColorValues(hex: string): AvatarColor {
  if (!/^#[a-f0-9]{6}$/i.test(hex)) throw new Error('Invalid avatar color');
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
  const hue = delta === 0 ? 0 : max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: (hue * 60 + 360) % 360, s: max === 0 ? 0 : delta / max * 100, v: max * 100 };
}
