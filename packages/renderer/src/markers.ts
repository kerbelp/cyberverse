export type Rect = { left: number; top: number; right: number; bottom: number }

export function placeMarker(
  x: number, y: number, width: number, height: number,
  bounds: Rect, occupied: readonly Rect[], compact: boolean,
): Rect | undefined {
  if (x < bounds.left || x > bounds.right || y < bounds.top - 8 || y > bounds.bottom + 8) return
  const gap = compact ? 8 : 9
  const positions = compact
    ? [[0, gap], [0, -height - gap], [width * 0.18, gap + 17], [-width * 0.18, -height - gap - 17],
      [0, height + gap + 12], [0, -2 * height - gap - 12]]
    : [[0, gap], [0, -height - gap]]
  for (const [dx, dy] of positions) {
    const left = Math.max(bounds.left, Math.min(x + dx - width / 2, bounds.right - width))
    const top = y + dy
    const rect = { left, top, right: left + width, bottom: top + height }
    if (rect.right > bounds.right || rect.top < bounds.top || rect.bottom > bounds.bottom) continue
    if (occupied.every(other => rect.right + 5 <= other.left || other.right + 5 <= rect.left ||
      rect.bottom + 5 <= other.top || other.bottom + 5 <= rect.top)) return rect
  }
}
