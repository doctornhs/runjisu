/* 훈련 코치와 레이스 해부의 계산. 화면과 분리된 순수 함수(한국어 사이트에서만 불러온다). */
const Coach = (() => {
  const C = typeof Core !== 'undefined' ? Core : require('./core.js');
  const half5 = x => Math.round(x * 2) / 2, tenth = x => Math.round(x * 10) / 10;
  const iso = n => new Date(n * 86400000).toISOString().slice(0, 10);
  const dowOf = n => ((n + 3) % 7 + 7) % 7;                       // 0 월 … 6 일
  const KEY = m => m >= 30000 ? 'full' : m >= 15000 ? 'half' : m >= 8000 ? '10k' : '5k';
  const HARD = { T: 1, I: 1, M: 1, L: 1 };

  /* 종목별 틀: 주간 거리 상한, 장거리 상한, 테이퍼(대회 주가 마지막), 시기별 강도 훈련 */
  const TYPE = {
    full: { peak: 65, long: 32, taper: [0.85, 0.70, 0.40], taperLong: [0.75, 0.50, 0], q: { base: ['T'], build: ['I', 'T'], spec: ['M', 'T'], taper: ['M'] } },
    half: { peak: 50, long: 18, taper: [0.70, 0.45], taperLong: [0.65, 0], q: { base: ['T'], build: ['I', 'T'], spec: ['T', 'I'], taper: ['T'] } },
    '10k': { peak: 42, long: 14, taper: [0.80, 0.50], taperLong: [0.75, 0], q: { base: ['T'], build: ['I', 'T'], spec: ['I', 'T'], taper: ['T'] } },
    '5k': { peak: 36, long: 10, taper: [0.80, 0.50], taperLong: [0.75, 0], q: { base: ['T'], build: ['I', 'T'], spec: ['I', 'T'], taper: ['T'] } },
  };
  const LONG_MAX = { 3: 0.50, 4: 0.48, 5: 0.40, 6: 0.36 };

  /** 지난 30일(그날 제외) 가장 긴 달리기 */
  const longest30 = (runs, dn) => runs.reduce((m, r) => r.dn < dn && r.dn >= dn - 30 && r.km > m ? r.km : m, 0);
  /** 30일 최장 거리의 110%까지. 짧은 거리는 0.1km, 긴 거리는 0.5km 단위로 내린다 */
  const allow = ref => ref < 10 ? Math.floor(ref * 11 + 1e-9) / 10 : Math.floor(ref * 2.2 + 1e-9) / 2;

  /** 강도 훈련을 놓을 요일: 장거리와 서로에게서 이틀 이상 떨어진 곳 */
  function layout(dows, q) {
    const long = dows.includes(6) ? 6 : dows.includes(5) ? 5 : dows[dows.length - 1];
    const gap = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 7 - d); };
    const rest = dows.filter(d => d !== long);
    for (; q > 0; q--) {
      let best = null;
      const consider = set => {
        const all = set.concat(long); let g = 9, sum = 0;
        for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const x = gap(all[i], all[j]); g = Math.min(g, x); sum += x; }
        if (g >= 2 && (!best || g > best.g || (g === best.g && sum > best.sum))) best = { g, sum, set };
      };
      if (q === 1) rest.forEach(a => consider([a]));
      else rest.forEach((a, i) => rest.slice(i + 1).forEach(b => consider([a, b])));
      if (best) return { long, hard: best.set };
    }
    return { long, hard: [] };
  }

  /** cfg: { start, race:{date,m}, idx, wk, longest, dows:[0..6] } → 대회 날까지의 주별 계획 */
  function build(cfg) {
    const t0 = C.dayNum(cfg.start), tr = C.dayNum(cfg.race.date);
    const dows = (cfg.dows || []).slice().sort((a, b) => a - b);
    if (!(cfg.idx > 0) || !(cfg.wk >= 8 && cfg.wk <= 160) || !(cfg.longest >= 2) || dows.length < 3 || dows.length > 6 || !(tr > t0) || tr - t0 > 300) return null;
    const key = KEY(cfg.race.m), T = TYPE[key], z = C.paces(cfg.idx), eMid = (z.eSlow + z.eFast) / 2, days = dows.length;
    const w0 = C.weekIdx(t0), wr = C.weekIdx(tr), n = wr - w0 + 1;
    const cap150 = Math.floor(150 * 60 / eMid * 2) / 2, capLong = Math.min(cap150, T.long);
    const peak = Math.max(cfg.wk, Math.min(T.peak, cfg.wk * 1.8, days * 14, days * 75 * 60 / eMid));
    const nt = Math.min(T.taper.length, n), nl = n - nt;
    const runs = [{ dn: t0 - 1, km: cfg.longest }], weeks = [];
    let load = cfg.wk, topLong = 0;

    for (let k = 0; k < n; k++) {
      const mon = (w0 + k) * 7 - 3, tap = k >= nl ? k - nl + (T.taper.length - nt) : -1;
      const down = tap < 0 && k > 0 && (nl - 1 - k) % 4 === 3;
      let W, phase;
      if (tap >= 0) { W = load * T.taper[tap]; phase = k === n - 1 ? 'race' : 'taper'; }
      else {
        if (down) W = load * 0.78;
        else { if (k > 0) load = Math.min(peak, load + Math.max(1, load * 0.07)); W = load; }
        const f = k / nl; phase = nl < 4 ? 'spec' : f < 0.35 ? 'base' : f < 0.7 ? 'build' : 'spec';
      }
      const out = [];
      if (phase === 'race') {
        /* 대회 주: 전날은 쉬고, 그 앞은 짧게. 한 번만 대회 리듬을 섞는다 */
        const rd = dowOf(tr), cand = dows.filter(d => d < rd - 1 && mon + d >= t0).slice(-3);
        const e = Math.max(2.5, Math.min(7, half5(load * 0.11)));
        cand.forEach((d, i) => {
          const far = rd - d;
          const lastLong = weeks.length ? weeks[weeks.length - 1].days.filter(x => x.role === 'L').pop() : null, w0k = key === 'full' ? 6 : 5;
          if (i === 0 && far >= 3 && load >= 20 && !(lastLong && mon + d - lastLong.dn < 2) && w0k <= allow(longest30(runs, mon + d))) { const w = key === 'full' ? 3 : 2; out.push({ dn: mon + d, role: key === 'full' ? 'M' : 'T', km: w + 3, session: { kind: key === 'full' ? 'M' : 'T', reps: w, repM: 1000, restSec: 60, work: w, wu: 2, cd: 1 } }); }
          else out.push({ dn: mon + d, role: 'E', km: e, strides: i === cand.length - 1 });
        });
        out.push({ dn: tr, role: 'R', km: tenth(cfg.race.m / 1000) });
      } else {
        const ref = longest30(runs, mon + 6) || cfg.longest, lim = allow(ref);
        let longKm;
        if (tap >= 0) longKm = half5(Math.max(3, topLong * T.taperLong[tap] || W * 0.33));
        else {
          longKm = Math.min(Math.max(capLong, 0), lim, W * LONG_MAX[days]);
          if (down) longKm = Math.min(longKm, Math.max(3, topLong * 0.7));
          longKm = longKm < 10 ? Math.floor(longKm * 10 + 1e-6) / 10 : Math.floor(longKm * 2 + 1e-6) / 2;
        }
        longKm = Math.min(longKm, lim);
        let q = W < 20 ? 0 : (days >= 5 && W >= 40 && !down && tap < 0) ? 2 : 1;
        let use = dows.slice(), pos, sess, easy, rest;
        for (;;) {
          pos = layout(use, q); q = pos.hard.length;
          const kinds = down ? ['T'] : T.q[phase];
          sess = Array.from({ length: q }, (_, i) => C.buildSession(kinds[(i + (phase === 'spec' && q === 1 ? k % 2 : 0)) % kinds.length], W, z));
          easy = use.filter(d => d !== pos.long && !pos.hard.includes(d));
          rest = W - longKm - sess.reduce((s, x) => s + x.km, 0);
          if (sess.some(s => s.km > lim || s.km > longKm + 2) || (easy.length && rest / easy.length < 3 && q > 0)) { q--; continue; }
          if (easy.length > 1 && rest / easy.length < 2.5) { const near = d => Math.min.apply(null, [pos.long].concat(pos.hard).map(h => Math.min(Math.abs(d - h), 7 - Math.abs(d - h)))); const drop = easy.slice().sort((a, b) => near(a) - near(b))[0]; use = use.filter(d => d !== drop); continue; }
          break;
        }
        const each = easy.length ? Math.max(2, Math.min(half5(rest / easy.length), longKm, lim)) : 0;
        use.forEach(d => {
          const dn = mon + d; if (dn < t0) return;
          if (d === pos.long) {
            const x = { dn, role: 'L', km: longKm };
            if (key === 'full' && phase === 'spec' && !down && W >= 40 && longKm >= 16 && (nl - 1 - k) % 2 === 1) x.mKm = Math.round(longKm * 0.25);
            out.push(x);
          } else if (pos.hard.includes(d)) { const s = sess[pos.hard.indexOf(d)]; out.push({ dn, role: s.kind, km: s.km, session: s }); }
          else out.push({ dn, role: 'E', km: each });
        });
        if (!q) { const e = out.find(x => x.role === 'E' && x.km >= 3); if (e && W >= 12) e.strides = true; }
        /* 대회가 주초에 있으면 직전 며칠을 비운다 */
        for (let i = out.length - 1; i >= 0; i--) {
          const g = tr - out[i].dn;
          if (g < 2) out.splice(i, 1);
          else if (g < 7 && out[i].role === 'L') out[i] = { dn: out[i].dn, role: 'E', km: Math.min(longKm, 6) };
        }
      }
      out.sort((a, b) => a.dn - b.dn);
      out.forEach(x => { x.d = iso(x.dn); if (x.role !== 'R') runs.push({ dn: x.dn, km: x.km }); if (x.role === 'L') topLong = Math.max(topLong, x.km); });
      weeks.push({ k, start: iso(mon), phase, down, km: tenth(out.reduce((s, x) => s + (x.role === 'R' ? 0 : x.km), 0)), days: out });
    }
    return { key, weeks, n, topLong, topWeek: Math.max.apply(null, weeks.map(w => w.km)), cap150, paces: z, idx: cfg.idx, race: cfg.race, start: cfg.start, longest: cfg.longest, daysLeft: tr - t0 };
  }

  /** 이 준비로 대회를 뛰어도 되는지. 2 충분, 1 완주 목표로 천천히, 0 권하지 않음 */
  function verdict(p) {
    const need = { full: [Math.min(26, p.cap150 * 0.93), 16], half: [Math.min(15, p.cap150 * 0.93), 11], '10k': [8, 6], '5k': [4, 3] }[p.key];
    const top = Math.max(p.topLong, p.longest);
    return { level: top >= need[0] ? 2 : top >= need[1] ? 1 : 0, top, need: tenth(need[0]) };
  }

  /** 지난 기록에 맞춰 앞으로의 훈련을 고친다.
      st: { 'YYYY-MM-DD': { s:'done'|'skip'|'pain', lv:1|2, feel:'hard' } }, logRuns: [{ d, km }] */
  function adapt(plan, st, logRuns, todayIso) {
    const t = C.dayNum(todayIso), all = [];
    const weeks = plan.weeks.map(w => ({ ...w, days: w.days.map(x => { const y = { ...x, st: st[x.d] || null }; all.push(y); return y; }) }));
    const by = {}; all.forEach(x => { by[x.dn] = x; });
    const soften = (x, f, why) => { if (x.role === 'R' || x.role === 'off' || x.dn < t || x.st) return; x.was = x.was || { role: x.role, km: x.km }; if (HARD[x.role]) { x.role = 'E'; delete x.session; delete x.mKm; } x.strides = false; x.km = Math.max(2, half5(x.km * f)); x.why = why; };
    Object.keys(st).sort().forEach(d => {
      const s = st[d], dn = C.dayNum(d);
      if (s.s === 'pain' && s.lv >= 2) {
        for (let i = 1; i <= 7; i++) { const x = by[dn + i]; if (x && x.role !== 'R' && x.dn >= t && !x.st) { x.was = { role: x.role, km: x.km }; x.role = 'off'; x.km = 0; delete x.session; x.why = 'pain2'; } }
        for (let i = 8; i <= 14; i++) if (by[dn + i]) soften(by[dn + i], 0.6, 'back');
      } else if (s.s === 'pain') { for (let i = 1; i <= 3; i++) if (by[dn + i]) soften(by[dn + i], 0.7, 'pain1'); }
      else if (s.s === 'done' && s.feel === 'hard') { for (let i = 1; i <= 2; i++) { const x = by[dn + i]; if (x && HARD[x.role] && x.role !== 'L') { soften(x, 0.8, 'hard'); break; } } }
    });
    /* 실제로 달린 거리로 30일 최장 거리를 다시 세어, 넘치는 날을 줄인다 */
    const real = (logRuns || []).map(r => ({ dn: C.dayNum(r.d), km: r.km })).concat([{ dn: C.dayNum(plan.start) - 1, km: plan.longest }]);
    all.forEach(x => {
      if (x.role === 'R' || x.role === 'off') return;
      if (x.dn < t) { if (!x.st && x.dn >= t - 4) real.push({ dn: x.dn, km: x.km }); return; }   // 표시를 잊은 최근 나흘은 달린 것으로 본다
      if (!x.st) {
        const ref = longest30(real, x.dn), lim = ref > 0 ? allow(ref) : Math.max(3, plan.longest * 0.6);
        if (x.km > lim + 1e-9) { x.was = x.was || { role: x.role, km: x.km }; x.km = Math.max(2, Math.floor(lim * 2) / 2 || lim); x.ref = ref; x.why = x.why || 'cap'; if (x.session) { x.role = 'E'; delete x.session; } if (x.mKm) delete x.mKm; }
      }
      if (!x.st) real.push({ dn: x.dn, km: x.km });
    });
    weeks.forEach(w => { w.km = tenth(w.days.reduce((s, x) => s + (x.role === 'R' ? 0 : x.km), 0)); });
    const past = all.filter(x => x.dn < t && x.role !== 'R');
    const ran = (logRuns || []).some(r => { const d = C.dayNum(r.d); return d <= t && d > t - 10; });
    const stale = past.filter(x => x.dn >= t - 14).length >= 3 && C.dayNum(plan.start) <= t - 9 && !ran && !all.some(x => x.st && x.dn > t - 10);
    const marked = past.concat(by[t] && by[t].st ? [by[t]] : []);
    return { ...plan, weeks, all, today: by[t] || null, next: all.find(x => x.dn > t && x.role !== 'off') || null, stale,
      done: marked.filter(x => x.st && x.st.s === 'done').length, due: marked.length, weekNow: weeks.find(w => { const m = C.dayNum(w.start); return t >= m && t < m + 7; }) || null };
  }

  /* ── 레이스 해부 ── */
  const POINTS = { 42195: [5, 10, 15, 20, 21.0975, 25, 30, 35, 40, 42.195], 21097.5: [5, 10, 15, 20, 21.0975], 10000: [2, 4, 5, 6, 8, 10] };
  const toSec = s => { const p = String(s).trim().split(':').map(Number); if (p.some(x => !(x >= 0)) || p.length < 2 || p.length > 3) return NaN; if (p[p.length - 1] >= 60 || (p.length === 3 && p[1] >= 60)) return NaN; return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };

  /** 기록 사이트에서 복사한 글에서 지점과 통과 시각을 읽는다. 한 줄에 시각이 여럿이면 첫 번째(누적 기록) */
  function parseSplits(text, meters) {
    const pts = POINTS[meters], res = {};
    const flat = String(text || '').replace(/,/g, '.').replace(/\r/g, '');
    const re = /(하프|half|골인|결승|finish|풀|full|\d{1,2}(?:\.\d+)?\s*(?:km|k|㎞))[^\d]*?(\d{1,2}:\d{2}(?::\d{2})?)/gi;
    let m;
    while ((m = re.exec(flat))) {
      const w = m[1].toLowerCase();
      const km = /하프|half/.test(w) ? 21.0975 : /골인|결승|finish|풀|full/.test(w) ? meters / 1000 : parseFloat(w);
      const p = pts.find(x => Math.abs(x - km) <= (x % 1 ? 0.12 : 0.05)), sec = toSec(m[2]);
      if (p && sec > 0 && !res[p]) res[p] = sec;
    }
    return res;
  }

  /** cum: { km: 누적 초 } → 구간, 벽, 유형 */
  function autopsy(cum, meters) {
    const D = meters / 1000, ks = Object.keys(cum).map(Number).filter(k => cum[k] > 0).sort((a, b) => a - b);
    if (!ks.length || Math.abs(ks[ks.length - 1] - D) > 0.01) return { err: 'finish' };
    if (ks.length < 4) return { err: 'few' };
    const seg = []; let pk = 0, ps = 0;
    for (const k of ks) {
      const sec = cum[k] - ps, pace = sec / (k - pk);
      if (!(sec > 0) || pace < 120 || pace > 1200) return { err: 'bad', km: k };
      seg.push({ from: pk, to: k, sec, pace, cum: cum[k] }); pk = k; ps = cum[k];
    }
    /* 너무 짧은 구간(20→21.1km)은 계측 오차가 커서 다음 구간과 합쳐 본다 */
    const segs = [];
    seg.forEach((s, i) => { const L = segs[segs.length - 1]; if (L && L.short) { L.to = s.to; L.sec += s.sec; L.cum = s.cum; L.pace = L.sec / (L.to - L.from); L.short = false; } else segs.push({ ...s, short: s.to - s.from < D * 0.035 && i < seg.length - 1 }); });
    const at = km => { let a = 0, b = 0; for (const s of seg) { if (km <= s.to + 1e-9) return b + (km - a) * s.pace; a = s.to; b = s.cum; } return b; };
    const total = cum[ks[ks.length - 1]], avg = total / D, h1 = at(D / 2), h2 = total - h1, drift = (h2 - h1) / h1 * 100;
    const startKm = segs.filter(s => s.to <= D * 0.4 + 1e-9).pop(), base = startKm ? startKm.cum / startKm.to : segs[0].pace;
    let wall = null;
    for (let i = 0; i < segs.length; i++) {
      if (segs[i].from < D * 0.35) continue;
      const rest = segs.slice(i), rp = rest.reduce((s, x) => s + x.sec, 0) / rest.reduce((s, x) => s + x.to - x.from, 0);
      if (segs[i].pace > base * 1.08 && rp > base * 1.10) { wall = { km: segs[i].from, pace: rp, pct: (rp / base - 1) * 100, lost: rest.reduce((s, x) => s + x.sec, 0) - base * (D - segs[i].from) }; break; }
    }
    const type = drift <= -0.5 ? 'neg' : drift <= 3 ? 'even' : drift <= 8 ? 'fade' : 'crash';
    const last = segs[segs.length - 1], prev = segs[segs.length - 2];
    return { seg, segs, total, avg, h1, h2, drift, base, early: (avg - base) / avg * 100, wall, type, kick: last.pace < prev.pace * 0.97, slow: segs.reduce((a, b) => b.pace > a.pace ? b : a), fast: segs.reduce((a, b) => b.pace < a.pace ? b : a) };
  }

  return { build, adapt, verdict, layout, KEY, POINTS, parseSplits, autopsy, toSec, iso, dowOf, longest30, allow };
})();
if (typeof module !== 'undefined') module.exports = Coach;
/* 훈련 코치·레이스 해부 화면. app.js 다음에 불러오고, 한국어 화면에만 들어간다. */
(() => {
  'use strict';
  const RJ = window.RJ, SITE = window.SITE || {};
  if (!RJ) return;
  const { store, track, copyText, evalHome, loadHome, currentIndex, fmt } = RJ;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  const pad = n => String(n).padStart(2, '0'), km = v => (Math.round(v * 10) / 10).toString();
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const DOW = ['월', '화', '수', '목', '금', '토', '일'], dowL = dn => DOW[Coach.dowOf(dn)];
  const md = dn => { const d = new Date(dn * 86400000); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일'; };
  const link = v => (SITE.links && SITE.links[v]) || (SITE.paths && SITE.paths[v]) || '#' + v;
  const inj = s => (SITE.links ? link('injury').replace(/#.*$/, '') + s + '/' : '#injury');
  const DIST = { 5000: '5K', 10000: '10K', 21097.5: '하프', 42195: '풀코스' };
  const COLOR = { E: 'e', L: 'e', M: 'm', T: 't', I: 'i', R: 'r' };
  const PHASE = { base: '기초', build: '강화', spec: '대회 맞춤', taper: '테이퍼', race: '대회 주' };
  const PHASE_WHY = { base: '편한 거리로 바탕을 만드는 때입니다.', build: '유산소 능력을 끌어올리는 때입니다.', spec: '대회 페이스를 몸에 익히는 때입니다.', taper: '거리를 줄여 피로를 덜어 내는 때입니다.', race: '새로 할 것은 없습니다. 쉬고, 먹고, 자는 것이 훈련입니다.' };
  const KIND = { E: '이지 런', L: '장거리', T: '역치 훈련', I: '인터벌', M: '마라톤 페이스', R: '대회', off: '쉬는 날' };
  const cfg0 = () => store.get('coach', null), sts = () => store.get('coachSt', {}) || {}, runs = () => store.get('runs', null) || [];

  function tell(x, z) {
    const e = fmt.pace(z.eFast) + '~' + fmt.pace(z.eSlow), s = x.session;
    if (x.role === 'off') return { pace: '', how: '통증이 있어 비워 둔 날입니다. 아프지 않은 범위에서 걷기나 자전거만 하세요.' };
    if (x.role === 'E') return { pace: e, how: '옆 사람과 대화가 되는 속도로 끝까지.' + (x.strides ? ' 마지막에 20초 가속주를 4번, 사이는 충분히 걷습니다.' : '') };
    if (x.role === 'L') return { pace: e, how: x.mKm ? `처음 ${km(x.km - x.mKm)}km는 편하게, 마지막 ${x.mKm}km는 ${fmt.pace(z.m)}/km로 올려 마칩니다.` : '느린 쪽 페이스로 시작해 끝까지 편하게. 45분마다 물이나 젤을 연습하세요.' };
    if (x.role === 'T') return { pace: fmt.pace(z.t), how: `준비 ${km(s.wu)}km 편하게 → 1km × ${s.reps}번(사이 1분 걷기) → 마무리 ${km(s.cd)}km. 편하게 힘든 정도입니다.` };
    if (x.role === 'I') return { pace: fmt.pace(z.i), how: `준비 ${km(s.wu)}km 편하게 → ${s.repM}m × ${s.reps}번(사이마다 달린 시간만큼 조깅) → 마무리 ${km(s.cd)}km.` };
    if (x.role === 'M') return { pace: fmt.pace(z.m), how: `준비 ${km(s.wu)}km 편하게 → ${km(s.work)}km를 대회 페이스로 → 마무리 ${km(s.cd)}km.` };
    return { pace: '', how: '여기까지 온 것을 믿고, 첫 5km는 참으세요.' };
  }
  const WHY = {
    pain1: () => '통증이 있었다고 해서 사흘 동안 가볍게 바꿨습니다.', pain2: () => '심한 통증 뒤라 일주일을 비웠습니다.',
    back: () => '쉬고 돌아오는 주라 60%로 줄였습니다.', hard: () => '지난 훈련이 힘들었다고 해서 편한 달리기로 바꿨습니다.',
    cap: x => x.ref ? `지난 30일 가장 길게 달린 거리가 ${km(x.ref)}km라, 급증을 막으려고 ${km(x.was.km)}km에서 줄였습니다.` : '한 달 동안 달린 기록이 없어 짧게 다시 시작합니다.',
  };
  function load() {
    const c = cfg0(); if (!c) return null;
    const p = Coach.build(c); if (!p) return null;
    return Coach.adapt(p, sts(), runs(), today());
  }

  /* ───────── 오늘의 훈련 카드: 첫 화면과 코치 화면이 함께 쓴다 ───────── */
  const AREAS = [['무릎 앞', 'runners-knee'], ['무릎 바깥', 'it-band-syndrome'], ['정강이', 'shin-splints'], ['종아리', 'calf-strain'], ['아킬레스', 'achilles-tendinopathy'], ['발바닥', 'plantar-fasciitis'], ['허벅지 뒤', 'hamstring-strain'], ['고관절', 'hip-groin-pain']];
  let ui = { mode: '' };

  /* ───────── 안드로이드 앱: 계획을 앱에 넘겨 매일 알림과 홈 화면 위젯에 쓴다 ───────── */
  const inApp = !!RJ.inApp;
  function appData() {
    const c = cfg0(), p = load(); if (!c || !p) return 'none';
    const z = p.paces, r = Math.round, pc = x => ({ T: r(z.t) + '-0', I: r(z.i) + '-0', M: r(z.m) + '-0', E: r(z.eFast) + '-' + r(z.eSlow), L: r(z.eFast) + '-' + r(z.eSlow) }[x.role] || '0-0');
    return c.race.date.replace(/-/g, '') + '~' + p.all.map(x => [Coach.iso(x.dn).replace(/-/g, ''), x.role === 'off' ? 'O' : x.role, r(x.km * 10), pc(x), x.st ? x.st.s[0] : '-'].join('.')).join('_');
  }
  function toApp(host) {
    const d = appData(); store.set('appSent', d);
    location.href = 'intent://' + host + '?d=' + encodeURIComponent(d) + '#Intent;scheme=runjisu;package=com.runjisu.app;end';
  }
  if (inApp) document.addEventListener('click', e => {
    if (e.target.closest('[data-app-remind]')) { track('app_remind'); toApp('reminder'); return; }
    if (e.target.closest('a[href]')) return;
    setTimeout(() => { const last = store.get('appSent', null); if (last && last !== appData()) toApp('sync'); }, 50);
  });
  function todayCard(box, home) {
    const c = cfg0(), p = load();
    if (!c || !p) { box.innerHTML = ''; box.hidden = true; document.documentElement.classList.remove('has-coach'); return null; }
    box.hidden = false;
    const t = Core.dayNum(today()), tr = Core.dayNum(c.race.date), left = tr - t, z = p.paces, x = p.today;
    const pct = Math.max(2, Math.min(100, Math.round((1 - left / Math.max(1, tr - Core.dayNum(c.start))) * 100)));
    const head = `<div class="cd-top"><div><small>${esc(c.race.name)}</small><b class="cd-d num">${left > 0 ? 'D-' + left : left === 0 ? 'D-DAY' : '완주'}</b></div><div class="cd-run" aria-hidden="true"><i style="width:${pct}%"></i></div></div>`;
    let body;
    if (left < 0) {
      body = `<p class="cd-k">대회가 끝났습니다</p><h2>수고하셨습니다.<br>어떤 레이스였나요?</h2><p>5km 구간 기록을 넣으면 어디서 페이스가 꺾였는지, 다음에는 어떻게 뛰면 좋을지 짚어 드립니다.</p>
        <div class="cd-acts"><a class="btn cd-main" href="${link('autopsy')}">내 레이스 해부하기</a><a class="btn cd-sub" href="${link('after')}">완주 뒤 2주 회복법</a><button type="button" class="btn cd-sub" data-cd="end">새 대회 준비하기</button></div>`;
    } else if (x && x.role === 'R') {
      body = `<p class="cd-k">오늘</p><h2>대회 날입니다</h2><p>${tell(x, z).how}</p><div class="cd-acts"><a class="btn cd-main" href="${link('race')}">구간표 보기</a><a class="btn cd-sub" href="${link('raceday')}">당일 아침 점검표</a></div>`;
    } else if (x) {
      const q = tell(x, z), done = x.st && x.st.s;
      body = `<p class="cd-k">오늘의 훈련 · ${dowL(x.dn)}요일</p>
        <h2>${KIND[x.role]}${x.km ? ` <span class="num">${km(x.km)}</span><small>km</small>` : ''}</h2>
        ${q.pace ? `<p class="cd-pace"><span class="num">${q.pace}</span>/km${x.role !== 'off' ? ` · 약 ${Math.round(x.km * (HARDK[x.role] ? (z.eSlow + z.t) / 2 : (z.eSlow + z.eFast) / 2) / 60)}분` : ''}</p>` : ''}
        <p>${q.how}</p>${x.why ? `<p class="cd-why">↳ ${WHY[x.why](x)}</p>` : ''}`;
      if (done) body += `<p class="cd-done">${{ done: '✓ 오늘 훈련을 마쳤습니다.', skip: '오늘은 쉬기로 했습니다. 내일 몰아서 하지 않아도 됩니다.', pain: x.st.lv >= 2 ? '다리를 절 만큼 아프면 달리기를 멈추고 진료를 받으세요. 일주일을 비워 두었습니다.' : '사흘 동안 가벼운 훈련으로 바꿔 두었습니다. 그래도 아프면 멈추세요.' }[done]} <button type="button" class="linkish" data-cd="undo">되돌리기</button></p>${done === 'pain' ? painLinks() : ''}`;
      else if (ui.mode === 'done') body += `<div class="cd-form"><label>달린 거리 <input type="text" inputmode="decimal" id="cd-km" value="${km(x.km)}" maxlength="5"> km</label><label>시간(선택) <input type="text" inputmode="numeric" id="cd-min" placeholder="분" maxlength="3"> 분</label>
          <p>느낌은 어땠나요?</p><div class="cd-acts"><button type="button" class="btn cd-main" data-cd="save" data-feel="ok">할 만했다</button><button type="button" class="btn cd-sub" data-cd="save" data-feel="hard">많이 힘들었다</button><button type="button" class="linkish" data-cd="back">취소</button></div><p class="err" role="alert" id="cd-err" hidden></p></div>`;
      else if (ui.mode === 'pain') body += `<div class="cd-form"><p>얼마나 아픈가요?</p><div class="cd-acts"><button type="button" class="btn cd-sub" data-cd="pain" data-lv="1">뻐근하고 거슬린다</button><button type="button" class="btn cd-sub" data-cd="pain" data-lv="2">절뚝이거나 콕 찍어 아프다</button><button type="button" class="linkish" data-cd="back">취소</button></div></div>`;
      else body += x.role === 'off' ? painLinks() : `<div class="cd-acts"><button type="button" class="btn cd-main" data-cd="done">달렸어요</button><button type="button" class="btn cd-sub" data-cd="skip">오늘은 쉴래요</button><button type="button" class="btn cd-sub" data-cd="ouch">아파요</button></div>`;
    } else {
      const nx = p.next;
      body = `<p class="cd-k">오늘 · ${dowL(t)}요일</p><h2>쉬는 날</h2><p>쉬는 동안 몸이 강해집니다. 가볍게 걷거나 푹 주무세요.</p>${nx ? `<p class="cd-next">다음 훈련 <b>${dowL(nx.dn)}요일 ${KIND[nx.role]} ${km(nx.km)}km</b></p>` : ''}`;
    }
    const wk = p.weekNow, strip = wk && left >= 0 ? `<ol class="cd-week" aria-label="이번 주">${[0, 1, 2, 3, 4, 5, 6].map(i => {
      const dn = Core.dayNum(wk.start) + i, y = wk.days.find(v => v.dn === dn), s = y && y.st && y.st.s;
      return `<li class="${dn === t ? 'now ' : ''}${s || ''}"><span>${DOW[i]}</span><i style="${y && y.role !== 'off' ? `--zc:var(--${COLOR[y.role]})` : ''}" class="${y && y.role !== 'off' ? 'on' : ''}">${s === 'done' ? '✓' : s === 'pain' ? '!' : s === 'skip' ? '–' : y && y.km ? Math.round(y.km) : ''}</i></li>`; }).join('')}</ol>` : '';
    const miss = p.all.filter(v => v.dn < t && v.dn >= t - 3 && !v.st && v.role !== 'R' && v.role !== 'off').pop();
    const ask = miss && left >= 0 && !p.stale ? `<p class="cd-ask">${dowL(miss.dn)}요일 ${KIND[miss.role]} ${km(miss.km)}km는 달렸나요? <button type="button" class="linkish" data-cd="late" data-d="${miss.d}" data-km="${miss.km}" data-role="${miss.role}">네, 달렸어요</button><button type="button" class="linkish" data-cd="lateno" data-d="${miss.d}">아니요</button></p>` : '';
    const stale = p.stale && left >= 7 ? `<p class="cd-ask">열흘 넘게 달린 기록이 없습니다. 놓친 훈련을 따라잡으려 하지 말고, 지금 몸에 맞춰 계획을 다시 짜세요. <button type="button" class="linkish" data-cd="replan">오늘부터 다시 맞추기</button></p>` : '';
    box.innerHTML = `<section class="coach-day${ui.pop ? ' pop' : ''}" aria-label="오늘의 훈련">${head}<div class="cd-body">${body}</div>${ask}${stale}${strip}${inApp && left >= 0 ? '<button type="button" class="btn cd-sub cd-app" data-app-remind>매일 알림 · 홈 화면 위젯</button>' : ''}${home && left >= 0 ? `<a class="cd-all" href="${link('coach')}">대회까지 전체 계획 보기 →</a>` : ''}</section>`;
    ui.pop = false;
    return p;
  }
  const HARDK = { T: 1, I: 1, M: 1 };
  const painLinks = () => `<div class="cd-pain"><span>아픈 곳</span>${AREAS.map(a => `<a href="${inj(a[1])}">${a[0]}</a>`).join('')}</div>`;
  const mark = (d, v) => { const s = Object.assign({}, sts()); if (v) s[d] = v; else delete s[d]; store.set('coachSt', s); };
  function addRun(d, dist, min, role) {
    const r = { id: 'c' + d, d, km: Math.round(dist * 100) / 100, kind: role === 'off' ? 'E' : role };
    if (min > 0) r.min = min;
    store.set('runs', runs().filter(x => x.id !== r.id).concat(r));
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-cd]'); if (!b) return;
    const a = b.dataset.cd, d = today(), p = load(), x = p && p.today;
    if (a === 'done') ui.mode = 'done';
    else if (a === 'ouch') ui.mode = 'pain';
    else if (a === 'back') ui.mode = '';
    else if (a === 'save') {
      const dist = num($('#cd-km').value), min = num($('#cd-min').value) || 0, er = $('#cd-err');
      const bad = !(dist >= 0.5 && dist <= 100) ? '거리는 0.5km에서 100km 사이로 적어 주세요.' : min > 0 && (min * 60 / dist < 150 || min * 60 / dist > 1200) ? '거리와 시간이 맞지 않습니다. 시간은 비워 두어도 됩니다.' : '';
      if (bad) { er.textContent = bad; er.hidden = false; return; }
      addRun(d, dist, min, x.role); mark(d, { s: 'done', feel: b.dataset.feel }); ui = { mode: '', pop: true }; track('coach_done', { role: x.role, feel: b.dataset.feel });
    } else if (a === 'skip') { mark(d, { s: 'skip' }); track('coach_skip'); }
    else if (a === 'pain') { mark(d, { s: 'pain', lv: +b.dataset.lv }); ui.mode = ''; track('coach_pain', { lv: b.dataset.lv }); }
    else if (a === 'undo') { mark(d, null); store.set('runs', runs().filter(r => r.id !== 'c' + d)); ui.mode = ''; }
    else if (a === 'late') { addRun(b.dataset.d, num(b.dataset.km), 0, b.dataset.role); mark(b.dataset.d, { s: 'done' }); }
    else if (a === 'lateno') mark(b.dataset.d, { s: 'skip' });
    else if (a === 'replan') replan();
    else if (a === 'end') { store.set('coach', null); store.set('coachSt', {}); if (!$('#coach-app')) { location.href = link('coach'); return; } }
    refresh();
  });
  function replan() {
    const c = Object.assign({}, cfg0()), t = Core.dayNum(today()), rs = runs().map(r => ({ dn: Core.dayNum(r.d), km: r.km }));
    const m = rs.filter(r => r.dn > t - 28 && r.dn <= t).reduce((s, r) => s + r.km, 0) / 4, lg = Coach.longest30(rs, t + 1);
    c.start = today(); c.wk = Math.max(8, Math.min(c.wk, Math.round(Math.max(m, c.wk * 0.6)))); c.longest = Math.max(3, Math.round((lg || c.longest * 0.6) * 10) / 10);
    store.set('coach', c); track('coach_replan');
  }

  /* ───────── 코치 화면 ───────── */
  const app = $('#coach-app');
  let draft = null, openWeek = -1;
  function initDraft() {
    const rs = runs(), t = Core.dayNum(today()), h = loadHome(), rl = SITE.races || [];
    const wk4 = rs.filter(r => Core.dayNum(r.d) > t - 28).reduce((s, r) => s + r.km, 0) / 4, lg = Coach.longest30(rs.map(r => ({ dn: Core.dayNum(r.d), km: r.km })), t + 1);
    const saved = store.get('coachDraft', null), up = rl.filter(r => Core.dayNum(r.date) >= t + 7);
    const def = up.find(r => r.id === 'seoul') || up[0];
    draft = Object.assign({ rid: def ? def.id : 'own', date: Coach.iso(t + 84), m: def ? def.m[0] : 21097.5, name: '', wk: wk4 >= 8 ? Math.round(wk4) : 25, longest: lg >= 3 ? km(lg) : 10, dows: [1, 3, 5, 6] }, saved || {});
    try { const q = new URLSearchParams(location.search).get('race'), r = rl.find(x => x.id === q); if (r) { draft.rid = r.id; draft.m = r.m[0]; } } catch (e) { /* 주소 값 없이 */ }
    if (draft.rid !== 'own' && !up.some(r => r.id === draft.rid)) { draft.rid = def ? def.id : 'own'; if (def) draft.m = def.m[0]; }
    draft.h = { dist: h.dist === 'custom' ? '10000' : h.dist, h: h.dist === 'custom' ? '' : h.h, m: h.dist === 'custom' ? '55' : h.m, s: h.dist === 'custom' ? '00' : h.s }; draft.ex = !!h.example;
  }
  function draftCfg() {
    const r = (SITE.races || []).find(x => x.id === draft.rid), ev = evalHome(Object.assign({}, loadHome(), draft.h));
    const race = r ? { id: r.id, name: r.name, date: r.date, m: +draft.m } : { id: 'own', name: draft.name.trim() || DIST[draft.m] + ' 대회', date: draft.date, m: +draft.m };
    const wk = num(draft.wk), lg = num(draft.longest), left = /^\d{4}-\d\d-\d\d$/.test(race.date) ? Core.dayNum(race.date) - Core.dayNum(today()) : NaN;
    let err = '';
    if (!(left >= 7)) err = '대회 날짜는 오늘부터 일주일 뒤부터 고를 수 있습니다.';
    else if (left > 300) err = '대회까지 300일이 넘게 남았습니다. 그때까지는 먼저 가까운 하프나 10K를 목표로 잡아 보세요.';
    else if (ev.msg) err = ev.msg;
    else if (!(wk >= 0) || !(wk <= 160)) err = '한 주에 달리는 거리를 숫자로 적어 주세요.';
    else if (wk < 8) err = 'start';
    else if (!(lg >= 2 && lg <= 60)) err = '최근 한 달 동안 가장 길게 달린 거리를 2km에서 60km 사이로 적어 주세요.';
    else if (draft.dows.length < 3) err = '달릴 요일을 3일 이상 골라 주세요.';
    return { err, cfg: err ? null : { v: 1, start: today(), race, idx: Math.round(ev.idx * 100) / 100, wk, longest: lg, dows: draft.dows.slice() } };
  }
  function setupForm() {
    const rl = (SITE.races || []).filter(r => Core.dayNum(r.date) >= Core.dayNum(today()) + 7), r = rl.find(x => x.id === draft.rid), ms = r ? r.m : [5000, 10000, 21097.5, 42195];
    if (!ms.includes(+draft.m)) draft.m = ms[0];
    return `<form class="panel form co-form" id="co-form" novalidate>
      <fieldset><legend><i>1</i> 어떤 대회인가요?</legend>
        <label class="sr" for="co-race">대회</label><select id="co-race">${rl.map(x => `<option value="${esc(x.id)}"${x.id === draft.rid ? ' selected' : ''}>${esc(x.name)} · ${md(Core.dayNum(x.date))}</option>`).join('')}<option value="own"${draft.rid === 'own' ? ' selected' : ''}>다른 대회 직접 넣기</option></select>
        ${r ? '' : `<div class="grid-2"><div class="field"><label for="co-date">대회 날짜</label><input type="date" id="co-date" value="${esc(draft.date)}"></div><div class="field"><label for="co-name">대회 이름(선택)</label><input type="text" id="co-name" maxlength="30" value="${esc(draft.name)}" autocomplete="off"></div></div>`}
        <div class="seg" role="radiogroup" aria-label="종목">${ms.map(m => `<input type="radio" name="co-m" id="co-m${m}" value="${m}"${+draft.m === m ? ' checked' : ''}><label for="co-m${m}">${DIST[m]}</label>`).join('')}</div></fieldset>
      <fieldset><legend><i>2</i> 최근 기록은요?</legend>
        <div class="row"><label class="sr" for="co-rd">거리</label><select id="co-rd" class="co-rd">${[['3000', '3K'], ['5000', '5K'], ['10000', '10K'], ['21097.5', '하프'], ['42195', '풀']].map(o => `<option value="${o[0]}"${draft.h.dist === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select>
        <span class="row time"><label class="sr" for="co-h">시간</label><input type="text" class="short" id="co-h" inputmode="numeric" maxlength="1" placeholder="0" value="${esc(draft.h.h)}"><span class="unit">시간</span><label class="sr" for="co-mi">분</label><input type="text" class="short" id="co-mi" inputmode="numeric" maxlength="3" value="${esc(draft.h.m)}"><span class="unit">분</span><label class="sr" for="co-s">초</label><input type="text" class="short" id="co-s" inputmode="numeric" maxlength="2" value="${esc(draft.h.s)}"><span class="unit">초</span></span></div></fieldset>
      <fieldset><legend><i>3</i> 요즘 얼마나 달리나요?</legend>
        <div class="grid-2"><div class="field"><label for="co-wk">한 주 거리</label><div class="row"><input type="text" class="short" id="co-wk" inputmode="decimal" maxlength="5" value="${esc(draft.wk)}"><span class="unit">km</span></div></div>
        <div class="field"><label for="co-lg">최근 한 달 가장 긴 달리기</label><div class="row"><input type="text" class="short" id="co-lg" inputmode="decimal" maxlength="5" value="${esc(draft.longest)}"><span class="unit">km</span></div></div></div></fieldset>
      <fieldset><legend><i>4</i> 달릴 수 있는 요일은요?</legend>
        <div class="co-dows" role="group" aria-label="요일">${DOW.map((d, i) => `<button type="button" data-dow="${i}" aria-pressed="${draft.dows.includes(i)}">${d}</button>`).join('')}</div></fieldset>
      <p class="err" id="co-err" role="alert" hidden></p>
      <button type="button" class="btn big" id="co-go">이 계획으로 시작하기</button>
      <p class="note">가입은 없습니다. 계획과 기록은 이 기기에만 저장됩니다.</p></form>`;
  }
  function readForm() {
    const g = id => { const el = $('#' + id); return el ? el.value : undefined; };
    draft.rid = g('co-race'); if (g('co-date') !== undefined) { draft.date = g('co-date'); draft.name = g('co-name'); }
    const m = $('input[name="co-m"]:checked'); if (m) draft.m = +m.value;
    draft.h = { dist: g('co-rd'), h: g('co-h'), m: g('co-mi'), s: g('co-s') }; draft.wk = g('co-wk'); draft.longest = g('co-lg');
    const keep = Object.assign({}, draft); delete keep.h; delete keep.ex; store.set('coachDraft', keep);
  }

  const VERD = {
    2: p => ['준비할 시간이 충분합니다', `가장 긴 달리기가 ${km(p.topLong)}km까지 늘어납니다. 계획의 80%만 지켜도 좋은 레이스가 됩니다.`],
    1: p => ['완주를 목표로 잡으세요', `안전하게 늘리면 가장 긴 달리기가 ${km(Math.max(p.topLong, p.longest))}km입니다. 기록보다 끝까지 편하게 가는 전략이 맞습니다.`],
    0: p => ['이번 종목은 권하지 않습니다', `부상 없이 늘릴 수 있는 가장 긴 달리기가 ${km(Math.max(p.topLong, p.longest))}km에 그칩니다. 한 단계 짧은 종목으로 나가거나 더 뒤의 대회를 고르는 편이 안전합니다.`],
  };
  function chart(p) {
    const W = 640, H = 170, n = p.weeks.length, bw = (W - 8) / n, max = Math.max(1, p.topWeek), t = Core.dayNum(today());
    return `<svg class="co-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="주간 거리: ${km(p.weeks[0].km)}km에서 시작해 가장 많은 주 ${km(p.topWeek)}km, 대회 주 ${km(p.weeks[n - 1].km)}km">${p.weeks.map((w, i) => {
      const h = Math.max(3, w.km / max * 118), s = Core.dayNum(w.start), now = t >= s && t < s + 7;
      return `<g data-wk="${i}"><rect x="${(4 + i * bw).toFixed(1)}" y="${(138 - h).toFixed(1)}" width="${Math.max(2, bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="4" class="ph-${w.phase}${now ? ' now' : ''}"/>${n <= 18 || w.km === p.topWeek ? `<text x="${(4 + i * bw + (bw - 4) / 2).toFixed(1)}" y="${(132 - h).toFixed(1)}">${Math.round(w.km)}</text>` : ''}</g>`; }).join('')}<text class="ax" x="4" y="160" style="text-anchor:start">${md(Core.dayNum(p.weeks[0].start))}</text><text class="ax" x="${W - 4}" y="160" style="text-anchor:end">${md(Core.dayNum(p.race.date))}</text></svg>`;
  }
  function weeksHtml(p) {
    const t = Core.dayNum(today());
    return p.weeks.map((w, i) => {
      const s = Core.dayNum(w.start), now = t >= s && t < s + 7, open = openWeek === i || (openWeek < 0 && (now || (i === 0 && t < s)));
      return `<details class="co-wk"${open ? ' open' : ''} data-i="${i}"><summary><span class="co-n">${i + 1}주</span><span class="co-w"><b>${md(s)}~${md(s + 6)}</b><small>${PHASE[w.phase]}${w.down ? ' · 쉬어 가는 주' : ''}${now ? ' · 이번 주' : ''}</small></span><span class="co-k num">${km(w.km)}<small>km</small></span></summary><p class="note">${w.down ? '거리를 줄여 그동안 쌓은 훈련을 몸에 남기는 주입니다.' : PHASE_WHY[w.phase]}</p><ul>${w.days.map(x => {
        const q = tell(x, p.paces);
        return `<li class="${x.st ? x.st.s : ''}"><span class="co-dd">${dowL(x.dn)}<small>${new Date(x.dn * 86400000).getUTCDate()}</small></span><span class="z" style="--zc:var(--${COLOR[x.role] || 'e'})">${x.role === 'off' ? '–' : x.role === 'L' ? 'E' : x.role === 'R' ? '★' : x.role}</span><div><b>${KIND[x.role]}${x.km ? ' ' + km(x.km) + 'km' : ''}</b>${q.pace ? `<em class="num">${q.pace}/km</em>` : ''}<p>${q.how}</p>${x.why ? `<p class="cd-why">↳ ${WHY[x.why](x)}</p>` : ''}</div>${x.st ? `<i class="co-st">${{ done: '✓', skip: '쉼', pain: '통증' }[x.st.s]}</i>` : ''}</li>`; }).join('')}</ul></details>`; }).join('');
  }
  function planHtml(p, preview) {
    const v = Coach.verdict(p), vt = VERD[v.level](p), pm = Core.raceMinutes(p.idx, p.race.m);
    return `<section class="panel co-verd lv${v.level}"><h2>${vt[0]}</h2><p>${vt[1]}</p>
        <div class="co-facts"><div><b class="num">${p.daysLeft}</b><span>일 남음</span></div><div><b class="num">${p.weeks.length}</b><span>주 훈련</span></div><div><b class="num">${km(p.topWeek)}</b><span>가장 많은 주(km)</span></div><div><b class="num">${fmt.time(pm)}</b><span>지금 실력 예상</span></div></div>${v.level === 0 && preview && p.race.m > 10000 ? `<button type="button" class="btn ghost small" id="co-short">${p.race.m > 30000 ? '하프로' : '10K로'} 바꿔 보기</button>` : ''}</section>
      <section class="panel"><h2>대회까지 한눈에${preview ? ` <span class="tag">${draft.ex ? '예시 기록' : '미리 보기'}</span>` : ''}</h2>${chart(p)}<p class="co-leg"><span class="ph-base">기초</span><span class="ph-build">강화</span><span class="ph-spec">대회 맞춤</span><span class="ph-taper">테이퍼</span></p></section>
      <section class="panel co-weeks"><h2>주별 훈련</h2>${weeksHtml(p)}</section>`;
  }
  function icsText(p) {
    const f = s => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
    const fold = l => { let o = '', n = 0; for (const ch of l) { const c = ch.codePointAt(0), w = c < 128 ? 1 : c < 2048 ? 2 : c < 65536 ? 3 : 4; if (n + w > 74) { o += '\r\n '; n = 1; } o += ch; n += w; } return o; };
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', t = Core.dayNum(today()), out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//runjisu//coach//KO', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:' + f('런지수 훈련 · ' + p.race.name)];
    p.all.filter(x => x.dn >= t && x.role !== 'off').forEach(x => { const q = tell(x, p.paces);
      out.push('BEGIN:VEVENT', 'UID:coach-' + x.d + '@runjisu.com', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + x.d.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + Coach.iso(x.dn + 1).replace(/-/g, ''), 'SUMMARY:' + f(x.role === 'R' ? '🏁 ' + p.race.name : `${KIND[x.role]} ${km(x.km)}km${q.pace ? ' · ' + q.pace + '/km' : ''}`), 'DESCRIPTION:' + f(q.how + '\n' + (SITE.siteUrl || '') + '/training-plan/'), 'END:VEVENT'); });
    return out.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
  }
  const pack = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unpack = s => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
  function valid(c) { return c && c.race && /^\d{4}-\d\d-\d\d$/.test(c.start) && /^\d{4}-\d\d-\d\d$/.test(c.race.date) && DIST[c.race.m] && Array.isArray(c.dows) && c.dows.every(d => Number.isInteger(d) && d >= 0 && d < 7) && Coach.build(c); }

  function renderApp() {
    if (!app) return;
    const c = cfg0(), p = c && load();
    if (p) {
      const cur = currentIndex(), moved = !cur.example && Math.abs(cur.idx - c.idx) > 0.3;
      app.innerHTML = `<div id="co-today"></div>${moved ? `<p class="co-new">첫 화면의 기록이 바뀌었습니다(${esc(cur.basis)}). <button type="button" class="linkish" data-co="pace">새 기록으로 페이스 맞추기</button></p>` : ''}
        <section class="panel co-prog"><h2>지금까지</h2><div class="meter" role="img" aria-label="지난 훈련 ${p.due}번 가운데 ${p.done}번 완료"><span class="band" style="left:0;width:${p.due ? Math.round(p.done / p.due * 100) : 0}%;background:var(--ok)"></span></div><p>${p.due ? `훈련 ${p.due}번 가운데 <b>${p.done}번</b>을 마쳤습니다.` : '첫 훈련을 기다리고 있습니다.'} 다 채우지 못해도 괜찮습니다.</p></section>${planHtml(p, false)}
        <section class="panel"><h2>계획 쓰기</h2><div class="acts"><button type="button" class="btn" data-co="ics">휴대폰 달력에 넣기</button><button type="button" class="btn ghost" data-co="week">이번 주 복사</button><button type="button" class="btn ghost" data-co="move">다른 기기로 옮길 링크</button></div><p class="note">달력에 넣은 뒤 계획이 바뀌면 다시 받아 넣으세요. 옮기는 링크에는 계획과 완료 표시만 담기고, 링크를 가진 사람은 볼 수 있습니다.</p><p><button type="button" class="linkish" data-co="redo">오늘 상태로 다시 맞추기</button><button type="button" class="linkish" data-co="new">다른 대회로 새로 짜기</button></p></section>`;
      todayCard($('#co-today'), false);
    } else {
      if (!draft) initDraft();
      app.innerHTML = `<div class="co-split">${setupForm()}<div id="co-prev" class="stack" aria-live="polite"></div></div>`;
      preview();
    }
  }
  function preview() {
    const r = draftCfg(), er = $('#co-err'), box = $('#co-prev');
    er.hidden = !r.err || r.err === 'start'; er.textContent = r.err === 'start' ? '' : r.err;
    $('#co-go').disabled = !!r.err;
    if (r.err === 'start') { box.innerHTML = `<section class="panel co-verd lv1"><h2>대회보다 먼저, 8주</h2><p>아직 한 주에 8km가 안 된다면 대회 훈련보다 달리는 습관이 먼저입니다. 걷기와 달리기를 섞어 30분을 쉬지 않고 달리는 데까지 가는 순서를 정리해 두었습니다.</p><a class="btn" href="${link('start')}">달리기 시작 첫 8주 →</a></section>`; return; }
    if (r.err) return;
    const p = Coach.build(r.cfg); if (!p) return;
    box.innerHTML = planHtml(Coach.adapt(p, {}, [], today()), true);
  }
  if (app) {
    app.addEventListener('input', e => { if (!e.target.closest('#co-form')) return; if (['co-rd', 'co-h', 'co-mi', 'co-s'].includes(e.target.id)) draft.ex = false; readForm(); if (e.target.id !== 'co-race') preview(); });
    app.addEventListener('change', e => { if (e.target.id === 'co-race') { readForm(); const r = (SITE.races || []).find(x => x.id === draft.rid); if (r && !r.m.includes(+draft.m)) draft.m = r.m[0]; renderApp(); $('#co-race').focus(); } });
    app.addEventListener('submit', e => e.preventDefault());
    app.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('.co-wk') && e.target.open) openWeek = +e.target.dataset.i; }, true);
    app.addEventListener('click', e => {
      const d = e.target.closest('[data-dow]'), co = e.target.closest('[data-co]'), g = e.target.closest('[data-wk]');
      if (d) { const i = +d.dataset.dow, on = draft.dows.includes(i); if (!on && draft.dows.length >= 6) return; draft.dows = on ? draft.dows.filter(x => x !== i) : draft.dows.concat(i).sort(); d.setAttribute('aria-pressed', String(!on)); readForm(); preview(); return; }
      if (g) { const w = $$('.co-wk', app)[+g.dataset.wk]; if (w) { w.open = true; w.scrollIntoView({ block: 'center', behavior: 'smooth' }); } return; }
      if (e.target.id === 'co-short') { const m = +draft.m > 30000 ? 21097.5 : 10000, r = (SITE.races || []).find(x => x.id === draft.rid); if (r && !r.m.includes(m)) { if (r.m.includes(10000)) draft.m = 10000; else { draft.date = r.date; draft.rid = 'own'; draft.m = m; } } else draft.m = m; const k = Object.assign({}, draft); delete k.h; store.set('coachDraft', k); renderApp(); return; }
      if (e.target.id === 'co-go') {
        readForm(); const r = draftCfg(); if (r.err) return preview();
        store.set('home', Object.assign({}, loadHome(), draft.h, { km: '', example: false }));
        store.set('goal', { id: r.cfg.race.id, name: r.cfg.race.name, date: r.cfg.race.date, dist: String(r.cfg.race.m) });
        store.set('coach', r.cfg); store.set('coachSt', {}); openWeek = -1; track('coach_start', { race: r.cfg.race.id, dist: String(r.cfg.race.m), weeks: Coach.build(r.cfg).n });
        renderApp(); window.scrollTo({ top: 0 }); return;
      }
      if (!co) return;
      const a = co.dataset.co, p = load();
      if (a === 'ics') { const u = URL.createObjectURL(new Blob([icsText(p)], { type: 'text/calendar;charset=utf-8' })), l = document.createElement('a'); l.href = u; l.download = 'runjisu-plan.ics'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); track('coach_ics'); }
      else if (a === 'week') { const w = p.weekNow || p.weeks[0]; copyText(co, [`이번 주 훈련 · ${p.race.name} D-${Core.dayNum(p.race.date) - Core.dayNum(today())}`].concat(w.days.map(x => { const q = tell(x, p.paces); return `${dowL(x.dn)}  ${KIND[x.role]} ${km(x.km)}km${q.pace ? ' · ' + q.pace + '/km' : ''}`; }), ['런지수 ' + (SITE.siteUrl || '')]).join('\n')); }
      else if (a === 'move') copyText(co, location.href.split(/[?#]/)[0] + '#p=' + pack({ c: cfg0(), s: sts() }));
      else if (a === 'pace') { const c = Object.assign({}, cfg0(), { idx: Math.round(currentIndex().idx * 100) / 100 }); store.set('coach', c); renderApp(); }
      else if (a === 'redo' || a === 'new') {
        if (!co.dataset.sure) { co.dataset.sure = '1'; co.textContent = a === 'new' ? '지금 계획을 지우고 새로 짤까요? 한 번 더 누르세요' : '남은 계획을 다시 짭니다. 한 번 더 누르세요'; return; }
        if (a === 'redo') replan(); else { store.set('coach', null); store.set('coachSt', {}); draft = null; }
        openWeek = -1; renderApp();
      }
    });
    const m = /[#&]p=([\w-]+)/.exec(location.hash);
    if (m) { let o = null; try { o = unpack(m[1]); } catch (e) { /* 깨진 링크 */ }
      const box = $('#coach-import');
      if (o && valid(o.c) && box) {
        box.hidden = false; box.innerHTML = `<b>옮겨 온 계획이 있습니다</b><span>${esc(o.c.race.name)} · ${esc(o.c.race.date)}${cfg0() ? ' · 이 기기의 지금 계획은 지워집니다' : ''}</span><button type="button" class="btn small">이 계획 쓰기</button>`;
        $('button', box).addEventListener('click', () => { const s = {}; Object.keys(o.s || {}).forEach(k => { const v = o.s[k]; if (/^\d{4}-\d\d-\d\d$/.test(k) && v && ['done', 'skip', 'pain'].includes(v.s)) s[k] = { s: v.s, lv: +v.lv || undefined, feel: v.feel === 'hard' ? 'hard' : undefined }; }); store.set('coach', o.c); store.set('coachSt', s); box.hidden = true; history.replaceState(null, '', location.pathname + (SITE.paths ? '' : '#coach')); renderApp(); });
      } }
  }

  /* ───────── 레이스 해부 ───────── */
  (function autopsyApp() {
    const root = $('#au-app'); if (!root) return;
    const EX = { m: 42195, v: { 5: '23:11', 10: '46:59', 15: '1:10:09', 20: '1:35:05', 21.0975: '1:40:57', 25: '2:02:07', 30: '2:30:25', 35: '3:00:11', 40: '3:34:35', 42.195: '3:48:04' }, ex: true };
    let st = store.get('autopsy', null) || EX, res = null;
    const lab = (k, m) => Math.abs(k - m / 1000) < 0.01 ? '골인' : k === 21.0975 ? '하프' : k + 'km';
    const TYPE = {
      neg: ['후반 가속형', '뒤로 갈수록 빨라졌습니다. 힘을 아낄 줄 아는 레이스입니다. 다음에는 처음 5km를 km당 2~3초만 당겨 보세요.'],
      even: ['고른 레이스형', '전반과 후반이 거의 같습니다. 가진 힘을 고르게 쓴, 가장 효율적인 방식입니다. 기록을 더 줄이는 열쇠는 전략보다 훈련입니다.'],
      fade: ['조금 앞쏠림형', '후반에 조금 처졌습니다. 흔한 모습이고, 출발만 다듬어도 훨씬 편해집니다.'],
      crash: ['앞쏠림형', '앞에서 쓴 힘을 뒤에서 갚은 레이스입니다. 체력보다 출발 속도를 먼저 고치면 가장 빨리 좋아집니다.'],
    };
    function values() { const cum = {}; Coach.POINTS[st.m].forEach(k => { const v = (st.v[k] || '').trim(); if (v) cum[k] = Coach.toSec(v); }); return cum; }
    function form() {
      root.innerHTML = `<div class="co-split"><form class="panel form" id="au-form" novalidate>
        <div class="field"><span class="lab">종목</span><div class="seg" role="radiogroup" aria-label="종목">${[42195, 21097.5, 10000].map(m => `<input type="radio" name="au-m" id="au-m${m}" value="${m}"${st.m === m ? ' checked' : ''}><label for="au-m${m}">${DIST[m]}</label>`).join('')}</div></div>
        <div class="field"><label for="au-paste">기록 사이트 글을 그대로 붙여 넣기</label><textarea id="au-paste" placeholder="5km 00:23:11&#10;10km 00:46:59&#10;…"></textarea><p class="note" id="au-got">통과 시각(누적)만 골라 아래 칸을 채웁니다.</p></div>
        <div class="au-grid">${Coach.POINTS[st.m].map(k => `<label><span>${lab(k, st.m)}</span><input type="text" inputmode="text" data-k="${k}" value="${esc(st.v[k] || '')}" placeholder="–" autocomplete="off" maxlength="8"></label>`).join('')}</div>
        <p class="err" id="au-err" role="alert" hidden></p><p class="note">출발부터 그 지점까지 걸린 시간입니다. 1:10:09처럼 적고, 모르는 칸은 비워 두세요.</p>${st.ex ? '<button type="button" class="btn ghost small" id="au-clear">비우고 내 기록 넣기</button>' : ''}</form><div class="stack" id="au-out" aria-live="polite"></div></div>`;
      out();
    }
    function graph(r) {
      const W = 640, H = 230, L = 46, D = st.m / 1000, ps = r.segs.map(s => s.pace), lo = Math.min(...ps) - 8, hi = Math.max(...ps) + 8, X = k => L + (W - L - 10) * k / D, Y = p => 14 + 176 * (p - lo) / (hi - lo);
      const bars = r.segs.map(s => `<rect x="${(X(s.from) + 1.5).toFixed(1)}" y="${Y(s.pace).toFixed(1)}" width="${(X(s.to) - X(s.from) - 3).toFixed(1)}" height="${(198 - Y(s.pace)).toFixed(1)}" rx="4" class="${r.wall && s.from >= r.wall.km - 0.01 ? 'bad' : ''}"/><text x="${((X(s.from) + X(s.to)) / 2).toFixed(1)}" y="${(Y(s.pace) - 4).toFixed(1)}">${X(s.to) - X(s.from) > 34 ? fmt.pace(s.pace) : ''}</text>`).join('');
      return `<svg class="au-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="구간별 km당 페이스. 막대가 높을수록 빠릅니다."><line x1="${L}" x2="${W - 10}" y1="${Y(r.avg).toFixed(1)}" y2="${Y(r.avg).toFixed(1)}"/>${bars}<text class="ax" x="${L - 6}" y="${(Y(r.avg) + 4).toFixed(1)}" style="text-anchor:end">평균</text>${r.segs.map(s => `<text class="ax" x="${X(s.to).toFixed(1)}" y="218"${Math.abs(s.to - D) < 0.01 ? ' style="text-anchor:end"' : ''}>${Math.abs(s.to - D) < 0.01 ? '골인' : D - s.to < D * 0.06 ? '' : Math.round(s.to * 10) / 10}</text>`).join('')}</svg>`;
    }
    function out() {
      const box = $('#au-out'), er = $('#au-err'), r = Coach.autopsy(values(), st.m);
      const msg = { finish: '골인 기록을 넣어 주세요.', few: '골인까지 네 곳 이상의 통과 시각이 필요합니다.', bad: `${r.km ? lab(r.km, st.m) : ''} 기록이 앞 지점과 맞지 않습니다. 출발부터 걸린 누적 시간인지 확인해 주세요.` }[r.err] || '';
      er.hidden = !msg; er.textContent = msg; if (r.err) { res = null; box.innerHTML = ''; return; }
      res = r; const T = TYPE[r.type], D = st.m / 1000, gap = Math.abs(r.h2 - r.h1);
      const f5 = r.segs[0], lines = [];
      if (r.wall) lines.push(`<li><b>${km(r.wall.km)}km에서 페이스가 꺾였습니다.</b> 그 뒤로 평균 ${fmt.pace(r.wall.pace)}/km, 앞부분보다 ${Math.round(r.wall.pct)}% 느려졌습니다. 앞 속도를 지켰다고 가정한 시간보다 ${fmt.time(r.wall.lost / 60)} 늦게 들어온 셈입니다.</li>`);
      else lines.push('<li><b>크게 꺾인 곳이 없습니다.</b> 끝까지 페이스를 지켰습니다.</li>');
      lines.push(`<li><b>가장 힘들었던 구간은 ${km(r.slow.from)}~${km(r.slow.to)}km</b>, ${fmt.pace(r.slow.pace)}/km였습니다.${r.kick ? ' 그래도 마지막에 다시 속도를 올렸습니다.' : ''}</li>`);
      if (r.early > 2) lines.push(`<li><b>초반이 빨랐습니다.</b> 처음 ${km(D * 0.4)}km 안쪽을 전체 평균보다 km당 ${Math.round(r.avg - r.base)}초 빠르게 달렸습니다.</li>`);
      const next = r.type === 'crash' || r.type === 'fade'
        ? [`첫 5km는 <b>${fmt.pace(r.avg)}/km보다 빠르지 않게</b> 출발합니다. 이번 첫 구간(${fmt.pace(f5.pace)})보다 답답하게 느껴지는 것이 맞습니다.`, `같은 기록을 고르게 나누면 하프 지점을 이번보다 ${fmt.time((r.total / 2 - r.h1) / 60)} 늦게 지나도 됩니다.`, D > 30 ? '첫 젤은 배고프기 전에, 30~40분 안에 먹고 그 간격을 지킵니다. 장거리 훈련에서 먼저 연습하세요.' : '첫 급수대부터 조금씩 마십니다.']
        : [`이번 평균 <b>${fmt.pace(r.avg)}/km</b>로 출발하고, 절반을 지나서도 여유가 있으면 조금씩 당깁니다.`, '전략은 이미 좋습니다. 기록을 줄이려면 역치 훈련과 장거리를 꾸준히 쌓으세요.'];
      box.innerHTML = `<section class="panel au-type t-${r.type}"><p class="cd-k">${st.ex ? '예시 · 운영자의 2026 인천마라톤' : '내 레이스 유형'}</p><h2>${T[0]}</h2><p>${T[1]}</p><div class="co-facts"><div><b class="num">${fmt.time(r.total / 60)}</b><span>기록</span></div><div><b class="num">${fmt.pace(r.avg)}</b><span>평균 /km</span></div><div><b class="num">${r.h2 >= r.h1 ? '+' : '−'}${fmt.time(gap / 60)}</b><span>후반 − 전반</span></div></div></section>
        <section class="panel"><h2>구간 페이스</h2>${graph(r)}<ul class="prose">${lines.join('')}</ul></section>
        <section class="panel"><h2>다음 레이스는 이렇게</h2><ol class="au-next">${next.map(x => `<li>${x}</li>`).join('')}</ol><div class="acts"><button type="button" class="btn" id="au-band">고른 페이스 밴드 받기</button><button type="button" class="btn ghost" id="au-img">결과 이미지 저장</button></div>
        <div class="cta"><span>이 기록으로 다음 대회까지 훈련 짜기</span><a href="${link('coach')}" id="au-coach">훈련 코치 →</a></div></section>
        <p class="note">통과 시각만으로 읽은 결과입니다. 코스 오르막, 더위, 바람, 화장실에 들른 시간은 알 수 없으니 그날의 기억과 함께 보세요.</p>`;
    }
    function card() {
      const r = res, c = document.createElement('canvas'), W = 1080, H = 1350; c.width = W; c.height = H; const x = c.getContext('2d'), F = '"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif', B = '"Black Han Sans",' + F, D = st.m / 1000;
      x.fillStyle = '#0a111e'; x.fillRect(0, 0, W, H); const g = x.createLinearGradient(0, 0, 0, 760); g.addColorStop(0, '#13265e'); g.addColorStop(1, '#0a111e'); x.fillStyle = g; x.fillRect(0, 0, W, 760);
      x.fillStyle = '#9db2ff'; x.font = `700 34px ${F}`; x.fillText('레이스 해부 · ' + DIST[st.m], 80, 120);
      x.fillStyle = '#fff'; x.font = `400 108px ${B}`; x.fillText(TYPE[r.type][0], 76, 250);
      x.font = `700 60px ${F}`; x.fillText(fmt.time(r.total / 60), 80, 350); x.fillStyle = '#b9c6e6'; x.font = `600 36px ${F}`; x.fillText(`평균 ${fmt.pace(r.avg)}/km · 후반 ${r.h2 >= r.h1 ? '+' : '−'}${fmt.time(Math.abs(r.h2 - r.h1) / 60)}`, 80, 410);
      const ps = r.segs.map(s => s.pace), lo = Math.min(...ps) - 8, hi = Math.max(...ps) + 8, X = k => 80 + 920 * k / D, Y = p => 520 + 440 * (p - lo) / (hi - lo); x.textAlign = 'center';
      r.segs.forEach(s => { x.fillStyle = r.wall && s.from >= r.wall.km - 0.01 ? '#ff8654' : '#5f86ff'; x.fillRect(X(s.from) + 4, Y(s.pace), X(s.to) - X(s.from) - 8, 1000 - Y(s.pace)); if (X(s.to) - X(s.from) > 70) { x.fillStyle = '#fff'; x.font = `700 30px ${F}`; x.fillText(fmt.pace(s.pace), (X(s.from) + X(s.to)) / 2, Y(s.pace) - 14); } x.fillStyle = '#8fa0c4'; x.font = `600 26px ${F}`; if (s.to - s.from > D * 0.06 && Math.abs(s.to - D) > 0.01) x.fillText(String(Math.round(s.to)), X(s.to), 1044); });
      x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = `700 42px ${F}`; x.fillText(r.wall ? `${km(r.wall.km)}km에서 페이스가 꺾였습니다` : '끝까지 페이스를 지켰습니다', 80, 1150); x.fillStyle = '#9db2ff'; x.font = `700 36px ${F}`; x.fillText('내 레이스도 해부하기 · runjisu.com', 80, 1250);
      return c;
    }
    root.addEventListener('input', e => {
      if (e.target.name === 'au-m') { st = { m: +e.target.value, v: st.ex ? {} : st.v }; store.set('autopsy', st); return form(); }
      if (e.target.id === 'au-paste') { const c = Coach.parseSplits(e.target.value, st.m), n = Object.keys(c).length; $('#au-got').textContent = n ? `${n}곳을 읽었습니다. 맞는지 확인하세요.` : '아직 읽은 기록이 없습니다. "5km 23:11"처럼 거리와 시간이 함께 있어야 합니다.'; if (n) { st = { m: st.m, v: {} }; Object.keys(c).forEach(k => { st.v[k] = fmt.time(c[k] / 60); }); $$('[data-k]', root).forEach(i => { i.value = st.v[i.dataset.k] || ''; }); store.set('autopsy', st); out(); if (res) track('autopsy', { via: 'paste', type: res.type }); } return; }
      if (e.target.dataset.k) { if (st.ex) st = { m: st.m, v: Object.assign({}, st.v) }; st.v[e.target.dataset.k] = e.target.value; store.set('autopsy', st); out(); }
    });
    root.addEventListener('submit', e => e.preventDefault());
    root.addEventListener('click', e => {
      if (e.target.id === 'au-clear') { st = { m: st.m, v: {} }; form(); $('#au-paste').focus(); }
      else if (e.target.id === 'au-band' && res) RJ.saveBand(e.target, '다음 레이스', res.total / 60, st.m, 'even', 'autopsy');
      else if (e.target.id === 'au-img' && res) RJ.saveCanvas(e.target, card(), 'runjisu-race.png', '레이스 해부');
      else if (e.target.id === 'au-coach' && res && !st.ex) { const s = Math.round(res.total); store.set('home', Object.assign({}, loadHome(), { dist: String(st.m), km: '', h: String(Math.floor(s / 3600)), m: pad(Math.floor(s % 3600 / 60)), s: pad(s % 60), example: false })); }
    });
    form();
  })();

  function refresh() { const h = $('#coach-home'); if (h) todayCard(h, true); renderApp(); }
  RJ.refreshers.home2 = refresh; window.addEventListener('hashchange', refresh);
  refresh();
})();
