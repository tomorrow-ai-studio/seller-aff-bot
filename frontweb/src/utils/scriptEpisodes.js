/**
 * Tách kịch bản thành nhiều tập theo dòng bắt đầu bằng “Tập/Chương/Hồi N” (giống quy tắc nhập tiểu thuyết, hỗ trợ nội dung liền sau tiêu đề).
 * @param {string} text
 * @returns {{ split: boolean, episodes: Array<{ title: string, script_content: string }> }}
 */
export function parseScriptIntoEpisodes(text) {
  const raw = (text ?? '').toString()
  const trimmedAll = raw.trim()
  if (!trimmedAll) {
    return { split: false, episodes: [] }
  }

  // Tiếng Việt: “Tập N”, “Chương N”, “Hồi N” (“Hồi” phải kết thúc dòng hoặc có dấu ngăn, tránh nhầm câu văn như “Hồi 5 tuổi…”)
  const VI_MARKER =
    '(?:(?:Tập|Chương)\\s*\\d+(?=$|[\\s:.\\-–—|\\]>])|Hồi\\s*\\d+(?=\\s*(?:$|[:.\\-–—|\\]>])))'
  const markerRe = new RegExp(`^(${VI_MARKER})\\s*(.*)$`, 'i')

  /** Khi các loại ngoặc đầu dòng bọc “Tập N”, làm phẳng thành “Tập 1 …” rồi mới khớp markerRe */
  const TITLE_IN_EP = `(?:${VI_MARKER})`
  const EP_LINE_UNWRAPPERS = [
    new RegExp(`^<\\s*(${TITLE_IN_EP})(?:\\s*>\\s*|\\s{1,})(.*)$`, 'i'),
    // ASCII [ … ] / [ … ] / [ … nội dung
    new RegExp(`^\\[\\s*(${TITLE_IN_EP})(?:\\s*\\]\\s*|\\s*\u3011\\s*|\\s{1,})(.*)$`, 'i'),
  ]

  function normalizeLineForEpisodeMarkers(trimmedLine) {
    const t = trimmedLine
    if (!t) return t
    for (const re of EP_LINE_UNWRAPPERS) {
      const um = re.exec(t)
      if (um) {
        const titlePart = (um[1] || '').trim()
        const bodyPart = (um[2] ?? '').trim()
        return bodyPart ? `${titlePart} ${bodyPart}` : titlePart
      }
    }
    return t
  }

  const lines = raw.split(/\r?\n/)
  const segments = []
  let preamble = []
  let current = null

  function flush() {
    if (!current) return
    const script_content = current.lines.join('\n').replace(/\s+$/, '')
    segments.push({ title: current.title, script_content })
    current = null
  }

  for (const line of lines) {
    const t = normalizeLineForEpisodeMarkers(line.trim().normalize('NFC'))
    const m = t.match(markerRe)
    if (m) {
      if (current) flush()
      current = { title: m[1], lines: preamble.length ? [...preamble] : [] }
      preamble = []
      const tail = (m[2] ?? '').replace(/^[:.\-–—|]\s*/, '')
      if (tail.length) current.lines.push(tail)
    } else if (!current) {
      preamble.push(line)
    } else {
      current.lines.push(line)
    }
  }
  flush()

  if (segments.length === 0) {
    return { split: false, episodes: [{ title: '', script_content: trimmedAll }] }
  }

  const split = segments.length >= 2
  return { split, episodes: segments }
}

/**
 * Ghép danh sách tập thành văn bản thuần (tiêu đề và nội dung mỗi tập xuống dòng), để lưu lại vẫn tách được theo tiêu đề đầu dòng.
 * @param {Array<{ title: string, script_content?: string }>} episodes
 */
export function episodesListToPlainScript(episodes) {
  if (!episodes?.length) return ''
  return episodes
    .map((e) => {
      const t = (e.title || '').trim()
      const body = (e.script_content ?? '').toString().replace(/\s+$/, '')
      return body ? `${t}\n${body}` : t
    })
    .filter(Boolean)
    .join('\n\n')
}
