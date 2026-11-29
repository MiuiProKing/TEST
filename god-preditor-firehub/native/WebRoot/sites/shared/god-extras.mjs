import { intervalsFor, marketFor, memoryFor, bigOpportunityFor, toRound, THRESHOLDS } from './market-math.mjs';

const fmt = n => n == null || !Number.isFinite(n) ? '—' : n.toFixed(1).replace('.', ',');
const fmtPercent = n => n == null ? '—' : `${fmt(n * 100)}%`;
const stamp = t => t == null ? '—' : new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(t);
const escape = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function kyivMidnight(asOf) {
  const dateParts = timestamp => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(timestamp).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
  const now = dateParts(asOf), desired = Date.UTC(now.year, now.month - 1, now.day);
  let candidate = desired;
  for (let i = 0; i < 3; i++) {
    const local = dateParts(candidate);
    const translated = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    candidate += desired - translated;
  }
  return candidate;
}

async function supabasePage(config, table, params, timeout = 18000) {
  const url = `${config.SUPABASE_URL}/rest/v1/${table}?${new URLSearchParams(params)}`;
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { headers: { apikey: config.SUPABASE_KEY, Accept: 'application/json' },
      cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw Error(`Supabase ${response.status}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw Error('Некорректный ответ Supabase');
    return rows;
  } finally { clearTimeout(timer); }
}

async function getLatest(config) {
  const params = { select: 'id,coefficient,round_timestamp,completed,estimated', completed: 'eq.true',
    estimated: 'eq.false', order: 'round_timestamp.desc,id.desc', limit: '1000' };
  return (await supabasePage(config, 'luckyjet_rounds', params)).map(toRound).filter(Boolean);
}
async function getFiveDays(config, asOf) {
  const from = new Date(asOf - 120 * 3600_000).toISOString(), until = new Date(asOf).toISOString();
  const rows = [], ids = new Set();
  // Only ≥10× events are needed for seven interval thresholds; usually ~2200
  // over 5 days. Stable upper bound and pagination avoid REST's 1000-row cap.
  for (let offset = 0; offset <= 20000; offset += 1000) {
    const page = await supabasePage(config, 'luckyjet_rounds', {
      select: 'id,coefficient,round_timestamp', completed: 'eq.true', estimated: 'eq.false',
      coefficient: 'gte.10', 'round_timestamp': `gte.${from}`, and: `(round_timestamp.lte.${until})`,
      order: 'round_timestamp.asc,id.asc', limit: '1000', offset: String(offset),
    });
    for (const row of page) {
      if (ids.has(row.id)) continue;
      ids.add(row.id);
      const point = toRound(row);
      if (point) rows.push(point);
    }
    if (page.length < 1000) return rows;
    await sleep(10);
  }
  throw Error('История пяти дней слишком велика для полной загрузки');
}

function currentTarget() {
  const x = Number(document.querySelector('#signal .target')?.textContent.replace(/[^\d.,]/g, '').replace(',', '.'));
  return Number.isFinite(x) && x >= 10 ? x : 20;
}
function tile(label, value) { return `<div class="god-extra-tile"><em>${escape(label)}</em><strong>${escape(value)}</strong></div>`; }
function rowsTable(list) {
  return `<div class="god-extra-table-wrap"><table class="god-extra-table"><thead><tr><th>Цель</th><th>События</th><th>Медиана</th><th>80% разрывов</th><th>Прошло</th></tr></thead><tbody>${list.map(r =>
    `<tr><td>≥${r.target}×</td><td>${r.events}</td><td>${fmt(r.median)} м</td><td>${fmt(r.p10)}–${fmt(r.p90)} м</td><td>${fmt(r.elapsed)} м</td></tr>`).join('')}</tbody></table></div>`;
}

export function mountGodExtras(config) {
  if (!document.querySelector('.premium-stage') || window.GODExtras) return;
  const root = document.querySelector('.recent-wrap'), bar = document.createElement('section');
  bar.className = 'god-market-bar'; bar.dataset.state = 'pause'; bar.setAttribute('aria-label', 'Анализ рынка и озвучка');
  bar.innerHTML = `<span class="god-market-icon" id="godMarketIcon">◕</span><button class="god-market-info" id="godMarketOpen" aria-label="Открыть анализ рынка и замеры"><strong id="godMarketTitle">Анализ рынка загружается</strong><small id="godMarketDesc">Сводка Supabase · подробнее здесь ↗</small></button><div class="god-market-score" id="godMarketScore">—<span>БАЛЛ</span></div><button class="god-voice-btn" id="godVoiceButton" type="button" aria-label="Включить русскую озвучку">🔇</button>`;
  root.after(bar);
  const dialog = document.createElement('dialog'); dialog.className = 'god-extra-dialog';
  dialog.innerHTML = `<div class="god-extra-head"><div><p>GOD PREDITOR · AI NEON</p><h2>Анализ рынка и замеры</h2></div><button class="god-extra-close" id="godExtraClose" aria-label="Закрыть">×</button></div><div class="god-extra-body" id="godExtraBody"><p class="god-extra-loading">Загрузка…</p></div>`;
  document.body.append(dialog);
  const $ = id => document.getElementById(id), state = { active: false, voice: false, latest: [], five: [], market: null, last: 0,
    loading: null, lastSpoken: '', lastSignal: '', error: '' };
  const selectedVoice = () => {
    const voices = speechSynthesis.getVoices?.() ?? [];
    return voices.find(v => /Google/i.test(v.name) && /^ru/i.test(v.lang)) ||
      voices.find(v => /Yandex|Milena|Милена|Irina|Ирина/i.test(v.name)) || voices.find(v => /^ru/i.test(v.lang));
  };
  function speak(message, force = false) {
    if (!state.active || !state.voice || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
    if (!force && state.lastSpoken === message) return;
    state.lastSpoken = message;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(message);
    u.lang = 'ru-RU'; u.rate = 1.05; u.pitch = 1; u.volume = .95;
    const voice = selectedVoice(); if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  }
  function voiceButton() {
    $('godVoiceButton').textContent = state.voice ? '🔊' : '🔇';
    $('godVoiceButton').classList.toggle('on', state.voice);
    $('godVoiceButton').setAttribute('aria-label', state.voice ? 'Выключить русскую озвучку' : 'Включить русскую озвучку');
  }
  $('godVoiceButton').addEventListener('click', () => {
    state.voice = !state.voice;
    try { localStorage.setItem('god_preditor_voice_enabled', String(state.voice)); } catch {}
    voiceButton();
    if (state.voice) speak('Озвучка GOD PREDITOR включена', true);
    else if ('speechSynthesis' in window) speechSynthesis.cancel();
  });
  // A user gesture is required for speech on iOS; deliberately starts muted.
  voiceButton();

  function displayMarket() {
    const m = state.market;
    bar.dataset.state = m?.state ?? 'pause';
    $('godMarketIcon').textContent = m?.state === 'safe' ? '●' : m?.state === 'warn' ? '◔' : '!';
    $('godMarketTitle').textContent = m?.title ?? 'Анализ рынка загружается';
    $('godMarketDesc').textContent = state.error ? `Замеры: ${state.error}` : m?.description ?? 'История из Supabase';
    $('godMarketScore').innerHTML = `${m?.score ?? '—'}<span>БАЛЛ</span>`;
  }
  function displayDetails() {
    const m = state.market, body = $('godExtraBody'), now = Date.now();
    if (!m) { body.innerHTML = `<p class="god-extra-loading">Загрузка истории… ${escape(state.error)}</p>`; return; }
    const dayStart = kyivMidnight(now), today = state.five.filter(r => r.timestamp >= dayStart),
      five = intervalsFor(state.five, now), daily = intervalsFor(today, now), target = currentTarget();
    // Main GOD PREDITOR's target/forecast remain authoritative. These are
    // independent descriptive checks from the supplied TS/Python modules.
    const memory = memoryFor(state.latest, target), big = bigOpportunityFor(state.latest, now);
    const nearest = five.find(r => r.target >= target) ?? five.at(-1);
    body.innerHTML = `<span class="god-extra-label">${escape(m.title)} · индекс активности ${m.score ?? '—'}/100</span>
      <h3>📡 Текущий рынок · последние ${m.sample} раундов</h3>
      <div class="god-extra-tiles">${tile('Геометрическое X', fmt(m.geoMean))}${tile('EMA · 20 раундов', fmt(m.ema20))}${tile('EMA · 50 раундов', fmt(m.ema50))}${tile('Серия ниже 2×', m.lowStreak ?? '—')}${tile('Разброс · MAD', fmt(m.dispersion))}${tile('Возраст данных', `${fmt(m.age)} с`)}</div>
      <p class="god-extra-warning">Балл — оценка активности по прошлым раундам, не вероятность выигрыша и не указание ставить деньги.</p>
      <h3>🧬 Замеры за 5 дней · точные раунды</h3>${rowsTable(five)}
      <h3>⏱ Замеры сегодня · время Киева</h3>${rowsTable(daily)}
      <p>Сегодня учитываются только события после 00:00 по Киеву. Для статистики разрывов нужны хотя бы два события одного порога.</p>
      <h3>🧠 Память Python · цель ${escape(target)}×</h3>
      ${memory ? `<div class="god-extra-tiles">${tile('Исторические аналоги', memory.analogs)}${tile('Попадания за 3 раунда', `${memory.hits}/${memory.analogs}`)}${tile('Доля среди аналогов', fmtPercent(memory.frequency))}${tile('Базовая доля', fmtPercent(memory.baseline))}</div>` : '<p>Недостаточно полных независимых аналогов.</p>'}
      <p>Модель ищет похожие последовательности по log(1+X). Историческое совпадение не гарантирует повторение.</p>
      <h3>⚡ BIG X · диагностический расчёт TS</h3>
      ${big ? `<p>${escape(big.source)} · ≥${big.target}×, ориентир ${stamp(big.at)} Киев, допуск ${fmt(big.windowMs / 60_000)} мин. Балл правил ${big.score}/100 · подтверждений ${big.votes}.</p>` : '<p>Условия независимых индикаторов сейчас не выполнены. BIG X сигнал не сформирован.</p>'}
      <h3>📊 Исторические интервалы</h3><p>Для ≥${nearest.target}× прошло ${fmt(nearest.elapsed)} мин после последнего события. Историческая доля завершения разрывов в следующие три минуты: ${nearest.share == null ? 'недостаточно примеров' : `${fmt(nearest.share)}% (${nearest.matched}/${nearest.survivors})`}. Это проверка завершённых промежутков, а не прогноз следующего раунда.</p>
      <div class="god-extra-actions"><button class="god-extra-refresh" id="godExtraRefresh">↻ Обновить Supabase</button><small>Обновлено в ${stamp(state.last)} · Киев</small></div>
      <p class="god-extra-warning">Показатели не влияют на прогнозы основного GOD PREDITOR V2/V3 и не гарантируют результат Lucky Jet.</p>`;
    $('godExtraRefresh').addEventListener('click', () => void refresh(true));
  }
  async function refresh(force = false) {
    if (!state.active || state.loading) return state.loading;
    if (!force && Date.now() - state.last < 300_000) return;
    state.loading = (async () => {
      try {
        const latest = await getLatest(config);
        if (latest.length < 40) throw Error('мало завершённых раундов');
        state.latest = latest; state.market = marketFor(latest); state.last = Date.now(); state.error = '';
        displayMarket();
        if (dialog.open) displayDetails();
        const five = await getFiveDays(config, Date.now());
        state.five = five; state.error = '';
      } catch (error) {
        state.error = error instanceof Error ? error.message : 'Ошибка подключения';
        if (!state.market) state.market = { state: 'pause', title: 'Supabase недоступен', description: state.error, score: null, sample: 0 };
      } finally { displayMarket(); if (dialog.open) displayDetails(); state.loading = null; }
    })();
    return state.loading;
  }
  $('godMarketOpen').addEventListener('click', () => { if (!dialog.open) dialog.showModal(); displayDetails(); void refresh(); });
  $('godExtraClose').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', ev => { if (ev.target === dialog) dialog.close(); });

  function watchSignal() {
    if (!state.active || !state.voice) return;
    const signal = document.querySelector('#signal .signal-content');
    const target = signal?.querySelector('.target')?.textContent.trim(), windowText = signal?.querySelector('.window')?.textContent.trim();
    if (!target || !windowText) return;
    const id = signal.getAttribute('data-signal-id') || `${target}:${windowText}`;
    if (id === state.lastSignal) return;
    state.lastSignal = id;
    speak(`Новый прогноз GOD PREDITOR. Цель ${target.replace('×+', ' икс и выше')}. Временное окно ${windowText.replace('→', ' — ')}. Это статистический ориентир, не гарантия.`);
  }
  const observer = new MutationObserver(() => { if (state.active) watchSignal(); });
  observer.observe(document.querySelector('#signal'), { subtree: true, childList: true });
  window.GODExtras = {
    setActive(active) {
      state.active = !!active;
      if (!active) { if ('speechSynthesis' in window) speechSynthesis.cancel(); }
      else { void refresh(); watchSignal(); }
    },
  };
  // Web version outside the native wrapper works autonomously.
  if (!window.ReactNativeWebView) window.GODExtras.setActive(true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && 'speechSynthesis' in window) speechSynthesis.cancel(); });
  setInterval(() => { if (state.active) { void refresh(); watchSignal(); } }, 15_000);
}
