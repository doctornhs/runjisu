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
