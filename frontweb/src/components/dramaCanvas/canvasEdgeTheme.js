// Đổi màu đường nối do adapter gán sang biến theme (sáng/tối)
const STROKES = {
  '#34d399': 'var(--ok)',
  '#fbbf24': 'var(--warn)',
  '#818cf8': 'var(--info)',
  '#a78bfa': 'var(--ink-line)',
}

export function themeEdges(edges) {
  return edges.map((e) => {
    const stroke = STROKES[e.style?.stroke]
    return stroke ? { ...e, style: { ...e.style, stroke } } : e
  })
}
