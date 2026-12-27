/* Autophagy 알람기 계산: 기상·저녁·수면·단식 설정에서 요일별 시간표와 캘린더 파일을 만든다. 화면과 시험이 함께 쓴다. */
const Routine = (() => {
  'use strict';
  const BY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const DEF = { v: 1, wake: '06:30', dinner: '19:00', sleep: 8, when: 'am', days: ['off', 'off', 'run', 'off', 'str', 'off', 'run'], fast: 12, fdays: [0, 0, 1, 0, 0, 1, 0], ok: false, off: { coffee: 1, dinner: 1 } };
  const isT = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  const mn = t => +t.slice(0, 2) * 60 + +t.slice(3);
  const hm = m => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const dur = m => { m = Math.max(0, Math.floor(m)); const h = Math.floor(m / 60), r = m % 60; return (h ? h + '시간' : '') + (h && r ? ' ' : '') + (r || !h ? r + '분' : ''); };
  const range = (t, a, b) => isT(t) && mn(t) >= mn(a) && mn(t) <= mn(b);
  /* 저장된 값이 깨졌거나 범위를 벗어나면 기본값으로 */
  function clean(c) {
    c = c && c.v === 1 ? c : {};
    const arr = (a, f) => Array.isArray(a) && a.length === 7 && a.every(f);
    return {
      v: 1, wake: range(c.wake, '04:00', '11:00') ? c.wake : DEF.wake, dinner: range(c.dinner, '16:00', '22:00') ? c.dinner : DEF.dinner,
      sleep: [7, 7.5, 8, 8.5, 9].includes(c.sleep) ? c.sleep : DEF.sleep, when: c.when === 'pm' ? 'pm' : 'am',
      days: arr(c.days, x => ['run', 'str', 'off'].includes(x)) ? c.days.slice() : DEF.days.slice(),
      fast: [12, 14, 16].includes(c.fast) ? c.fast : 12, fdays: arr(c.fdays, x => x === 0 || x === 1) ? c.fdays.slice() : DEF.fdays.slice(),
      ok: c.ok === true, off: Object.assign({}, c.off && typeof c.off === 'object' ? c.off : DEF.off),
    };
  }
  /* 12시간보다 긴 단식은 안전 확인을 한 사람에게만 */
  const isFast = (c, w) => c.ok && c.fast > 12 && !!c.fdays[w];
  const endMin = c => mn(c.dinner) + 30;
  const firstMin = (c, w) => isFast(c, w) ? Math.max(endMin(c) + c.fast * 60 - 1440, mn(c.wake) + 30) : mn(c.wake) + 60;
  const fastLen = (c, w) => 1440 - endMin(c) + firstMin(c, w);
  /* 그 요일의 알람. m 은 그날 0시부터의 분이며, 자정을 넘긴 소등은 1440 이상이다 */
  function day(c, w) {
    const wk = mn(c.wake), end = endMin(c), lights = wk + 1440 - c.sleep * 60, f = isFast(c, w), first = firstMin(c, w), n = (w + 1) % 7, L = [];
    const add = (id, m, label, detail) => L.push({ id, m, t: hm(m), label, detail, on: !c.off[id] });
    add('wake', wk, '기상', '물 한 잔');
    if (c.days[w] !== 'off') {
      const run = c.days[w] === 'run';
      add('move', c.when === 'am' ? wk + 15 : mn(c.dinner) - 75, run ? '달리기' : '근력 운동',
        run ? (f && c.when === 'am' ? '빈속에는 짧고 편하게. 1시간 넘게 달릴 날은 먹고 나가세요' : '대화가 되는 편한 속도로') : f ? '첫 식사에 단백질을 챙기세요' : '끝나면 단백질이 든 식사');
    }
    add('meal', first, f ? '첫 식사' : '아침 식사', f ? '공복 ' + dur(fastLen(c, w)) + ' 끝. 단백질부터 천천히' : '단백질을 곁들여서');
    if (first <= 630) add('lunch', 750, '점심 식사', '거르지 말고 제때');
    add('coffee', lights - 540, '커피 마감', '소등 9시간 전');
    add('dinner', mn(c.dinner), '저녁 식사', '배고프지 않을 만큼 충분히');
    add('end', end, '식사 마치기', '내일 첫 식사 ' + hm(firstMin(c, n)) + '까지 공복 ' + dur(fastLen(c, n)));
    add('phone', lights - 45, '휴대폰 내려놓기', '조명도 낮추세요');
    add('lights', lights, '소등', '침대에서 ' + dur(c.sleep * 60) + ', 내일 ' + c.wake + ' 기상');
    return L.sort((a, b) => a.m - b.m);
  }
  const key = d => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  /* 켜 둔 알람을 매주 반복 일정으로. seoul 이 거짓이면 휴대폰의 현지 시각을 따른다 */
  function ics(c, now, seoul) {
    const g = new Map();
    for (let i = 0; i < 7; i++) {
      const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1 + i);
      for (const x of day(c, d0.getDay())) {
        if (!x.on) continue;
        const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + Math.floor(x.m / 1440)), k = [x.t, x.label, x.detail].join('|');
        if (!g.has(k)) g.set(k, { x, d, by: [] });
        const q = g.get(k); q.by.push(d.getDay()); if (d < q.d) q.d = d;
      }
    }
    const f = s => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m);
    const fold = l => { let o = '', n = 0; for (const ch of l) { const p = ch.codePointAt(0), b = p < 128 ? 1 : p < 2048 ? 2 : p < 65536 ? 3 : 4; if (n + b > 74) { o += '\r\n '; n = 1; } o += ch; n += b; } return o; };
    const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', tz = seoul ? ';TZID=Asia/Seoul' : '';
    const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//runjisu//routine//KO', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Autophagy 알람기'];
    if (seoul) out.push('BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE');
    g.forEach(({ x, d, by }) => {
      const days = by.map(b => BY[b]);
      out.push('BEGIN:VEVENT', 'UID:' + x.id + '-' + days.join('') + '-' + stamp + '@runjisu.com', 'DTSTAMP:' + stamp, 'DTSTART' + tz + ':' + key(d) + 'T' + x.t.replace(':', '') + '00', 'DURATION:PT5M',
        'RRULE:FREQ=WEEKLY;BYDAY=' + days.join(','), 'SUMMARY:' + f(x.label), 'DESCRIPTION:' + f(x.detail), 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'DESCRIPTION:' + f(x.label), 'END:VALARM', 'END:VEVENT');
    });
    return out.concat('END:VCALENDAR').map(fold).join('\r\n') + '\r\n';
  }
  return { DEF, clean, day, isFast, endMin, firstMin, fastLen, ics, hm, mn, dur };
})();
if (typeof module !== 'undefined') module.exports = Routine;
/* Autophagy 알람기 화면. app.js 다음에 불러오고, 한국어 화면에만 들어간다. */
(() => {
  'use strict';
  const RJ = window.RJ, app = document.getElementById('rt-app');
  if (!RJ || !app) return;
  const { store, track } = RJ, R = Routine, DOW = ['일', '월', '화', '수', '목', '금', '토'], ORDER = [1, 2, 3, 4, 5, 6, 0];
  const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let c = R.clean(store.get('routine', null)), sel = new Date().getDay(), sound = false, ctx = null, beep = 0, queue = [], snoozed = [], last = Date.now(), minute = '', stopAt = 0;
  const now = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
  const today = () => new Date().getDay();

  /* ───────── 24시간 시계 ───────── */
  const pt = (m, r) => { const a = m / 720 * Math.PI - Math.PI / 2; return [(150 + r * Math.cos(a)).toFixed(1), (150 + r * Math.sin(a)).toFixed(1)]; };
  const arc = (a, b, r) => { const l = ((b - a) % 1440 + 1440) % 1440; return `M${pt(a, r)}A${r} ${r} 0 ${l > 720 ? 1 : 0} 1 ${pt(b, r)}`; };
  function dial() {
    const w = sel, live = w === today(), end = R.endMin(c), first = R.firstMin(c, w), wk = R.mn(c.wake), n = now();
    let h = '<circle cx="150" cy="150" r="112" class="rd-bg"/>';
    for (let i = 0; i < 24; i += 6) { const [x, y] = pt(i * 60, 141); h += `<text x="${x}" y="${+y + 5}">${i}</text>`; }
    h += `<path d="${arc(end, first, 112)}" class="rd-fast"/><path d="${arc(wk - c.sleep * 60 + 1440, wk, 86)}" class="rd-sleep"/>`;
    R.day(c, w).forEach(x => { if (x.on) { const [a, b] = pt(x.m, 112); h += `<circle cx="${a}" cy="${b}" r="4.5" class="rd-dot"/>`; } });
    if (live) { const [a, b] = pt(n, 97), [p, q] = pt(n, 127); h += `<path d="M${a} ${b}L${p} ${q}" class="rd-now"/>`; }
    h += `<text x="150" y="142" class="rd-l">공복</text><text x="150" y="168" class="rd-v">${R.dur(R.fastLen(c, w))}</text>`;
    $('#rt-dial').innerHTML = h;
  }
  /* ───────── 다음 알람과 지금 상태 ───────── */
  function status() {
    const w = today(), n = now(), A = R.day(c, w), end = R.endMin(c), first = R.firstMin(c, w);
    const prev = R.day(c, (w + 6) % 7).filter(x => x.m >= 1440).map(x => Object.assign({}, x, { m: x.m - 1440 }));
    const next = prev.concat(A).filter(x => x.on && x.m > n).sort((a, b) => a.m - b.m)[0] || R.day(c, (w + 1) % 7).filter(x => x.on).map(x => Object.assign({}, x, { m: x.m + 1440 }))[0];
    $('#rt-next').innerHTML = next ? `${esc(next.label)}` : '켜 둔 알람이 없습니다';
    $('#rt-when').textContent = next ? `${next.m >= 1440 ? '내일 ' : ''}${next.t} · ${R.dur(Math.ceil(next.m - n))} 뒤` : '';
    $('#rt-state').textContent = n < first ? `공복 ${R.dur(1440 - end + n)}째. 첫 식사까지 ${R.dur(Math.ceil(first - n))} 남았습니다.`
      : n >= end ? `공복 ${R.dur(n - end)}째. 내일 ${R.hm(R.firstMin(c, (w + 1) % 7))}에 첫 식사입니다.` : `식사 시간대입니다. ${R.hm(end)}에 마치세요.`;
  }
  function list() {
    $('#rt-days').innerHTML = ORDER.map(w => `<button type="button" data-day="${w}" aria-pressed="${w === sel}">${DOW[w]}</button>`).join('');
    const n = now(), live = sel === today();
    $('#rt-list').innerHTML = R.day(c, sel).map(x => `<li class="${live && x.m <= n ? 'past' : ''}"><b class="num">${x.t}</b><div><strong>${esc(x.label)}</strong><small>${x.m >= 1440 ? '자정을 넘긴 시각. ' : ''}${esc(x.detail)}</small></div><button type="button" class="btn ghost small" data-bell="${x.id}" aria-pressed="${x.on}" aria-label="${esc(x.label)} 알람">${x.on ? '켜짐' : '꺼짐'}</button></li>`).join('');
    $('#rt-dayname').textContent = DOW[sel] + '요일' + (live ? ' (오늘)' : '');
  }
  function form() {
    $('#rt-wake').value = c.wake; $('#rt-dinner').value = c.dinner; $('#rt-sleep').value = String(c.sleep); $('#rt-when-sel').value = c.when;
    $('#rt-ex').innerHTML = ORDER.map(w => `<label>${DOW[w]}<select data-ex="${w}" id="rt-ex${w}">${[['run', '달리기'], ['str', '근력'], ['off', '쉼']].map(([v, l]) => `<option value="${v}"${c.days[w] === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
    document.querySelectorAll('[name="rt-fast"]').forEach(r => { r.checked = +r.value === c.fast; });
    const long = c.fast > 12;
    $('#rt-safe').hidden = !long; $('#rt-ok').checked = c.ok; $('#rt-fbox').hidden = !(long && c.ok); $('#rt-wait').hidden = !long || c.ok;
    $('#rt-fdays').innerHTML = ORDER.map(w => `<button type="button" data-fd="${w}" aria-pressed="${!!c.fdays[w]}">${DOW[w]}</button>`).join('');
    $('#rt-gap').hidden = R.mn(c.wake) + 1440 - c.sleep * 60 - R.endMin(c) >= 120;
  }
  const draw = () => { status(); dial(); list(); };
  const save = () => { store.set('routine', c); draw(); form(); };

  app.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (t.id === 'rt-wake' || t.id === 'rt-dinner') {
      const k = t.id === 'rt-wake' ? 'wake' : 'dinner', v = R.clean(Object.assign({}, c, { [k]: t.value })), good = v[k] === t.value;
      $('#rt-err').textContent = good ? '' : k === 'wake' ? '기상은 04:00에서 11:00 사이로 넣어 주세요.' : '저녁은 16:00에서 22:00 사이로 넣어 주세요.'; $('#rt-err').hidden = good;
      if (!good) return; c = v;
    } else if (t.id === 'rt-sleep') c.sleep = +t.value;
    else if (t.id === 'rt-when-sel') c.when = t.value;
    else if (d.ex) c.days[+d.ex] = t.value;
    else if (t.name === 'rt-fast') c.fast = +t.value;
    else if (t.id === 'rt-ok') c.ok = t.checked;
    else return;
    save();
  });
  app.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.day) { sel = +d.day; draw(); const f = $(`[data-day="${sel}"]`); if (f) f.focus(); }
    else if (d.bell) { if (c.off[d.bell]) delete c.off[d.bell]; else c.off[d.bell] = 1; save(); const f = $(`[data-bell="${d.bell}"]`); if (f) f.focus(); }
    else if (d.fd) { c.fdays[+d.fd] = c.fdays[+d.fd] ? 0 : 1; save(); const f = $(`[data-fd="${d.fd}"]`); if (f) f.focus(); }
  });
  $('#rt-form').addEventListener('submit', e => e.preventDefault());

  /* ───────── 화면 알람 ───────── */
  function tone() {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    [660, 880, 1100].forEach((hz, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * 0.22; o.frequency.value = hz; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.35, s + 0.02); g.gain.exponentialRampToValueAtTime(0.001, s + 0.5); o.connect(g); g.connect(ctx.destination); o.start(s); o.stop(s + 0.55); });
  }
  const box = $('#rt-ring'), title = document.title;
  function show() {
    clearInterval(beep); const x = queue[0];
    if (!x) { if (box.open) box.close(); document.title = title; return; }
    $('#rt-rt').textContent = x.t; $('#rt-rl').textContent = x.label; $('#rt-rd').textContent = x.detail; document.title = '알람: ' + x.label;
    if (!box.open) box.showModal();
    if (sound) { stopAt = Date.now() + 60000; tone(); beep = setInterval(() => { if (Date.now() > stopAt) clearInterval(beep); else tone(); }, 2000); }
  }
  const ring = x => { queue.push(x); if (queue.length === 1) show(); };
  const done = later => { const x = queue.shift(); if (later && x) snoozed.push({ x, at: Date.now() + 300000 }); show(); };
  $('#rt-okbtn').addEventListener('click', () => done(false));
  $('#rt-snooze').addEventListener('click', () => done(true));
  box.addEventListener('cancel', e => { e.preventDefault(); done(false); });
  $('#rt-sound').addEventListener('click', async e => {
    const b = e.currentTarget; sound = !sound;
    if (sound) { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); await ctx.resume(); tone(); track('routine_sound'); } catch (x) { sound = false; } }
    b.setAttribute('aria-pressed', sound); b.textContent = sound ? '소리 켜짐' : '화면 알람 소리 켜기';
  });
  function tick() {
    const t = Date.now(), d = new Date();
    [-1, 0].forEach(o => { const z = new Date(d.getFullYear(), d.getMonth(), d.getDate() + o); R.day(c, z.getDay()).forEach(x => { const at = z.getTime() + x.m * 60000; if (x.on && at > last && at <= t && t - at < 600000) ring(x); }); });
    snoozed = snoozed.filter(s => { if (s.at > t) return true; ring(s.x); return false; });
    last = t;
    const m = d.getDay() + R.hm(d.getHours() * 60 + d.getMinutes());
    if (m !== minute) { if (minute && minute[0] !== m[0] && sel === +minute[0]) sel = d.getDay(); minute = m; status(); dial(); if (!app.contains(document.activeElement)) list(); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (ctx && sound) ctx.resume().catch(() => {}); tick(); } });

  /* ───────── 캘린더 파일과 설치 ───────── */
  $('#rt-ics').addEventListener('click', () => {
    let seoul = true; try { seoul = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Seoul'; } catch (e) { /* 모르면 한국 시각 */ }
    const u = URL.createObjectURL(new Blob([R.ics(c, new Date(), seoul)], { type: 'text/calendar;charset=utf-8' })), l = document.createElement('a');
    l.href = u; l.download = 'autophagy-alarm.ics'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
    $('#rt-icsmsg').hidden = false; track('ics_download', { kind: 'routine' });
  });
  let deferred = null; const ins = $('#rt-install');
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; ins.hidden = false; });
  ins.addEventListener('click', () => { if (!deferred) return; deferred.prompt(); deferred = null; ins.hidden = true; track('install', { outcome: 'routine' }); });
  if (RJ.inApp || (window.matchMedia && matchMedia('(display-mode: standalone)').matches)) $('#rt-get').hidden = true;

  app.hidden = false; $('#rt-load').hidden = true;
  form(); draw(); tick(); setInterval(tick, 1000);
})();
