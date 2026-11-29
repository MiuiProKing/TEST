// Supplementary diagnostics ported from the supplied 5-day SQL, Python memory
// module and methode-de-calcul-prediction.ts. The original prediction engines
// are intentionally independent of these calculations.
export const THRESHOLDS = [10, 20, 50, 100, 200, 300, 500];
const minute = 60_000;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const mean = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
export function percentile(a, p) {
  if (!a.length) return null;
  const sorted = [...a].sort((x, y) => x - y);
  const at = (sorted.length - 1) * p, low = Math.floor(at), hi = Math.ceil(at);
  return sorted[low] + (sorted[hi] - sorted[low]) * (at - low);
}
export const median = (a) => percentile(a, .5) ?? 0;
export const mad = (a) => a.length > 1 ? median(a.map(x => Math.abs(x - median(a)))) : 0;
export const stddev = (a) => a.length < 2 ? 0 : Math.sqrt(mean(a.map(x => (x - mean(a)) ** 2)));
export function emaNewestFirst(values, alpha) {
  if (!values.length) return 0;
  let e = values[values.length - 1];
  for (let i = values.length - 2; i >= 0; i--) e = alpha * values[i] + (1 - alpha) * e;
  return e;
}
export function toRound(row) {
  const coefficient = Number(row.coefficient);
  const timestamp = Date.parse(row.round_timestamp ?? row.timestamp);
  if (!Number.isFinite(coefficient) || coefficient < 1 || !Number.isFinite(timestamp)) return null;
  if (row.estimated === true || row.completed === false) return null;
  return { id: String(row.id ?? ''), coefficient, timestamp };
}
export function intervalsFor(rows, asOf = Date.now(), thresholds = THRESHOLDS) {
  const sorted = rows.map(r => r.timestamp == null ? toRound(r) : r).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
  return thresholds.map(target => {
    const events = sorted.filter(r => r.coefficient >= target);
    const gaps = [];
    for (let i = 1; i < events.length; i++) gaps.push((events[i].timestamp - events[i - 1].timestamp) / minute);
    const elapsed = events.length ? Math.max(0, (asOf - events.at(-1).timestamp) / minute) : null;
    const survivors = elapsed == null ? [] : gaps.filter(gap => gap >= elapsed);
    const matched = survivors.filter(gap => gap <= elapsed + 3).length;
    // Historical share of completed gaps, NOT the chance of the next result.
    const share = gaps.length >= 30 && survivors.length >= 15 ? 100 * matched / survivors.length : null;
    return { target, events: events.length, intervals: gaps.length, mean: gaps.length ? mean(gaps) : null,
      median: percentile(gaps, .5), p10: percentile(gaps, .1), p90: percentile(gaps, .9),
      mad: gaps.length ? mad(gaps) : null, elapsed, share, matched, survivors: survivors.length,
      lastAt: events.at(-1)?.timestamp ?? null };
  });
}

export function marketFor(rows, asOf = Date.now()) {
  const latest = rows.map(r => r.timestamp == null ? toRound(r) : r).filter(Boolean).sort((a, b) => b.timestamp - a.timestamp);
  const recent = latest.slice(0, 200), values = recent.map(r => r.coefficient);
  const age = latest.length ? Math.max(0, (asOf - latest[0].timestamp) / 1000) : Infinity;
  if (values.length < 40 || age > 180) return { state: 'pause', title: age > 180 ? 'Данные задерживаются' : 'Недостаточно данных',
    description: 'Нужны свежие завершённые раунды Supabase', score: null, age, sample: values.length };
  const count2 = values.filter(x => x >= 2).length, count10 = values.filter(x => x >= 10).length;
  const geoMean = Math.exp(mean(values.map(x => Math.log(Math.max(x, 1.001)))));
  const ema20 = emaNewestFirst(values.slice(0, 20), 2 / 21), ema50 = emaNewestFirst(values.slice(0, 50), 2 / 51);
  const dispersion = mad(values), volatile = stddev(values);
  let lowStreak = 0;
  for (const v of values) { if (v < 2) lowStreak++; else break; }
  // Descriptive activity index only: not a win probability or stake advice.
  const score = Math.round(clamp(40 + count2 / values.length * 38 + count10 / values.length * 35
    + Math.min(9, geoMean * 2) - Math.min(25, lowStreak * 3), 0, 100));
  const state = lowStreak >= 8 ? 'danger' : lowStreak >= 4 || score < 52 ? 'warn' : 'safe';
  const title = state === 'danger' ? 'Серия низких X · пауза' : state === 'warn' ? 'Рынок нестабильный' : 'Рынок активный';
  const description = `За ${values.length} раундов: ≥2× ${count2}, ≥10× ${count10}`;
  return { state, title, description, score, age, sample: values.length,
    count2, count10, geoMean, ema20, ema50, dispersion, volatile, lowStreak };
}

