/* 계산 코어: 화면과 분리된 순수 함수 모음.
   웹, 설치형 웹앱(PWA), 스토어 앱(Capacitor)에서 이 파일을 그대로 다시 쓴다. */
const Core = (() => {
  /* ── 런지수: Daniels & Gilbert (1979) 산소 소비량 식. v: 분속(m/min), t: 지속 시간(분) ── */
  const A = -4.60, B = 0.182258, C = 0.000104;
  const vo2AtSpeed = v => A + B * v + C * v * v;
  const sustainFrac = t => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
  const speedAtVo2 = x => (-B + Math.sqrt(B * B - 4 * C * (A - x))) / (2 * C);

  /** 레이스 기록 → 런지수 */
  const runIndex = (meters, minutes) => vo2AtSpeed(meters / minutes) / sustainFrac(minutes);

  /** 런지수 → 해당 거리 예상 기록(분). 이분법 */
  function raceMinutes(index, meters) {
    let lo = meters / 1000 * 1.5, hi = meters / 1000 * 20;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (runIndex(meters, mid) > index) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  const secPerKm = v => 60000 / v;            // 분속 → km당 초
  const kmh = sec => 3600 / sec;              // km당 초 → 시속

  /** 런지수 → 훈련 페이스(km당 초) */
  function paces(index) {
    const eSlow = secPerKm(speedAtVo2(index * 0.62));
    const eFast = secPerKm(speedAtVo2(index * 0.70));
    const m = raceMinutes(index, 42195) * 60 / 42.195;
    const t = secPerKm(speedAtVo2(index * 0.88));
    const i = secPerKm(speedAtVo2(index * 0.975));
    const r = i - 15;                          // 400m당 6초 빠르게 = km당 15초
    return { eSlow, eFast, m, t, i, r };
  }

  const RACES = [
    { id: '5k', label: '5K', m: 5000 },
    { id: '10k', label: '10K', m: 10000 },
    { id: 'half', label: 'Half', m: 21097.5 },
    { id: 'full', label: 'Full', m: 42195 },
  ];
  const predictions = index => RACES.map(r => ({ ...r, minutes: raceMinutes(index, r.m) }));

  /* ── 대회 계획: 목표 기록을 구간표로 ── */
  /** mode 'even' 고르게, 'neg' 전반을 1.5% 느리게 가고 후반에 그만큼 당긴다 */
  function splits(meters, goalMin, mode) {
    const seg = meters <= 10000 ? 1000 : 5000;
    const avg = goalMin * 60 / (meters / 1000);
    const d = mode === 'neg' ? 0.015 : 0;
    const half = meters / 2;
    const rows = [];
    let pos = 0, t = 0;
    while (pos < meters - 0.5) {
      const end = Math.min(pos + seg, meters);
      const a = Math.max(0, Math.min(end, half) - pos), b = (end - pos) - a;
      const dt = (a * avg * (1 + d) + b * avg * (1 - d)) / 1000;
      t += dt;
      rows.push({ from: pos, to: end, sec: dt, pace: dt / ((end - pos) / 1000), cum: t });
      pos = end;
    }
    return { avg, first: avg * (1 + d), second: avg * (1 - d), rows };
  }

  /** 목표 기록에 필요한 런지수와 지금 런지수의 차이. level 0 가능, 1 도전, 2 무리 */
  function goalCheck(index, meters, goalMin) {
    const need = runIndex(meters, goalMin), gap = need - index;
    return { need, gap, level: gap <= 0.3 ? 0 : gap <= 1.5 ? 1 : 2 };
  }

  /* ── 주간 훈련표 ── */
  const RUN_DAYS = { 3: [1, 3, 6], 4: [1, 3, 5, 6], 5: [1, 2, 4, 5, 6], 6: [0, 1, 2, 4, 5, 6] };  // 0 월 … 6 일
  const LONG_SHARE = { 3: 0.40, 4: 0.33, 5: 0.30, 6: 0.27 };
  const GOAL_KINDS = { base: [], '10k': ['I', 'T'], half: ['T', 'I'], full: ['T', 'M'] };
  const half5 = x => Math.round(x * 2) / 2;
  const tenth = x => Math.round(x * 10) / 10;

  function buildSession(kind, W, z) {
    const wu = W < 30 ? 1.5 : 2, cd = wu;
    if (kind === 'T') {                       // 1km 반복, 사이 1분. 합계는 주간 거리의 10% 이내
      const n = Math.max(2, Math.min(10, Math.floor(W * 0.10)));
      return { kind, reps: n, repM: 1000, restSec: 60, work: n, wu, cd, km: half5(wu + n + cd) };
    }
    if (kind === 'I') {                       // 한 번에 약 4분, 합계는 주간 거리의 8%와 10km 가운데 작은 쪽 이내
      const budget = Math.min(W * 0.08, 10);
      const repM = Math.max(600, Math.min(1200, Math.round(240 / z.i * 5) * 200));
      const n = Math.max(2, Math.floor(budget * 1000 / repM));
      const repSec = z.i * repM / 1000;
      const jog = (n - 1) * repSec / z.eSlow;  // 달린 시간만큼 천천히 조깅
      const work = n * repM / 1000;
      return { kind, reps: n, repM, restSec: repSec, work, wu, cd, km: half5(wu + work + jog + cd) };
    }
    const m = Math.max(3, Math.min(16, half5(W * 0.15)));   // M: 주간 거리의 15% 안팎
    return { kind: 'M', work: m, wu, cd, km: half5(wu + m + cd) };
  }

  /** 한 주 훈련표. W 주간 거리(km), days 달리는 날 수(3~6), goal base|10k|half|full.
      하루 평균이 3km에 못 미치면 달리는 날을 줄이고, 가벼운 날이 장거리보다 길어지면 늘린다(adjustedFrom에 원래 값). */
  function weekPlan(index, W, daysAsked, goal) {
    if (!(index > 0) || !(W >= 10 && W <= 160) || !RUN_DAYS[daysAsked] || !GOAL_KINDS[goal]) return null;
    const z = paces(index), eMid = (z.eSlow + z.eFast) / 2;
    const cap150 = Math.floor(150 * 60 / eMid * 2) / 2;      // E 페이스로 150분 안에 가는 거리(0.5km 단위 내림)

    function build(days) {
      let longKm = half5(W * LONG_SHARE[days]), longCapped = false;
      if (longKm > cap150) { longKm = cap150; longCapped = true; }
      let q = 0;
      if (goal !== 'base' && W >= 20) q = (days >= 5 && W >= 40) ? 2 : 1;
      let sessions, easyDays, rest;
      for (;;) {
        sessions = GOAL_KINDS[goal].slice(0, q).map(k => buildSession(k, W, z));
        easyDays = days - 1 - q;
        rest = W - longKm - sessions.reduce((s, x) => s + x.km, 0);
        if (q === 0 || rest / easyDays >= 3) break;
        q--;                                   // 가벼운 날이 3km도 안 남으면 강도 훈련을 줄인다
      }
      const each = Math.floor(rest / easyDays * 2) / 2;
      const easyKm = Array.from({ length: easyDays }, (_, k) => k < easyDays - 1 ? each : tenth(rest - each * (easyDays - 1)));
      return { days, longKm, longCapped, q, sessions, easyKm, maxEasy: Math.max.apply(null, easyKm) };
    }

    let days = Math.max(3, Math.min(daysAsked, Math.floor(W / 3)));
    let b = build(days);
    while (b.maxEasy > b.longKm && days < 6) { days++; b = build(days); }

    const order = RUN_DAYS[days], out = [];
    let e = 0;
    for (let d = 0; d < 7; d++) {
      if (!order.includes(d)) { out.push({ dow: d, role: 'rest', km: 0 }); continue; }
      if (d === 6) out.push({ dow: d, role: 'L', km: b.longKm });
      else if (d === 1 && b.sessions[0]) out.push({ dow: d, role: b.sessions[0].kind, km: b.sessions[0].km, session: b.sessions[0] });
      else if (d === 4 && b.sessions[1]) out.push({ dow: d, role: b.sessions[1].kind, km: b.sessions[1].km, session: b.sessions[1] });
      else out.push({ dow: d, role: 'E', km: b.easyKm[e++] });
    }
    if (goal === 'base') { const firstE = out.find(x => x.role === 'E'); if (firstE) firstE.strides = true; }
    const hard = b.sessions.reduce((s, x) => s + x.work, 0);
    const total = tenth(out.reduce((s, x) => s + x.km, 0));
    return {
      days: out, runDays: days, adjustedFrom: days !== daysAsked ? daysAsked : null,
      overload: b.maxEasy > b.longKm,          // 6일로도 하루가 150분을 넘는 주간 거리
      longKm: b.longKm, longCapped: b.longCapped, longShare: b.longKm / W, longMin: b.longKm * eMid / 60,
      quality: b.q, hardKm: hard, easyShare: (total - hard) / total, total, paces: z,
    };
  }

  /* ── 달리기 기록 ── */
  const dayNum = s => { const p = String(s).split('-').map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); };
  const weekIdx = n => Math.floor((n + 3) / 7);            // 월요일 시작
  const dayLabel = n => { const d = new Date(n * 86400000); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };

  /** 최근 nWeeks 주의 주간 거리와 최근 30일 최장 거리 */
  function logStats(runs, today, nWeeks) {
    const t = dayNum(today), w = weekIdx(t), n = nWeeks || 8;
    const weeks = [];
    for (let k = n - 1; k >= 0; k--) weeks.push({ w: w - k, start: (w - k) * 7 - 3, km: 0, count: 0 });
    let longest30 = 0, total30 = 0;
    (runs || []).forEach(r => {
      const dn = dayNum(r.d), wk = weeks.find(x => x.w === weekIdx(dn));
      if (wk) { wk.km += r.km; wk.count++; }
      if (dn <= t && dn > t - 30) { total30 += r.km; if (r.km > longest30) longest30 = r.km; }
    });
    weeks.forEach(x => { x.km = tenth(x.km); x.label = dayLabel(x.start); });
    const thisWeek = weeks[n - 1].km, lastWeek = n > 1 ? weeks[n - 2].km : 0;
    return { weeks, thisWeek, lastWeek, change: lastWeek > 0 ? (thisWeek - lastWeek) / lastWeek * 100 : null, longest30, total30: tenth(total30), cap: longest30 * 1.1 };
  }

  /* ── 체력 나이: FRIEND 등록 연구(Kaminsky 2015) 트레드밀 VO2max 백분위, ml/kg/min ── */
  const FRIEND = {
    pct: [5, 10, 25, 50, 75, 90, 95],
    M: { 20: [29.0, 32.1, 40.1, 48.0, 55.2, 61.8, 66.3], 30: [27.2, 30.2, 35.9, 42.4, 49.2, 56.5, 59.8], 40: [24.2, 26.8, 31.9, 37.8, 45.0, 52.1, 55.6], 50: [20.9, 22.8, 27.1, 32.6, 39.7, 45.6, 50.7], 60: [17.4, 19.8, 23.7, 28.2, 34.5, 40.3, 43.0], 70: [16.3, 17.1, 20.4, 24.4, 30.4, 36.6, 39.7] },
    F: { 20: [21.7, 23.9, 30.5, 37.6, 44.7, 51.3, 56.0], 30: [19.0, 20.9, 25.3, 30.2, 36.1, 41.4, 45.8], 40: [17.0, 18.8, 22.1, 26.7, 32.4, 38.4, 41.7], 50: [16.0, 17.3, 19.9, 23.4, 27.6, 32.0, 35.9], 60: [13.4, 14.6, 17.2, 20.0, 23.8, 27.0, 29.4], 70: [13.1, 13.6, 15.6, 18.3, 20.8, 23.1, 24.1] },
  };
  const peerRow = (sex, age) => (FRIEND[sex] && age >= 20 && age < 80) ? { decade: Math.floor(age / 10) * 10, pct: FRIEND.pct, v: FRIEND[sex][Math.floor(age / 10) * 10] } : null;

  /** 같은 연령대 안에서의 백분위(아래에서부터). 20~79세만 */
  function peerPercentile(index, sex, age) {
    const pr = peerRow(sex, age);
    if (!pr) return null;
    const row = pr.v, p = pr.pct, decade = pr.decade;
    if (index <= row[0]) return { decade, pct: 5, edge: 'low' };
    if (index >= row[row.length - 1]) return { decade, pct: 95, edge: 'high' };
    for (let k = 1; k < row.length; k++) {
      if (index <= row[k]) {
        const f = (index - row[k - 1]) / (row[k] - row[k - 1]);
        return { decade, pct: p[k - 1] + f * (p[k] - p[k - 1]), edge: null };
      }
    }
    return null;
  }

  /** 값이 어느 연령대 중앙값과 같은지(연령대 중간 나이 기준 보간) */
  function fitnessAge(index, sex) {
    if (!FRIEND[sex]) return null;
    const pts = [20, 30, 40, 50, 60, 70].map(d => ({ age: d + 5, v: FRIEND[sex][d][3] }));
    if (index >= pts[0].v) return { age: 25, edge: 'young' };
    if (index <= pts[pts.length - 1].v) return { age: 75, edge: 'old' };
    for (let k = 1; k < pts.length; k++) {
      if (index >= pts[k].v) {
        const f = (pts[k - 1].v - index) / (pts[k - 1].v - pts[k].v);
        return { age: pts[k - 1].age + f * 10, edge: null };
      }
    }
    return null;
  }

  /** 또래 표에서 바로 위 단계(25·50·75·90·95백분위)와 그 값 */
  function nextTier(index, sex, age) {
    const pr = peerRow(sex, age);
    if (!pr) return null;
    for (let k = 2; k < pr.v.length; k++) if (index < pr.v[k]) return { pct: pr.pct[k], value: pr.v[k], gap: pr.v[k] - index };
    return null;
  }

  /** 12분 달리기(Cooper 1968): 달린 거리(m) → VO2max 추정 */
  const cooper = meters => (meters - 504.9) / 44.73;
  /** 1.6km 빨리 걷기(Kline 1987, Rockport): 체중 kg, 나이, 성별, 걸린 시간(분), 직후 심박 */
  const rockport = o => 132.853 - 0.0769 * (o.kg * 2.20462) - 0.3877 * o.age + 6.315 * (o.sex === 'M' ? 1 : 0) - 3.2649 * o.min - 0.1565 * o.hr;

  /* ── 심박: 최대심박 추정(Tanaka 2001)과 다니엘스 강도별 최대심박 비율 ── */
  const estMaxHr = age => 208 - 0.7 * age;
  const HR_ZONES = [
    { z: 'E', lo: 0.65, hi: 0.79 },
    { z: 'M', lo: 0.80, hi: 0.89 },
    { z: 'T', lo: 0.88, hi: 0.92 },
    { z: 'I', lo: 0.98, hi: 1.00 },
  ];
  const hrZones = max => HR_ZONES.map(o => ({ z: o.z, lo: Math.round(max * o.lo), hi: Math.round(max * o.hi) }));

  /* ── 한 번에 뛰는 거리 급증 분류(Frandsen 2025, BJSM) ── */
  function spike(longest, planned) {
    if (!(longest > 0) || !(planned > 0)) return null;
    const pct = (planned - longest) / longest * 100;
    let level, hrr;
    if (pct <= 10) { level = 0; hrr = 1; }
    else if (pct <= 30) { level = 1; hrr = 1.64; }
    else if (pct <= 100) { level = 2; hrr = 1.52; }
    else { level = 3; hrr = 2.28; }
    return { pct, level, hrr, cap: longest * 1.1 };
  }

  /* ── 신발 ── */
  const SHOE_TYPES = {
    daily: { label: 'Daily cushioned · stability', lo: 500, hi: 800 },
    light: { label: 'Lightweight and racing shoes', lo: 400, hi: 600 },
    trail: { label: 'Trail', lo: 500, hi: 800 },
  };
  /** 신발 누적 거리 상태. 0 여유, 1 점검 시작, 2 교체 구간, 3 교체 권장 */
  function shoeStatus(type, km) {
    const t = SHOE_TYPES[type] || SHOE_TYPES.daily;
    const level = km > t.hi ? 3 : km >= t.lo ? 2 : km >= t.lo * 0.8 ? 1 : 0;
    return { level, lo: t.lo, hi: t.hi, toLo: Math.max(0, t.lo - km), toHi: Math.max(0, t.hi - km) };
  }

  /* ── 표시 형식 ── */
  /** 러너들이 흔히 목표로 삼는 기록 기준선(분). 통계가 아니라 관용적으로 쓰는 관문이다 */
  const GATES = {
    '5k': [40, 35, 30, 25, 22, 20, 18, 16],
    '10k': [80, 70, 60, 55, 50, 45, 40, 37, 35, 33],
    half: [180, 150, 135, 120, 110, 100, 90, 80, 75],
    full: [360, 330, 300, 270, 240, 225, 210, 200, 190, 180, 170, 160, 150],
  };
  const gateLabel = (id, m) => (id === '5k' || id === '10k') ? 'Sub-{t}'.replace('{t}', m)
    : (m % 60 ? 'Sub {t}' : 'Sub-{t}').replace('{t}', m % 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : Math.floor(m / 60));
  /** 기록이 지난 관문과 다음 관문. 서브4는 4:00:00 "미만"이므로 다음 관문까지는 1초를 더 줄여야 한다 */
  function gate(id, minutes) {
    const list = GATES[id], sec = Math.round(minutes * 60);
    const i = list.findIndex(m => sec >= m * 60);
    const passed = i === -1 ? list[list.length - 1] : i > 0 ? list[i - 1] : null;
    const next = i === -1 ? null : list[i];
    return {
      passed, next,
      passedLabel: passed ? gateLabel(id, passed) : '', nextLabel: next ? gateLabel(id, next) : '',
      gapSec: next ? sec - next * 60 + 1 : 0,
      progress: !next ? 1 : passed ? (passed * 60 - sec) / ((passed - next) * 60) : 0,
    };
  }

  /* ── 날씨와 대기질 ── */
  const PM_LIMITS = { pm10: [30, 80, 150], pm25: [15, 35, 75] };   // 환경부 예보 등급 경계(㎍/㎥)
  const PM_LABELS = ['Good', 'Moderate', 'Bad', 'Very bad'];
  function pmGrade(kind, v) {
    if (v == null || !Number.isFinite(v) || v < 0) return null;
    const x = Math.round(v), lim = PM_LIMITS[kind];
    const level = x <= lim[0] ? 0 : x <= lim[1] ? 1 : x <= lim[2] ? 2 : 3;
    return { level, label: PM_LABELS[level], value: x };
  }
  /** 시간별 값을 날짜별 평균으로. times 는 'YYYY-MM-DDTHH:MM', 빈 값은 뺀다 */
  function dailyMeans(times, values) {
    const days = [], by = {};
    (times || []).forEach((t, i) => {
      const v = values[i];
      if (v == null || !Number.isFinite(v)) return;
      const d = String(t).slice(0, 10);
      if (!by[d]) { by[d] = { date: d, sum: 0, n: 0 }; days.push(by[d]); }
      by[d].sum += v; by[d].n++;
    });
    return days.map(d => ({ date: d.date, mean: d.sum / d.n, n: d.n }));
  }
  /** WMO 날씨 코드 → 하늘 상태 */
  function skyText(c) {
    if (c === 0) return 'Clear';
    if (c === 1) return 'Mostly clear';
    if (c === 2) return 'Partly cloudy';
    if (c === 3) return 'Cloudy';
    if (c === 45 || c === 48) return 'Fog';
    if (c >= 51 && c <= 57) return 'Drizzle';
    if (c >= 61 && c <= 67) return 'Rain';
    if (c >= 71 && c <= 77) return 'Snow';
    if (c >= 80 && c <= 82) return 'Showers';
    if (c === 85 || c === 86) return 'Snow';
    if (c >= 95 && c <= 99) return 'Thunderstorm';
    return '';
  }
  /* ── 러닝 크루: 한 줄에 한 사람 "이름 거리 기록" ── */
  const CREW_DIST = [[/^(5k|5km|5키로|5킬로|5キロ)$/i, 5000], [/^(10k|10km|10키로|10킬로|10キロ)$/i, 10000],
    [/^(하프|half|hm|ハーフ|21k|21km|21\.1k|21\.1km)$/i, 21097.5], [/^(풀|풀코스|full|fm|marathon|마라톤|フル|マラソン|42k|42km|42\.195k|42\.195km)$/i, 42195]];
  function crewTime(tok, meters) {
    let m = tok.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (m) {
      const a = +m[1], b = +m[2], c = m[3] === undefined ? null : +m[3];
      if (b > 59 || (c !== null && c > 59)) return NaN;
      if (c !== null) return a * 60 + b + c / 60;
      return meters >= 21000 && a < 10 ? a * 60 + b : a + b / 60;     // 하프·풀의 1:58 은 시:분
    }
    m = tok.match(/^(?:(\d+)(?:시간|時間|h))?(?:(\d+)(?:분|分|m))?(?:(\d+)(?:초|秒|s))?$/i);
    if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 60 + (+m[2] || 0) + (+m[3] || 0) / 60;
    return NaN;
  }
  /** 명단 글 → { members:[{name, meters, minutes, idx}], errors:[{line, text}] } */
  function parseCrew(text, defMeters) {
    const members = [], errors = [];
    String(text || '').split(/\r?\n/).forEach((raw, n) => {
      const line = raw.replace(/(\d+(?:\.\d+)?)\s+(km|k|키로|킬로|キロ)(?![a-z가-힣])/gi, '$1$2').replace(/(\d)\s+(시간|분|초|時間|分|秒)/g, '$1$2').replace(/(시간|분|時間|分)\s+(\d)/g, '$1$2').trim();
      if (!line) return;
      const toks = line.split(/[\s,\t·|]+/).filter(Boolean);
      let meters = 0, time = '', name = [];
      toks.forEach(t => {
        const d = CREW_DIST.find(x => x[0].test(t));
        if (d && !meters) meters = d[1];
        else if (!time && /\d/.test(t) && /^(\d{1,2}:\d{2}(:\d{2})?|(\d+(시간|時間|h))?(\d+(분|分|m))?(\d+(초|秒|s))?)$/i.test(t)) time = t;
        else name.push(t);
      });
      meters = meters || defMeters;
      const minutes = time ? crewTime(time, meters) : NaN;
      const idx = minutes > 0 ? runIndex(meters, minutes) : NaN;
      if (!(idx >= 15 && idx <= 90)) { errors.push({ line: n + 1, text: raw.trim() }); return; }
      members.push({ name: name.join(' ') || ('Member ' + (members.length + 1)), meters, minutes, idx: Math.round(idx * 10) / 10 });
    });
    return { members, errors };
  }
  /** 실력순으로 이어 붙인 그룹. k=0 이면 런지수 4점 넘게 벌어질 때 새 그룹, k≥2 면 그룹 안 차이가 가장 작게 k개로 */
  function crewGroups(members, k) {
    const a = members.slice().sort((x, y) => y.idx - x.idx), n = a.length;
    if (!n) return [];
    const cuts = [];
    if (!k) {
      let start = 0;
      for (let i = 1; i < n; i++) if (a[start].idx - a[i].idx > 4) { cuts.push(i); start = i; }
    } else {
      k = Math.min(k, n);
      const cost = (i, j) => { const r = a[i].idx - a[j].idx; return r * r; };     // i..j 한 그룹
      const dp = [], from = [];
      for (let g = 0; g <= k; g++) { dp.push(new Array(n + 1).fill(Infinity)); from.push(new Array(n + 1).fill(0)); }
      dp[0][0] = 0;
      for (let g = 1; g <= k; g++) for (let j = g; j <= n; j++) for (let i = g - 1; i < j; i++) {
        const v = dp[g - 1][i] + cost(i, j - 1);
        if (v < dp[g][j] - 1e-9) { dp[g][j] = v; from[g][j] = i; }
      }
      for (let g = k, j = n; g > 1; g--) { j = from[g][j]; cuts.unshift(j); }
    }
    const bounds = [0].concat(cuts, [n]), out = [];
    for (let g = 0; g < bounds.length - 1; g++) {
      const m = a.slice(bounds[g], bounds[g + 1]), slow = m[m.length - 1], p = paces(slow.idx);
      out.push({ members: m, top: m[0].idx, low: slow.idx, spread: Math.round((m[0].idx - slow.idx) * 10) / 10, easy: [p.eFast, p.eSlow] });
    }
    return out;
  }

  /** 해 뜨고 지는 시각(현지 'HH:MM'). NOAA 근사식, 오차 1~2분 */
  function sunTimes(ymd, lat, lon, tzHours) {
    const [y, m, d] = ymd.split('-').map(Number);
    const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1;
    const g = 2 * Math.PI / ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365) * (n - 1 + 0.5), rad = Math.PI / 180;
    const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const c = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec);
    if (c < -1 || c > 1) return null;                       // 백야·극야
    const ha = Math.acos(c) / rad;
    const at = mins => { const t = ((Math.round(mins + tzHours * 60) % 1440) + 1440) % 1440; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
    return { rise: at(720 - 4 * (lon + ha) - eq), set: at(720 - 4 * (lon - ha) - eq) };
  }
  /** 체감 온도: 호주 기상청 식(햇볕 제외). Open-Meteo와 같은 식. 바람은 m/s */
  function feelsLike(t, rh, ws) {
    if (!Number.isFinite(t)) return NaN;
    if (!Number.isFinite(rh) || !Number.isFinite(ws)) return t;
    return Math.round((t + 0.33 * (rh / 100 * 6.105 * Math.exp(17.27 * t / (237.7 + t))) - 0.70 * ws - 4.00) * 10) / 10;
  }
  /** 이슬점(°C). Magnus 식 */
  function dewPoint(t, rh) {
    if (!Number.isFinite(t) || !Number.isFinite(rh) || rh <= 0) return NaN;
    const g = 17.27 * t / (237.7 + t) + Math.log(Math.min(rh, 100) / 100);
    return Math.round(237.7 * g / (17.27 - g) * 10) / 10;
  }
  /** MET Norway 날씨 기호 → WMO 날씨 코드 */
  function symCode(sym) {
    sym = String(sym || '');
    return /thunder/.test(sym) ? 95 : /sleet/.test(sym) ? 66 : /snowshowers/.test(sym) ? 85 : /snow/.test(sym) ? (/heavy/.test(sym) ? 75 : /light/.test(sym) ? 71 : 73)
      : /rainshowers/.test(sym) ? 80 : /rain/.test(sym) ? (/heavy/.test(sym) ? 65 : /light/.test(sym) ? 61 : 63) : /fog/.test(sym) ? 45
      : /partlycloudy/.test(sym) ? 2 : /cloudy/.test(sym) ? 3 : /fair/.test(sym) ? 1 : /clearsky/.test(sym) ? 0 : NaN;
  }
  /** 노르웨이 기상청(MET Norway) 예보를 Open-Meteo 응답 모양으로 바꾼다. 기온 예비 자료 */
  function metNow(j, lat, lon, ymd) {
    const ts = j && j.properties && j.properties.timeseries, x = ts && ts[0] && ts[0].data;
    const det = x && x.instant && x.instant.details;
    if (!det || !Number.isFinite(det.air_temperature)) return null;
    const t = det.air_temperature, rh = det.relative_humidity, ws = det.wind_speed;
    const feels = feelsLike(t, rh, ws);
    const code = symCode(((x.next_1_hours || x.next_6_hours || {}).summary || {}).symbol_code);
    const sun = sunTimes(ymd, lat, lon, 9);
    return { current: { temperature_2m: t, apparent_temperature: Math.round(feels * 10) / 10, relative_humidity_2m: rh, wind_speed_10m: ws, weather_code: code },
      current_units: { wind_speed_10m: 'm/s' }, daily: sun ? { sunrise: [ymd + 'T' + sun.rise], sunset: [ymd + 'T' + sun.set] } : null };
  }
  /** 한국 시각(UTC+9)으로 'YYYY-MM-DD'와 시(0~23) */
  function kst(ms) { const s = new Date(ms + 9 * 3600000).toISOString(); return { date: s.slice(0, 10), hour: +s.slice(11, 13) }; }
  /** MET Norway 예보 → 시간 목록. 앞 이틀 남짓은 1시간, 그 뒤는 6시간 간격이고 비는 시간당 mm로 고른다 */
  function metHours(j) {
    const ts = j && j.properties && j.properties.timeseries;
    if (!Array.isArray(ts)) return [];
    return ts.map(x => {
      const d = x && x.data, det = d && d.instant && d.instant.details, at = Date.parse(x && x.time);
      if (!det || !Number.isFinite(det.air_temperature) || !Number.isFinite(at)) return null;
      const n1 = d.next_1_hours, n6 = d.next_6_hours, nx = n1 || n6 || d.next_12_hours || {};
      const pr = n1 && n1.details ? n1.details.precipitation_amount : n6 && n6.details && Number.isFinite(n6.details.precipitation_amount) ? n6.details.precipitation_amount / 6 : NaN;
      const t = det.air_temperature, rh = det.relative_humidity, ws = det.wind_speed;
      return { at, t, rh, wind: ws, rain: Number.isFinite(pr) ? pr : NaN, code: symCode(nx.summary && nx.summary.symbol_code), feels: feelsLike(t, rh, ws), dp: dewPoint(t, rh), step: n1 ? 1 : 6 };
    }).filter(Boolean);
  }
  /** Open-Meteo 시간 예보(timezone=Asia/Seoul, wind_speed_unit=ms) → 같은 모양 */
  function omHours(j) {
    const h = j && j.hourly;
    if (!h || !Array.isArray(h.time)) return [];
    return h.time.map((tm, i) => {
      const t = (h.temperature_2m || [])[i], rh = (h.relative_humidity_2m || [])[i], ws = (h.wind_speed_10m || [])[i];
      if (!Number.isFinite(t)) return null;
      const ap = (h.apparent_temperature || [])[i];
      return { at: Date.parse(tm + ':00+09:00'), t, rh, wind: ws, rain: (h.precipitation || [])[i], code: (h.weather_code || [])[i], feels: Number.isFinite(ap) ? ap : feelsLike(t, rh, ws), dp: dewPoint(t, rh), step: 1 };
    }).filter(Boolean);
  }

  /* ── 러닝 날씨 점수: 100점에서 체감 온도·습기·바람·비·미세먼지·어둠만큼 뺀다 ── */
  const SCORE_LABELS = ['미루기', '주의', 'Moderate', 'Good', '최고'];
  const isSnow = c => (c >= 71 && c <= 77) || c === 85 || c === 86;
  const isWet = c => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || isSnow(c);
  const isStorm = c => c >= 95 && c <= 99;
  /** w: { t, feels, dp, wind, rain(mm/h), code, pm(0~3 또는 -1), night } → { score, level(0~4), label, why[] } */
  function runScore(w) {
    let s = 100;
    const why = [], f = Number.isFinite(w.feels) ? w.feels : w.t;
    if (Number.isFinite(f)) {
      if (f < 7) { const p = (7 - f) * 2.5 + Math.max(0, -10 - f) * 2; s -= p; if (p >= 12) why.push(f <= -10 ? '매우 추움' : '추움'); }
      else if (f > 15) { const p = (f - 15) * 2.5 + Math.max(0, f - 25) * 3; s -= p; if (p >= 12) why.push(f >= 31 ? '무더위' : '더움'); }
    }
    if (Number.isFinite(w.dp) && w.dp > 16 && w.t > 18) { const p = (w.dp - 16) * 3; s -= p; if (p >= 6) why.push('후텁지근함'); }
    if (w.wind > 5) { const p = (w.wind - 5) * 4; s -= p; if (p >= 6) why.push('강한 바람'); }
    const rain = Number.isFinite(w.rain) ? w.rain : 0, snow = isSnow(w.code);
    if (rain >= 0.1 || isWet(w.code)) { s -= Math.min(45, 15 + 10 * rain) + (snow ? 10 : 0); why.push(snow ? 'Snow' : 'Rain'); }
    if (isStorm(w.code)) { s = Math.min(s, 10); why.push('천둥·번개'); }
    if (w.pm === 1) s -= 5;
    else if (w.pm === 2) { s -= 30; why.push('미세먼지 나쁨'); }
    else if (w.pm === 3) { s = Math.min(s, 10); why.push('미세먼지 매우 나쁨'); }
    if (w.night) s -= 8;
    s = Math.max(0, Math.min(100, Math.round(s)));
    const level = s >= 85 ? 4 : s >= 70 ? 3 : s >= 50 ? 2 : s >= 30 ? 1 : 0;
    return { score: s, level, label: SCORE_LABELS[level], why };
  }
  /** 해가 떠 있는 시간인가. rise·set 은 'HH:MM' */
  function isDark(hour, rise, set) {
    const m = x => +x.slice(0, 2) + +x.slice(3) / 60;
    if (!rise || !set) return hour < 7 || hour >= 18;
    return hour + 0.5 < m(rise) || hour + 0.5 > m(set);
  }
  /** 체감 온도로 고르는 옷차림. 달리기 시작하면 몸이 데워지므로 서 있을 때보다 한 단계 가볍게 */
  function outfit(f, o) {
    o = o || {};
    if (!Number.isFinite(f)) return null;
    let top, bottom, extra;
    if (f >= 22) { top = '민소매나 반팔'; bottom = '반바지'; extra = ['물']; if (!o.night) extra.unshift('챙 있는 모자', '선크림'); }
    else if (f >= 15) { top = '반팔'; bottom = '반바지'; extra = []; }
    else if (f >= 9) { top = '반팔이나 얇은 긴팔'; bottom = '반바지'; extra = []; }
    else if (f >= 3) { top = '긴팔 기능성 티'; bottom = '반바지나 얇은 긴 타이츠'; extra = ['얇은 장갑']; }
    else if (f >= -2) { top = '긴팔 기능성 티 + 얇은 바람막이'; bottom = '긴 타이츠'; extra = ['장갑', '귀를 덮는 머리띠']; }
    else if (f >= -8) { top = '기모 긴팔 + 바람막이'; bottom = '기모 타이츠'; extra = ['장갑', '비니', '넥워머']; }
    else { top = '세 겹: 땀 빼는 속옷, 보온층, 바람막이'; bottom = '기모 타이츠'; extra = ['두꺼운 장갑', '비니', '넥워머']; }
    if (o.wet && f < 15 && !/바람막이/.test(top)) extra.push('얇은 방수 재킷');
    if (o.wet) extra.push('챙 있는 모자');
    if (o.wind > 5 && f < 15 && !/바람막이/.test(top) && !o.wet) extra.push('바람막이');
    if (o.night) extra.push('밝은 옷이나 반사띠, 라이트');
    return { top, bottom, extra: extra.filter((x, i) => extra.indexOf(x) === i) };
  }
  /** 더위 페이스 보정: 기온과 이슬점을 화씨로 더한 값으로 늦출 비율(%)을 고르는 경험 규칙 */
  const HEAT_STEPS = [[100, 0, 0], [110, 0, 0.5], [120, 0.5, 1], [130, 1, 2], [140, 2, 3], [150, 3, 4.5], [160, 4.5, 6], [170, 6, 8], [180, 8, 10]];
  function heatAdjust(t, dp) {
    if (!Number.isFinite(t) || !Number.isFinite(dp)) return null;
    const sum = Math.round(t * 1.8 + 32 + dp * 1.8 + 32);
    if (sum > 180) return { sum, lo: 10, hi: 10, stop: true };
    const st = HEAT_STEPS.find(x => sum <= x[0]);
    return { sum, lo: st[1], hi: st[2], stop: false };
  }
  /** 시간 목록 → 날짜별 요약: 낮(6~21시) 가운데 가장 좋은 시각과 점수, 최저·최고 기온, 비 */
  function dayScores(hours, pmByDate, sunByDate) {
    const by = {}, out = [];
    hours.forEach(h => {
      const k = kst(h.at);
      if (!by[k.date]) { by[k.date] = { date: k.date, tmin: Infinity, tmax: -Infinity, rain: 0, best: null, n: 0 }; out.push(by[k.date]); }
      const d = by[k.date];
      d.tmin = Math.min(d.tmin, h.t); d.tmax = Math.max(d.tmax, h.t);
      if (Number.isFinite(h.rain)) d.rain += h.rain * (h.step || 1);
      if (k.hour < 6 || k.hour > 21) return;
      const sun = sunByDate && sunByDate(k.date), pm = pmByDate ? pmByDate(k.date) : -1;
      const sc = runScore(Object.assign({}, h, { pm, night: isDark(k.hour, sun && sun.rise, sun && sun.set) }));
      d.n++;
      if (!d.best || sc.score > d.best.score) d.best = Object.assign({ hour: k.hour }, sc);
    });
    return out.filter(d => d.best).map(d => Object.assign(d, { rain: Math.round(d.rain * 10) / 10 }));
  }
  /* ── 달리기 기록 모아 보기: 누적 거리 이정표, 몇 주째 이어 달리는지, 올해 요약, 최근 26주 달력 ── */
  const MILESTONES = [42.195, 100, 300, 500, 1000, 2000, 3000, 5000, 10000];
  /** runs: [{d:'YYYY-MM-DD', km}] → 누적·올해·이어 달린 주·이정표·달력 칸 */
  function logSummary(runs, ymd, nWeeks) {
    const t = dayNum(ymd), year = ymd.slice(0, 4), w = weekIdx(t), n = nWeeks || 26;
    let total = 0, yKm = 0, yRuns = 0, longest = null;
    const yDays = {}, byDay = {}, byWeek = {};
    (runs || []).forEach(r => {
      const dn = dayNum(r.d); if (!(dn <= t) || !(r.km > 0)) return;
      total += r.km; byDay[dn] = (byDay[dn] || 0) + r.km; byWeek[weekIdx(dn)] = (byWeek[weekIdx(dn)] || 0) + r.km;
      if (r.d.slice(0, 4) === year) { yKm += r.km; yRuns++; yDays[r.d] = 1; if (!longest || r.km > longest.km) longest = { km: r.km, d: r.d }; }
    });
    let bestWeek = null;
    Object.keys(byWeek).forEach(k => { const st = +k * 7 - 3; if (String(new Date(st * 864e5).toISOString()).slice(0, 4) !== year && String(new Date((st + 6) * 864e5).toISOString()).slice(0, 4) !== year) return;
      if (!bestWeek || byWeek[k] > bestWeek.km) bestWeek = { km: tenth(byWeek[k]), label: dayLabel(st) }; });
    // 이번 주에 아직 안 달렸으면 지난주부터 센다
    let k = byWeek[w] ? w : w - 1, streak = 0;
    while (byWeek[k]) { streak++; k--; }
    const done = MILESTONES.filter(m => total >= m), next = MILESTONES.find(m => total < m) || null;
    const prev = done.length ? done[done.length - 1] : 0;
    const start = (w - n + 1) * 7 - 3, cells = [];
    for (let d = start; d < start + n * 7; d++) cells.push({ dn: d, km: d > t ? null : tenth(byDay[d] || 0) });
    return { total: tenth(total), year: { km: tenth(yKm), runs: yRuns, days: Object.keys(yDays).length, longest, bestWeek },
      streak, thisWeek: !!byWeek[w], done, next, toNext: next ? tenth(next - total) : 0, pct: next ? Math.round((total - prev) / (next - prev) * 100) : 100, cells, start };
  }
  /** 오늘 달리기 한 줄. level 0 무난, 1 조심, 2 미루기. 날씨도 없고 공기도 괜찮으면 null */
  function runTip(w) {
    const lv = k => { const g = pmGrade(k, w[k]); return g ? g.level : -1; };
    const dust = Math.max(lv('pm10'), lv('pm25')), c = w.code, f = w.feels;
    if (c >= 95 && c <= 99) return { level: 2, text: 'Thunder and lightning. Put off outdoor running until it passes.' };
    if (dust === 3) return { level: 2, text: 'Air quality is very bad. Move today\'s run indoors or take a rest day.' };
    if (dust === 2) return { level: 1, text: 'Air quality is bad. Skip hard sessions like intervals; if you run, keep it short and easy.' };
    if (!Number.isFinite(f)) return null;
    if (f >= 31) return { level: 1, text: 'It\'s hot. Slow your pace and carry water. Avoid the middle of the day.' };
    if (f <= -10) return { level: 1, text: 'It\'s very cold. Wear thin layers and cover your hands and ears. Avoid icy paths.' };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { level: 1, text: 'It\'s snowing. Shorten your stride on slippery paths and let go of pace goals.' };
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return { level: 1, text: 'It\'s raining. Wet roads, manhole covers and crosswalk paint are slippery.' };
    if (f >= 25) return { level: 0, text: 'It\'s on the warm side. The same pace may feel harder than usual. Bring water.' };
    if (f <= 0) return { level: 0, text: 'It\'s chilly. Warm up well and take the first 10 minutes slowly.' };
    if (f >= 5 && f <= 15) return { level: 0, text: 'Great running weather. Fast times usually come on cool days like this.' };
    return { level: 0, text: 'Fine weather for running.' };
  }

  const pad = n => String(n).padStart(2, '0');
  function fmtPace(sec) { const s = Math.round(sec); return Math.floor(s / 60) + ':' + pad(s % 60); }
  function fmtTime(minutes) {
    const s = Math.round(minutes * 60), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return h ? h + ':' + pad(m) + ':' + pad(s % 60) : m + ':' + pad(s % 60);
  }

  return {
    runIndex, raceMinutes, paces, predictions, RACES, kmh, GATES, gate, pmGrade, dailyMeans, skyText, runTip, sunTimes, metNow, parseCrew, crewGroups,
    feelsLike, dewPoint, kst, metHours, omHours, runScore, isDark, outfit, heatAdjust, dayScores, SCORE_LABELS,
    splits, goalCheck, weekPlan, buildSession,
    dayNum, weekIdx, dayLabel, logStats,
    FRIEND, peerRow, peerPercentile, fitnessAge, nextTier, cooper, rockport,
    estMaxHr, hrZones, spike, shoeStatus, SHOE_TYPES,
    fmtPace, fmtTime, logSummary, MILESTONES,
  };
})();
if (typeof module !== 'undefined') module.exports = Core;
