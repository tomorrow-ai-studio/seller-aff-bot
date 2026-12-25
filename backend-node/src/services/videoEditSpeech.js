/** Tìm chỗ có tiếng nói trong video và xếp các dòng lời vào đó. Hàm thuần, không nhận dạng chữ. */

const GRID = 0.05;
const MIN_PAUSE = 0.18; // ngắn hơn là phụ âm tắc trong một tiếng
const MIN_SOUND = 0.08;
// Giá phải trả khi dấu câu không rơi vào chỗ nghỉ; hết một dòng lời mà không nghỉ là khó tin nhất
const NO_PAUSE = { line: 4, sentence: 3, comma: 1 };

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

/** Các đoạn [từ, đến] có tiếng, từ mức âm lượng (dB) của mỗi `step` giây. Không phân biệt được với nền thì coi là một đoạn. */
function speechSpans(levels, step) {
  if (!levels.length) return [];
  const sorted = [...levels].sort((a, b) => a - b);
  const top = percentile(sorted, 0.95);
  const floor = percentile(sorted, 0.1);
  const limit = top - floor < 10 ? top - 22 : Math.max(top - 22, floor + 0.35 * (top - floor));
  const spans = [];
  levels.forEach((db, i) => {
    if (db < limit) return;
    const last = spans.at(-1);
    if (last && (i - last[1]) * step < MIN_PAUSE) last[1] = i + 1;
    else spans.push([i, i + 1]);
  });
  return spans.map((s) => trimNoise(levels, s, top)).filter((s) => s && (s[1] - s[0]) * step >= MIN_SOUND)
    .map(([a, b]) => [a * step, b * step]);
}

/** Bỏ tiếng nền dính ở hai đầu đoạn; cả đoạn quá nhỏ so với tiếng nói thì bỏ luôn (null) */
function trimNoise(levels, [from, to], top) {
  const loud = percentile(levels.slice(from, to).sort((a, b) => a - b), 0.9);
  if (loud < top - 15) return null;
  const quiet = (i, j) => levels.slice(i, j).reduce((n, v) => n + v, 0) / (j - i) < loud - 14;
  let [a, b] = [from, to];
  while (b - a > 4 && quiet(a, a + 4)) a++;
  while (b - a > 4 && quiet(b - 4, b)) b--;
  return [a, b];
}

/** Cắt lời ở dấu câu: { line: chỉ số dòng, words, end: loại dấu ở cuối } */
function clausesOf(texts) {
  return texts.flatMap((text, line) => {
    const parts = String(text).split(/(?<=[.!?…,;:])\s+/)
      .map((t) => ({ line, words: (t.match(/[\p{L}\p{N}]+/gu) || []).length, end: /[,;:]$/.test(t) ? 'comma' : 'sentence' }))
      .filter((c) => c.words);
    if (!parts.length) parts.push({ line, words: 1 });
    parts.at(-1).end = 'line';
    return parts;
  });
}

/**
 * Chia phần có tiếng cho các mệnh đề theo đúng thứ tự: mỗi mệnh đề dài gần đúng theo số tiếng,
 * dấu câu rơi vào chỗ nghỉ. Trả { cost, ranges: [[từ, đến] của từng dòng] }.
 */
function fit(texts, spans) {
  const clauses = clausesOf(texts);
  // Trục chỉ gồm phần có tiếng: các khoảng nghỉ co lại thành điểm
  const pauses = [];
  let voiced = 0;
  spans.forEach(([a, b], i) => {
    if (i) pauses.push({ x: voiced, sec: a - spans[i - 1][1], before: spans[i - 1][1], after: a });
    voiced += b - a;
  });
  const points = [{ x: 0, before: spans[0][0], after: spans[0][0] }, ...pauses, { x: voiced, before: spans.at(-1)[1], after: spans.at(-1)[1] }];
  let x0 = 0;
  for (const [a, b] of spans) {
    for (let t = GRID; t < b - a - GRID / 2; t += GRID) points.push({ x: x0 + t, before: a + t, after: a + t });
    x0 += b - a;
  }
  points.sort((p, q) => p.x - q.x);
  // skipped[i]: tổng giá của các khoảng nghỉ nằm trước điểm i, để tính khoảng nghỉ rơi vào giữa mệnh đề
  const skipped = [0];
  points.forEach((p) => skipped.push(skipped.at(-1) + (p.sec ? Math.min(3, p.sec * 6) : 0)));

  const perWord = voiced / clauses.reduce((n, c) => n + c.words, 0);
  const last = points.length - 1;
  let best = points.map((_, i) => (i ? Infinity : 0));
  const from = [];
  clauses.forEach((clause, k) => {
    const want = clause.words * perWord;
    const spread = 2 * (0.25 * want + 0.15) ** 2;
    const next = points.map(() => Infinity);
    from.push(points.map(() => 0));
    const final = k === clauses.length - 1;
    for (let j = final ? last : 1; j <= (final ? last : last - 1); j++) {
      const end = final || points[j].sec ? 0 : NO_PAUSE[clause.end];
      for (let i = 0; i < j; i++) {
        if (best[i] === Infinity) continue;
        const cost = best[i] + (points[j].x - points[i].x - want) ** 2 / spread + skipped[j] - skipped[i + 1] + end;
        if (cost < next[j]) { next[j] = cost; from[k][j] = i; }
      }
    }
    best = next;
  });
  if (best[last] === Infinity) return null;

  const ranges = texts.map(() => [Infinity, 0]);
  for (let k = clauses.length - 1, j = last; k >= 0; k--) {
    const i = from[k][j];
    const range = ranges[clauses[k].line];
    range[0] = Math.min(range[0], points[i].after);
    range[1] = Math.max(range[1], points[j].before);
    j = i;
  }
  return { cost: best[last], ranges };
}

/**
 * Mốc { at, len } của từng dòng lời trong các đoạn có tiếng. Video có thể đọc lời dẫn trước hoặc sau thoại
 * nên thử cả hai, lấy cách khớp chỗ nghỉ hơn. null khi không xếp được.
 */
function placeLines(lines, spans) {
  if (!lines.length || !spans.length) return null;
  const isNarration = (l) => l.line === 'n';
  const indexed = lines.map((l, i) => ({ ...l, i }));
  const narration = indexed.filter(isNarration);
  const dialogue = indexed.filter((l) => !isNarration(l));
  const orders = narration.length && dialogue.length ? [[...narration, ...dialogue], [...dialogue, ...narration]] : [indexed];
  let best = null;
  for (const order of orders) {
    const found = fit(order.map((l) => l.text), spans);
    if (found && (!best || found.cost < best.cost - 1e-6)) best = { ...found, order };
  }
  if (!best) return null;
  const placed = [];
  best.order.forEach((l, k) => {
    const [a, b] = best.ranges[k];
    placed[l.i] = { at: a, len: b - a };
  });
  return placed;
}

module.exports = { speechSpans, placeLines };