function gapAnalysis(sorted, target) {
  const hits = sorted.filter(r => r.coefficient >= target);
  const gaps = hits.slice(1).map((r, i) => r.timestamp - hits[i].timestamp);
  return { count: hits.length, last: hits.at(-1)?.timestamp ?? null,
    medGap: median(gaps), madGap: mad(gaps) };
}
export function bigOpportunityFor(rows, asOf = Date.now()) {
  const sorted = rows.map(r => r.timestamp == null ? toRound(r) : r).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);
  const candidates = [], mega = gapAnalysis(sorted, 100);
  if (mega.count >= 5 && mega.last && mega.medGap > 0) {
    const expected = mega.last + mega.medGap, drift = expected - asOf;
    const tolerance = clamp(mega.madGap * 1.4826 || mega.medGap * .35, 2 * minute, 12 * minute);
    const stable = mega.madGap > 0 && mega.madGap < mega.medGap * .5;
    if (stable && (Math.abs(drift) <= tolerance * .7 || asOf - mega.last >= mega.medGap * .9)) {
      const confidence = clamp(55 + Math.min(10, mega.count) + clamp(1 - Math.abs(drift) / tolerance, 0, 1) * 12, 55, 82);
      candidates.push({ score: Math.round(confidence), target: 100, source: 'Цикл 100×',
        at: drift > 0 ? expected : asOf + Math.max(2 * minute, tolerance * .4),
        windowMs: clamp(tolerance, 3 * minute, 10 * minute) });
    }
  }
  const recent = sorted.slice(-80), big20 = recent.filter(r => r.coefficient >= 20).length, big50 = recent.filter(r => r.coefficient >= 50).length;
  if (big50 >= 3 && big20 >= 6) candidates.push({ score: Math.round(clamp(55 + big50 * 5 + big20, 55, 82)),
    target: 120, source: 'Кластер крупных X', at: asOf + 3 * minute, windowMs: 6 * minute });
  if (mega.count >= 4 && mega.last && sorted.length >= 80) {
    const span = sorted.at(-1).timestamp - sorted[0].timestamp, lambda = span > 0 ? mega.count / span : 0;
    const overdue = 1 - Math.exp(-lambda * Math.max(0, asOf - mega.last));
    if (lambda > 0 && overdue >= .75) {
      const eta = clamp(1 / lambda, 90_000, 8 * minute);
      candidates.push({ score: Math.round(clamp(50 + overdue * 30, 50, 80)),
        target: 100, source: 'Ожидание по Пуассону', at: asOf + eta, windowMs: clamp(eta * .8, 3 * minute, 7 * minute) });
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length < 2 && candidates[0].score < 75) return null;
  return { ...candidates[0], score: candidates.length >= 2 ? Math.min(92, candidates[0].score + 5) : candidates[0].score,
    votes: candidates.length };
}

// Direct mathematical port of the Python SupabaseMemoryHistory nearest-neighbor
// model. Never trains against future labels for the live pattern.
export function memoryFor(rows, target, horizon = 3, patternSize = 8) {
  const points = rows.map(r => r.timestamp == null ? toRound(r) : r).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);
  const values = points.map(r => r.coefficient), end = values.length - 1;
  if (end < patternSize + 150) return null;
  const current = values.slice(end - patternSize + 1, end + 1);
  const lastTrainingEnd = end - patternSize - horizon, count = lastTrainingEnd - patternSize + 2;
  const step = Math.max(1, Math.ceil(count / 4000)), candidates = [];
  for (let pos = patternSize - 1; pos <= lastTrainingEnd; pos += step) {
    let distance = 0;
    for (let j = 0; j < patternSize; j++) distance += Math.abs(Math.log1p(values[pos - patternSize + 1 + j]) - Math.log1p(current[j]));
    const success = Math.max(...values.slice(pos + 1, pos + horizon + 1)) >= target ? 1 : 0;
    candidates.push({ distance: distance / patternSize, success, pos });
  }
  candidates.sort((a, b) => a.distance - b.distance || a.pos - b.pos);
  const selected = [];
  for (const item of candidates) {
    if (selected.every(prev => Math.abs(prev.pos - item.pos) >= patternSize + horizon)) selected.push(item);
    if (selected.length >= 60) break;
  }
  if (selected.length < 20) return null;
  const hits = selected.reduce((sum, item) => sum + item.success, 0), frequency = (hits + 1) / (selected.length + 2);
  let referenceHits = 0, referenceCount = 0;
  for (let index = patternSize - 1; index <= lastTrainingEnd; index += horizon) {
    referenceCount++;
    if (Math.max(...values.slice(index + 1, index + horizon + 1)) >= target) referenceHits++;
  }
  return { target, analogs: selected.length, hits, frequency, baseline: (referenceHits + 1) / (referenceCount + 2),
    rounds: values.length, horizon };
}
