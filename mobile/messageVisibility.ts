export function messageIsVisible(messageTop: number, messageHeight: number, viewportTop: number, viewportBottom: number): boolean {
  if (messageHeight <= 0 || viewportBottom <= viewportTop) return false;
  const visible = Math.max(0, Math.min(viewportBottom, messageTop + messageHeight) - Math.max(viewportTop, messageTop));
  return visible >= Math.min(messageHeight, (viewportBottom - viewportTop) * 0.8);
}
