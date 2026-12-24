/* 훈련 코치 안전 규칙을 무작위 조건 수천 개로 확인한다: node test/coach.test.js */
const Core = require('../src/core.js'), Coach = require('../src/coach-core.js');
let fail = 0; const ok = (n, c, x) => { if (!c) { fail++; if (fail < 25) console.log('실패', n, x ? JSON.stringify(x) : ''); } };
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
const HARD = ['T', 'I', 'M', 'L']; let n = 0;
for (let i = 0; i < 6000; i++) {
  const t0 = Core.dayNum('2026-12-24') + Math.floor(rnd() * 30), wk = Math.round(8 + rnd() * 70), dows = [0, 1, 2, 3, 4, 5, 6].sort(() => rnd() - 0.5).slice(0, 3 + Math.floor(rnd() * 4));
  const cfg = { start: Coach.iso(t0), race: { date: Coach.iso(t0 + 1 + Math.floor(rnd() * 200)), m: pick([5000, 10000, 21097.5, 42195]) }, idx: 25 + rnd() * 35, wk, longest: Math.max(3, Math.round(wk * (0.25 + rnd() * 0.3))), dows };
  const p = Coach.build(cfg); ok('계획이 나온다', p, cfg); if (!p) continue; n++;
  const all = p.weeks.flatMap(w => w.days), tr = Core.dayNum(cfg.race.date), runs = [{ dn: t0 - 1, km: cfg.longest }];
  all.forEach((x, j) => {
    ok('시작 전 훈련 없음', x.dn >= t0, cfg);
    if (x.role === 'R') { ok('대회 날', x.dn === tr); return; }
    ok('숫자', x.km >= 2 && x.km < 60, [x, cfg]);
    ok('30일 최장의 110% 이내', x.km <= Coach.longest30(runs, x.dn) * 1.1 + 0.001 || x.km <= 3, [x, Coach.longest30(runs, x.dn), cfg]);
    ok('150분 이내', x.km <= Math.max(p.cap150, cfg.longest) + 0.01 || x.role !== 'L', [x, cfg]);
    ok('대회 전날은 쉰다', tr - x.dn >= 2, [x, cfg]);
    ok('고른 요일만', dows.includes(Coach.dowOf(x.dn)), [x, cfg]);
    const y = all[j + 1]; if (y && y.role !== 'R') ok('힘든 날 이틀 연속 없음', !(y.dn - x.dn === 1 && HARD.includes(x.role) && HARD.includes(y.role)), [x, y, cfg]);
    runs.push(x);
  });
  ok('대회는 한 번', all.filter(x => x.role === 'R').length === 1, cfg);
  p.weeks.slice(1, -1).forEach((w, j) => ok('주간 거리 급증 없음', w.km <= Math.max(cfg.wk, ...p.weeks.slice(j ? 0 : 0, j + 1).map(v => v.km)) * 1.25 + 3, [w.km, cfg]));
  if (p.weeks.length > 6) ok('마지막 주가 가장 많은 주의 60% 이내', p.weeks[p.n - 1].km <= p.topWeek * 0.62 + 4, [p.weeks[p.n - 1].km, p.topWeek, cfg]);
}
/* 적응 */
const cfg = { start: '2026-12-28', race: { date: '2027-03-21', m: 42195 }, idx: 41, wk: 40, longest: 15, dows: [1, 3, 5, 6] };
const p = Coach.build(cfg), first = p.weeks[0].days;
let a = Coach.adapt(p, { [first[1].d]: { s: 'pain', lv: 2 } }, [], Coach.iso(first[1].dn + 1));
ok('심한 통증 뒤 7일은 비운다', a.all.filter(x => x.dn > first[1].dn && x.dn <= first[1].dn + 7).every(x => x.role === 'off'));
ok('그다음 주는 가볍게', a.all.filter(x => x.dn > first[1].dn + 7 && x.dn <= first[1].dn + 14).every(x => x.role === 'E'));
a = Coach.adapt(p, { [first[1].d]: { s: 'pain', lv: 1 } }, [], Coach.iso(first[1].dn + 1));
ok('가벼운 통증 뒤 3일은 이지', a.all.filter(x => x.dn > first[1].dn && x.dn <= first[1].dn + 3).every(x => x.role === 'E'));
const skip = {}; p.weeks.slice(0, 6).forEach(w => w.days.forEach(x => { skip[x.d] = { s: 'skip' }; }));
a = Coach.adapt(p, skip, [{ d: '2027-02-02', km: 8 }], p.weeks[6].start);
ok('쉰 뒤에는 실제 최장 거리로 줄인다', a.weeks[6].days.every(x => x.km <= 9.7), a.weeks[6].days);
ok('오래 비면 다시 맞추기', Coach.adapt(p, {}, [], '2027-02-01').stale === true);
/* 레이스 해부: 운영자 공개 기록 */
const txt = '5.0km 00:23:11 08:27:02 04:38\n8.6km 00:40:03\n10.0km 00:46:59\n15.0km 01:10:09\n20.0km 01:35:05\n21.0km 01:40:57\n25.0km 02:02:07\n30.0km 02:30:25\n35.0km 03:00:11\n40.0km 03:34:35\n42.2km 03:48:04';
const c = Coach.parseSplits(txt, 42195), r = Coach.autopsy(c, 42195);
ok('붙여 넣기 해석', Object.keys(c).length === 10 && c[42.195] === 13684 && c[21.0975] === 6057, c);
ok('벽과 앞쏠림', r.wall && r.wall.km >= 20 && r.wall.km <= 30 && r.type === 'crash', r.wall);
const even = {}; Coach.POINTS[42195].forEach(k => { even[k] = k * 330; });
ok('고른 레이스에는 벽이 없다', Coach.autopsy(even, 42195).wall === null && Coach.autopsy(even, 42195).type === 'even');
console.log(n + '개 계획 검사', fail ? '실패 ' + fail : '전부 통과'); process.exit(fail ? 1 : 0);
