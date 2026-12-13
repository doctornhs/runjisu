// node test/core.test.js
const Core = require('../src/core.js');
let fail = 0;
const ok = (name, cond, extra) => { if (!cond) fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  → ' + extra : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// 런지수
const idx = Core.runIndex(10000, 55);
ok('10K 55:00 런지수 ≈ 35.8', near(idx, 35.8, 0.06), idx.toFixed(2));
ok('5K 20:00 런지수 ≈ 49.8', near(Core.runIndex(5000, 20), 49.8, 0.1), Core.runIndex(5000, 20).toFixed(2));
ok('풀 3:00:00 런지수 ≈ 53.5', near(Core.runIndex(42195, 180), 53.5, 0.2), Core.runIndex(42195, 180).toFixed(2));
ok('예상 기록 왕복 일치', near(Core.raceMinutes(idx, 10000), 55, 0.001));
const z = Core.paces(idx);
ok('페이스 순서 E느림 > E빠름 > M > T > I > R', z.eSlow > z.eFast && z.eFast > z.m && z.m > z.t && z.t > z.i && z.i > z.r,
  ['eSlow', 'eFast', 'm', 't', 'i', 'r'].map(k => k + ' ' + Core.fmtPace(z[k])).join(', '));

// 구간표
for (const mode of ['even', 'neg']) {
  for (const [m, g] of [[5000, 25], [10000, 55], [21097.5, 120], [42195, 240]]) {
    const s = Core.splits(m, g, mode), last = s.rows[s.rows.length - 1];
    ok(`구간표 ${mode} ${m}m 합계 = 목표`, near(last.cum, g * 60, 0.01) && near(last.to, m, 0.01), `${s.rows.length}구간, 끝 ${Core.fmtTime(last.cum / 60)}`);
  }
}
const neg = Core.splits(42195, 240, 'neg');
ok('후반 가속: 전반이 후반보다 느림', neg.rows[0].pace > neg.rows[neg.rows.length - 1].pace);
const gc = Core.goalCheck(idx, 10000, 50);
ok('목표 점검: 10K 50분은 지금보다 높은 런지수 필요', gc.gap > 1.5 && gc.level === 2, `필요 ${gc.need.toFixed(1)}, 차이 ${gc.gap.toFixed(1)}`);
ok('목표 점검: 같은 기록이면 level 0', Core.goalCheck(idx, 10000, 55).level === 0);

// 주간 훈련표: 모든 조합에서 합계와 규칙 확인
let combos = 0, bad = [];
for (const index of [28, 35.8, 45, 55, 65]) for (let W = 10; W <= 160; W += 1) for (const days of [3, 4, 5, 6]) for (const goal of ['base', '10k', 'half', 'full']) {
  const p = Core.weekPlan(index, W, days, goal); combos++;
  const tag = `${index}/${W}/${days}/${goal}`;
  if (!p) { bad.push(tag + ' null'); continue; }
  const runDays = p.days.filter(d => d.role !== 'rest');
  if (runDays.length !== p.runDays || p.runDays < 3 || p.runDays > 6) bad.push(tag + ' 날 수');
  if (W / days >= 3 && !p.overload && p.runDays < days) bad.push(tag + ' 이유 없이 줄임');
  const easyMax = Math.max(0, ...p.days.filter(d => d.role === 'E').map(d => d.km));
  if (!p.overload && easyMax > p.longKm) bad.push(tag + ' 가벼운 날이 장거리보다 김');
  if (p.overload && p.runDays !== 6) bad.push(tag + ' 과부하 표시');
  if (!near(p.total, W, 0.11)) bad.push(tag + ' 합계 ' + p.total);
  if (runDays.some(d => !(d.km >= 2.5))) bad.push(tag + ' 너무 짧은 날 ' + runDays.map(d => d.km).join(','));
  p.days.forEach(d => {
    if (d.role === 'T' && d.session.work > W * 0.10 + 1e-9 && d.session.reps > 2) bad.push(tag + ' T 상한');
    if (d.role === 'I' && d.session.work > Math.min(W * 0.08, 10) + 1e-9 && d.session.reps > 2) bad.push(tag + ' I 상한');
    if (d.role === 'I' && (d.session.restSec < 150 || d.session.restSec > 330)) bad.push(tag + ' I 반복 시간 ' + d.session.restSec.toFixed(0));
  });
  // 힘든 날(강도·장거리)이 이틀 연속이면 안 된다
  const hardDay = d => d.role !== 'rest' && d.role !== 'E';
  for (let k = 0; k < 7; k++) if (hardDay(p.days[k]) && hardDay(p.days[(k + 1) % 7])) bad.push(tag + ' 연속 강도');
  const e = Core.paces(index); if (p.longKm * (e.eSlow + e.eFast) / 2 / 60 > 150.01) bad.push(tag + ' 장거리 150분 초과');
}
const cats = {}; bad.forEach(b => { const k = b.split(' ').slice(1, 3).join(' ').replace(/[0-9.,]+/g, ''); cats[k] = (cats[k] || 0) + 1; });
if (bad.length) console.log('     실패 유형', cats);
ok(`주간 훈련표 ${combos}개 조합 검사`, bad.length === 0, bad.length ? bad.slice(0, 8).join(' | ') + ` … 총 ${bad.length}` : '전부 통과');
const sample = Core.weekPlan(idx, 30, 4, '10k');
const ov = []; for (const index of [28, 35.8, 45, 55, 65]) { let w = null; for (let W = 10; W <= 160; W++) { if (Core.weekPlan(index, W, 6, 'base').overload) { w = W; break; } } ov.push(index + ':' + (w || '없음')); }
console.log('     6일로도 과부하가 되는 주간 거리(런지수:km)', ov.join(' '));
console.log('     예: 런지수 35.8, 주 30km, 4일, 10K →', sample.days.map(d => ['월', '화', '수', '목', '금', '토', '일'][d.dow] + ':' + d.role + (d.km ? d.km : '')).join(' '), '| E 비율', (sample.easyShare * 100).toFixed(0) + '%');

// 기록 통계
ok('2026-11-12은 목요일(월요일 기준 3)', ((Core.dayNum('2026-11-12') + 3) % 7) === 3);
const runs = [
  { d: '2026-11-12', km: 6 }, { d: '2026-11-10', km: 8 }, { d: '2026-11-08', km: 14 }, { d: '2026-11-05', km: 7 },
  { d: '2026-11-03', km: 6 }, { d: '2026-10-25', km: 12 }, { d: '2026-10-10', km: 18 },
];
const st = Core.logStats(runs, '2026-11-12', 8);
ok('이번 주(11/9~) 합계 14', st.thisWeek === 14, st.thisWeek);
ok('지난주(11/2~11/8) 합계 27', st.lastWeek === 27, st.lastWeek);
ok('최근 30일 최장 14 (10/10의 18은 범위 밖)', st.longest30 === 14, st.longest30);
ok('8주 표, 마지막 주 시작 라벨 11/9', st.weeks.length === 8 && st.weeks[7].label === '11/9', st.weeks.map(w => w.label + ':' + w.km).join(' '));

// 체력 나이
ok('Cooper 2800m ≈ 51.3', near(Core.cooper(2800), 51.3, 0.05), Core.cooper(2800).toFixed(2));
const rk = Core.rockport({ kg: 165 / 2.20462, age: 30, sex: 'M', min: 15, hr: 130 });
ok('Rockport 남 30세 165lb 15분 130회 ≈ 45.5', near(rk, 45.5, 0.1), rk.toFixed(2));
const rkF = Core.rockport({ kg: 60, age: 55, sex: 'F', min: 16, hr: 140 });
ok('Rockport 여 55세 60kg 16분 140회 (손계산 27.16)', near(rkF, 132.853 - 0.0769 * 132.2772 - 0.3877 * 55 - 3.2649 * 16 - 0.1565 * 140, 0.01), rkF.toFixed(2));
ok('40대 남 중앙값 37.8 → 50백분위', near(Core.peerPercentile(37.8, 'M', 45).pct, 50, 0.01));
ok('체력 나이: 남 37.8 → 45세', near(Core.fitnessAge(37.8, 'M').age, 45, 0.01));
const nt = Core.nextTier(35.8, 'M', 45);
ok('다음 단계: 40대 남 35.8 → 50백분위 37.8', nt.pct === 50 && near(nt.value, 37.8, 0.001), `+${nt.gap.toFixed(1)}`);
ok('다음 단계: 95백분위 이상이면 없음', Core.nextTier(60, 'M', 45) === null);

// 급증, 신발, 심박
ok('12km → 16km 는 +33% 중간 급증', Core.spike(12, 16).level === 2);
ok('신발 430km 데일리 = 점검 시작', Core.shoeStatus('daily', 430).level === 1);
ok('40세 최대심박 추정 180', Core.estMaxHr(40) === 180);

// 기록 관문
{
  const g = Core.gate('full', 230);
  ok('풀 3:50:00 → 서브4 통과, 다음 서브 3:45까지 5:01', g.passed === 240 && g.next === 225 && g.gapSec === 301 && g.passedLabel === '서브4' && g.nextLabel === '서브 3:45', JSON.stringify(g));
  const t = Core.gate('10k', 50);
  ok('10K 50:00 은 서브50 이 아니다', t.passed === 55 && t.next === 50 && t.gapSec === 1 && t.nextLabel === '서브50');
  ok('10K 49:59 는 서브50', Core.gate('10k', 50 - 1 / 60).passed === 50);
  ok('풀 6:40 은 첫 관문 전', Core.gate('full', 400).passed === null && Core.gate('full', 400).next === 360);
  ok('5K 15:00 은 마지막 관문 통과', Core.gate('5k', 15).next === null && Core.gate('5k', 15).progress === 1);
  ok('하프 1:59:59 → 서브2', Core.gate('half', 120 - 1 / 60).passedLabel === '서브2');
  let bad = 0;
  for (const id of Object.keys(Core.GATES)) for (let m = 12; m < 420; m += 0.37) { const x = Core.gate(id, m); if (!(x.progress >= 0 && x.progress <= 1) || (x.next && x.gapSec < 1)) bad++; }
  ok('관문 진행률은 늘 0~1', bad === 0, bad);
}

// 날씨와 대기질
{
  ok('PM10 등급 경계 30·80·150', [30, 31, 80, 81, 150, 151].map(v => Core.pmGrade('pm10', v).level).join('') === '011223');
  ok('PM2.5 등급 경계 15·35·75', [15, 16, 35, 36, 75, 76].map(v => Core.pmGrade('pm25', v).level).join('') === '011223');
  ok('값이 없으면 등급도 없다', Core.pmGrade('pm10', null) === null && Core.pmGrade('pm25', NaN) === null && Core.pmGrade('pm10', undefined) === null);
  const dm = Core.dailyMeans(['2026-11-13T00:00', '2026-11-13T01:00', '2026-11-14T00:00', '2026-11-14T01:00'], [10, 30, null, 50]);
  ok('날짜별 평균(빈 값 제외)', dm.length === 2 && dm[0].mean === 20 && dm[1].mean === 50 && dm[1].n === 1);
  ok('하늘 상태', Core.skyText(0) === '맑음' && Core.skyText(3) === '흐림' && Core.skyText(63) === '비' && Core.skyText(999) === '');
  ok('초미세 나쁨이면 강한 훈련을 미루라고 한다', Core.runTip({ feels: 10, code: 0, pm10: 40, pm25: 40 }).level === 1);
  ok('매우 나쁨이면 실내로', Core.runTip({ feels: 10, code: 0, pm10: 160, pm25: 20 }).level === 2);
  ok('서늘하고 공기 좋으면 좋은 날씨', Core.runTip({ feels: 10, code: 1, pm10: 20, pm25: 10 }).level === 0);
  ok('날씨가 없고 공기가 괜찮으면 한 줄을 내지 않는다', Core.runTip({ feels: NaN, code: NaN, pm10: 20, pm25: 10 }) === null);
  const sun = Core.sunTimes('2026-11-17', 37.57, 126.98, 9), hmm = x => +x.slice(0, 2) * 60 + +x.slice(3);
  ok('서울 11월 17일 일출 07:13·일몰 17:20 (±3분)', Math.abs(hmm(sun.rise) - 433) <= 3 && Math.abs(hmm(sun.set) - 1040) <= 3);
  const met = Core.metNow({ properties: { timeseries: [{ data: { instant: { details: { air_temperature: 11.7, relative_humidity: 89, wind_speed: 0.5 } }, next_1_hours: { summary: { symbol_code: 'lightrainshowers_day' } } } }] } }, 37.57, 126.98, '2026-11-17');
  ok('MET Norway 자료를 같은 모양으로', met.current.temperature_2m === 11.7 && met.current.weather_code === 80 && Math.abs(met.current.apparent_temperature - 11.4) < 1 && met.daily.sunrise[0].startsWith('2026-11-17T07:'));
  ok('MET 자료가 비면 null', Core.metNow({}, 37, 127, '2026-11-17') === null && Core.metNow({ properties: { timeseries: [] } }, 37, 127, '2026-11-17') === null);
  const crew = Core.parseCrew('지수 10k 55:00\n민호 하프 1:58:30\n수아 27:40 5 km\n현우 풀 3:50:00\n이상한 줄\n정 10k 1:58', 10000);
  ok('크루 명단: 4명 읽고 이상한 줄 2개는 따로', crew.members.length === 4 && crew.errors.length === 2 && crew.errors[0].line === 5);
  ok('크루 명단: 하프 1:58:30 은 118.5분, 5 km 띄어 써도 5K', Math.abs(crew.members[1].minutes - 118.5) < 0.01 && crew.members[2].meters === 5000);
  ok('크루 명단: 하프의 1:58 은 시:분', Math.abs(Core.parseCrew('a 하프 1:58', 10000).members[0].minutes - 118) < 0.01);
  ok('크루 명단: 이름 없으면 멤버 번호, 한글 시간', Core.parseCrew('10k 55분 30초', 10000).members[0].name === '멤버 1' && Math.abs(Core.parseCrew('10k 55분30초', 10000).members[0].minutes - 55.5) < 0.01);
  const gs2 = Core.crewGroups(crew.members, 2), gsa = Core.crewGroups(crew.members, 0);
  ok('그룹 2개: 모두 들어가고 빠른 그룹이 먼저', gs2.length === 2 && gs2[0].members.length + gs2[1].members.length === 4 && gs2[0].low >= gs2[1].top);
  ok('자동 그룹: 그룹 안 차이 4 이하', gsa.every(g => g.spread <= 4) && gsa.reduce((n, g) => n + g.members.length, 0) === 4);
  ok('그룹 페이스: 가장 느린 사람의 이지 범위', gsa.every(g => Math.abs(g.easy[1] - Core.paces(g.low).eSlow) < 1e-6));
  ok('그룹 수가 사람보다 많으면 사람 수만큼', Core.crewGroups(crew.members.slice(0, 2), 5).length === 2);
  ok('날씨가 없어도 공기가 나쁘면 알린다', Core.runTip({ feels: NaN, code: NaN, pm10: null, pm25: 50 }).level === 1);
  /* 기록 모아 보기 */
  const lr = [{ d: '2026-12-01', km: 10 }, { d: '2026-12-08', km: 12 }, { d: '2026-12-10', km: 21.1 }, { d: '2026-11-20', km: 5 }, { d: '2025-12-30', km: 30 }, { d: '2026-12-20', km: 9 }];
  const ls = Core.logSummary(lr, '2026-12-13');
  ok('기록 요약: 앞날은 빼고 누적', ls.total === 78.1);
  ok('기록 요약: 올해 거리·횟수·최장', ls.year.km === 48.1 && ls.year.runs === 4 && ls.year.longest.km === 21.1);
  ok('기록 요약: 몇 주째 이어 달리는지', ls.streak === 2 && ls.thisWeek === true && Core.logSummary(lr, '2026-12-15').streak === 2 && Core.logSummary(lr, '2026-12-22').streak === 3 && Core.logSummary(lr, '2026-12-29').streak === 0);
  ok('기록 요약: 이정표 42.195 지났고 다음은 100', ls.done.length === 1 && ls.next === 100 && ls.toNext === 21.9);
  ok('기록 요약: 26주 달력 칸, 월요일부터', ls.cells.length === 182 && new Date(ls.start * 864e5).getUTCDay() === 1);
  ok('기록 요약: 가장 많이 달린 주', ls.year.bestWeek.km === 33.1);
  /* 러닝 날씨 점수 */
  const sc = w => Core.runScore(Object.assign({ t: 10, feels: 10, dp: 2, wind: 2, rain: 0, code: 1, pm: 0, night: false }, w));
  ok('서늘하고 맑으면 100점 최고', sc({}).score === 100 && sc({}).label === '최고');
  ok('체감 0도는 좋음, 영하 15도는 주의', sc({ feels: 0 }).label === '좋음' && sc({ feels: -15 }).label === '주의');
  ok('체감 31도 후텁지근하면 미루기 쪽', sc({ t: 30, feels: 31, dp: 24 }).level <= 1 && sc({ t: 30, feels: 31, dp: 24 }).why.includes('후텁지근함'));
  ok('비 오면 깎이고 이유에 비', sc({ rain: 1, code: 61 }).score <= 75 && sc({ rain: 1, code: 61 }).why.includes('비'));
  ok('천둥·번개와 미세먼지 매우 나쁨은 10점 이하', sc({ code: 95 }).score <= 10 && sc({ pm: 3 }).score <= 10);
  ok('미세먼지 나쁨은 30점 빼기', sc({ pm: 2 }).score === 70);
  ok('어두우면 8점 빼기', sc({ night: true }).score === 92);
  ok('이슬점: 25도 습도 60%는 약 16.7도', Math.abs(Core.dewPoint(25, 60) - 16.7) < 0.3);
  ok('옷차림: 체감 -5도는 비니와 기모 타이츠', Core.outfit(-5).extra.includes('비니') && Core.outfit(-5).bottom === '기모 타이츠');
  ok('옷차림: 밤이면 반사띠', Core.outfit(12, { night: true }).extra.some(x => /반사띠/.test(x)));
  ok('더위 보정: 28도 이슬점 20도(화씨 합 150)는 3~4.5%', (h => h.sum === 150 && h.lo === 3 && h.hi === 4.5 && !h.stop)(Core.heatAdjust(28, 20)));
  ok('더위 보정: 서늘하면 0%', Core.heatAdjust(10, 0).hi === 0);
  const mh = Core.metHours({ properties: { timeseries: [
    { time: '2026-12-13T05:00:00Z', data: { instant: { details: { air_temperature: 6, relative_humidity: 60, wind_speed: 1 } }, next_1_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0 } } } },
    { time: '2026-12-16T06:00:00Z', data: { instant: { details: { air_temperature: 4, relative_humidity: 90, wind_speed: 3 } }, next_6_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 6 } } } }] } });
  ok('MET 시간 예보: 1시간·6시간 간격, 6시간 비는 시간당으로', mh.length === 2 && mh[0].step === 1 && mh[1].step === 6 && mh[1].rain === 1 && mh[1].code === 63);
  ok('한국 시각: 05시 UTC는 14시', Core.kst(mh[0].at).hour === 14 && Core.kst(mh[0].at).date === '2026-12-13');
  const ds = Core.dayScores(mh, () => 0, () => ({ rise: '07:37', set: '17:14' }));
  ok('날짜별 점수: 비 오는 날이 더 낮다', ds.length === 2 && ds[0].best.score > ds[1].best.score && ds[0].best.hour === 14);
  const om = Core.omHours({ hourly: { time: ['2026-12-13T14:00'], temperature_2m: [6], relative_humidity_2m: [60], wind_speed_10m: [1], precipitation: [0], weather_code: [0], apparent_temperature: [4] } });
  ok('Open-Meteo 시간 예보도 같은 모양', om.length === 1 && Core.kst(om[0].at).hour === 14 && om[0].feels === 4);
}

console.log(fail ? `\n${fail}개 실패` : '\n전부 통과');
process.exit(fail ? 1 : 0);
