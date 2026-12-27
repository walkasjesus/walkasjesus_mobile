export function boundedScrollPosition(target: number, contentHeight: number, viewportHeight: number): number {
  return Math.max(0, Math.min(target, contentHeight - viewportHeight));
}

export function revealScrollPosition(current: number, position: number, top: number, height: number, alignBottom: boolean): number {
  const delta = alignBottom ? position - (top + height) + 8 : position - top - 8;
  return Math.max(0, current + delta);
}
