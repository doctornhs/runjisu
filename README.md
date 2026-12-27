# 런지수 러닝 계산기: 배포 안내

정형외과 전문의가 만든 러닝 계산기 사이트의 전체 묶음입니다. 한 벌의 소스(`src/`)에서 미리보기 한 장과 배포용 사이트가 함께 만들어집니다.

## 들어 있는 것

| 위치 | 내용 |
|---|---|
| `docs/` | **배포되는 사이트.** GitHub Pages가 이 폴더를 runjisu.com으로 내보냅니다. 직접 고치지 않고 빌드로 만듭니다 |
| `src/` | 소스: `core.js`(계산), `app.js`(화면 동작), `styles.css`, `views/`(화면별 HTML), `pwa/`(아이콘, 서비스 워커) |
| `src/static/` | 사이트 맨 위에 그대로 복사되는 파일(네이버 소유 확인 파일 등) |
| `site.config.json` | 이름, 주소, 광고, 제휴 링크를 바꾸는 한 곳 |
| `build.py` | 소스와 설정으로 `docs/`를 다시 만드는 스크립트 |
| `test/core.test.js` | 계산 검산 (`node test/core.test.js`) |

대회 일정은 `src/data/races.json`만 고치면 됩니다. 날짜가 발표되면 `"date": "2027-10-24"`처럼 넣고, 확인한 날을 `checked`에 적습니다.

고치는 순서: `src/`나 `site.config.json`을 고친다 → `node test/core.test.js` → `python3 build.py` → `docs/`까지 함께 커밋하고 푸시한다.

## 사이트 구성

| 주소 | 도구 | 노리는 검색어 |
|---|---|---|
| `/` | 런지수: 기록 → 훈련 페이스, 예상 기록, 또래 비교 | 러닝 페이스 계산기, VDOT 계산 |
| `/marathon-schedule/` | 대회 일정: 주요 대회 날짜, 접수 시기, 공식 사이트, 목표 대회 D-day | 2027 마라톤 일정, 춘천마라톤 접수 |
| `/race-pace/` | 대회 계획: 목표 기록 구간표, 목표 점검 | 마라톤 페이스 계산기, 서브4 페이스 |
| `/training-week/` | 주간 훈련표 | 러닝 훈련표, 10km 훈련 계획 |
| `/log/` | 달리기 기록: 주간 거리, 30일 최장, 신발 누적 | 달리기 기록, 주간 마일리지 |
| `/long-run-check/` | 거리 급증 체크 | 장거리 늘리기, 러닝 부상 |
| `/shoe-mileage/` | 신발 교체 | 러닝화 교체 시기, 러닝화 수명 |
| `/heart-rate-zones/` | 심박 존 | 심박 존 계산기 |
| `/pace-converter/` | 페이스 변환 | 러닝머신 속도 페이스 |
| `/fitness-age/` | 체력 나이: 달리기, 12분 달리기, 1.6km 걷기 | 체력 나이, VO2max 계산 |
| `/gear/` | 장비 가이드 (제휴 링크 자리) | 러닝화 고르는 법 |
| `/about/`, `/privacy/` | 계산 근거·FAQ, 개인정보처리방침 | |

## 배포 설정

- 저장소 Settings → Pages: Source는 Deploy from a branch, 브랜치 `main`, 폴더 `/docs`. Custom domain은 `runjisu.com`.
- 가비아 DNS: A 레코드(호스트 `@`) 네 개 `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`, CNAME 레코드(호스트 `www`) `doctornhs.github.io`.
- Google Search Console과 네이버 서치어드바이저에 사이트를 등록하고 `sitemap.xml`을 제출합니다. 소유 확인 코드는 `googleVerification`, `naverVerification`에 넣고 다시 빌드하면 첫 화면에 들어갑니다.

## site.config.json

```json
{
  "brand": "런지수",              // 사이트 이름. 바꾸면 모든 화면과 조사(는/은, 로/으로)가 따라 바뀝니다
  "brandLatin": "RUNJISU",        // 배번표 위에 찍히는 영문 이름
  "siteUrl": "https://runjisu.com", // 끝에 / 없이
  "contactEmail": "",             // 바닥글과 개인정보처리방침에 표시
  "ga4Id": "",                    // G-XXXXXXX. 넣으면 방문 통계 코드와 방침 문구가 들어갑니다
  "adsenseClient": "",            // ca-pub-XXXXXXXX. 넣으면 애드센스 코드와 ads.txt가 만들어집니다
  "adSlots": {},                  // 자리별 광고 단위: { "home-1": "1234567890", "gear-1": "" } (빈 문자열은 그 자리만 끔)
  "adSlotDefault": "",            // 광고 단위 번호 하나. 넣으면 adSlots 에 없는 모든 자리에 같은 단위가 들어갑니다
  "partnerLinks": {},             // 쿠팡파트너스: { "cushion": "https://link.coupang.com/...", ... }
  "googleVerification": "",
  "naverVerification": "",
  "privacyDate": "2026-11-12"     // 개인정보처리방침 시행일. 방침 내용이 바뀌면 함께 고칩니다
}
```

- 광고 자리 이름: 계산기 화면 `home-1`, `calendar-1`, `race-1`, `plan-1`, `spike-1`, `shoes-1`, `fitage-1`, `gear-1`, `crew-1`, 글 화면 `column-1`, `science-0`(목록)·`science-1`(글), 러닝 날씨 `weather-1`, `news-0`·`news-1`, `injurypage-1`, `racepage-1`, `racehub-1`, `goalpage-1`. 한 쪽에 광고 자리는 하나입니다.
- 광고 단위 번호가 없는 자리는 배포본에서 아예 빠집니다. 번호가 있어도 애드센스가 광고를 채우지 못하면(`data-ad-status="unfilled"`) 자리가 접혀 빈칸이 남지 않습니다.
- **승인 뒤 켜는 법**: 애드센스 → 광고 → 광고 단위 기준 → 디스플레이 광고(반응형)를 하나 만들고, 코드의 `data-ad-slot` 숫자를 `adSlotDefault`에 넣고 다시 빌드해 푸시합니다. 자동 광고는 애드센스 화면에서 따로 켜고 끕니다(머리 코드는 이미 들어 있습니다).
- 제휴 링크 이름: `cushion`, `stability`, `racing`, `watch`, `roller`, `race`. 하나라도 넣으면 장비 가이드와 바닥글에 쿠팡 파트너스 대가 문구가 나타납니다.
- 실제 JSON 파일에는 `//` 설명을 넣을 수 없습니다.

## 수익화 전에 확인할 것

- **애드센스 신청**은 도메인 연결, 개인정보처리방침의 문의처, 검색 등록을 마친 뒤에 합니다.
- **보호대, 건강기능식품**은 제휴 링크를 달지 않았습니다. 의료기기법 시행규칙 별표 7은 의사가 의료기기를 추천한다는 내용의 광고를 금지합니다. 장비 가이드는 제품이 아니라 유형을 설명하는 방식을 지킵니다.
- 근무처의 겸직·외부 영리 활동 규정을 확인합니다.
- 책의 표와 문장은 옮기지 않았습니다. 계산은 공개된 식(Daniels & Gilbert 1979)으로 하고, 상표인 VDOT이라는 이름은 쓰지 않습니다.

## 앱으로 넓힐 때

- 지금 배포본은 이미 설치형 웹앱입니다. 홈 화면에 추가하면 앱처럼 열리고 한 번 연 뒤에는 인터넷 없이도 계산됩니다.
- 안드로이드 앱은 `android/`에 있습니다(아래 참고). 아이폰 앱은 아직 없습니다.
- 기록은 지금 기기의 브라우저에만 저장됩니다. 기기 사이 동기화와 유료 기능(여러 주 훈련 계획 등)은 계정과 서버가 필요한 다음 단계입니다.

## 영어·일본어판

- 한국어가 원본이고, 영어는 `docs/en/`, 일본어는 `docs/ja/`로 함께 만들어집니다. 화면 위 KO · EN · JA로 같은 페이지의 다른 언어판으로 넘어갑니다.
- 번역 사전은 `src/i18n/en.txt`, `src/i18n/ja.txt`입니다. 한 줄에 `§아이디 번역문` 하나씩이고, 아이디는 한국어 원문에서 자동으로 만들어집니다.
- 한국어 문장을 고치거나 새로 쓰면 `python3 i18n.py`를 실행하세요. 번역이 필요한 문장이 `src/i18n/catalog.txt`에 정리되고, 빌드할 때 번역이 빠진 문장 수가 표시됩니다(빠진 문장은 한국어로 나옵니다).
- 대회 이름은 공식 명칭이라 번역하지 않습니다.

## 기록 이어 주기와 대회별 쪽

- 어느 쪽이든 주소 뒤에 `?dist=10&time=3300`(km, 초)을 붙이면 그 기록이 첫 화면 기록으로 저장되고, 주간 훈련표·대회 계획·체력 나이가 그 기록으로 열린다. `d=10000&t=3300`(m, 초), `age=39`, `sex=M|F`, 대회 계획용 `rd=42195&goal=14400`, 훈련표용 `pg=full|half|10k|base`도 받는다. 읽은 뒤 주소에서 값은 지운다.
- 주요 대회 13개는 `marathon-schedule/<id>/` 쪽이 따로 생긴다. 코스 설명(`course`)과 코스별 부상 주의점(`care`)은 `src/data/races.json`에 확인된 내용만 넣는다. 없으면 "자료 없음"으로 나온다.
- 대회 카드와 목록의 캘린더 버튼은 .ics 파일을 브라우저에서 바로 만든다. 날짜 미발표 대회는 지난해 접수 달 1일에 "접수 시기 확인" 알림을 만든다(추정임을 파일 안에 적는다).

## 수익 설정 (site.config.json)

- `contactEmail`: 사이트 전용 문의 메일. 넣으면 바닥글과 이용약관에 문의처가 나온다(애드센스 심사용).
- `partnerLinks`: 쿠팡 파트너스 링크. 키는 `cushion`, `stability`, `racing`, `watch`, `roller`, `race`. 넣으면 해당 버튼이 제휴 링크(rel="sponsored")로 바뀌고 대가성 문구가 자동으로 붙는다.
- `adfit`: 카카오 애드핏 광고 단위 ID. `mobile`은 320×100, `desktop`은 728×90으로 만든다. 애드센스 단위(`adSlots`)가 없는 자리에 나온다.
- `adsenseClient`, `adSlots`: 애드센스 승인 뒤. `adsenseClient`를 넣으면 ads.txt도 만들어진다.
- 지역별(`marathon-schedule/region/<지역>/`)·종목별(`marathon-schedule/distance/<종목>/`) 대회 쪽은 한국어판만 만든다.
- GA4 이벤트: `calc_record`, `carry_click`, `shop_click`, `ics_download`, `goal_race`, `share`, `race_link`, `crew_groups`.

## 검색 등록 보조

- `docs/sitemap.xml`의 수정일은 페이지 내용이 실제로 바뀐 날이다. 지문과 날짜는 `src/data/lastmod.json`에 남는다(빌드할 때마다 갱신, 함께 커밋).
- `docs/feed.xml`: 한국어 쪽 최근 80개 RSS. 네이버 서치어드바이저의 'RSS 제출'에 `https://runjisu.com/feed.xml`을 낸다.
- IndexNow: 키 파일 `docs/<indexNowKey>.txt`. sitemap.xml이 바뀐 푸시마다 GitHub Actions(`IndexNow`)가 바뀐 주소를 네이버·빙에 알린다. Actions 탭에서 손으로 돌리면 전체를 보낸다.

## 러닝 과학 연재

- 글은 `src/data/science.json`(한국어만). 쪽은 `running-science/`와 `running-science/<id>/`.
- 도구 쪽(한국어)마다 관련 글로 가는 줄이 붙는다: `build.py`의 `SCI_FOR`.
- 『Daniels' Running Formula』 등 참고 문헌의 개념을 새로 쓴 글이다. 책의 문장·표는 옮기지 않는다.

## 쉽게 쓰기

- 첫 화면 '기록이 없다면' 빠른 선택, 휴대폰의 '내 결과 보기' 버튼
- 머리글의 '가+' 버튼: 글자 크게·진하게(`html.big`, 저장 키 `rj:big`), 본문 바로가기 링크
- 두 번째 방문부터 '앱처럼 쓰기' 안내(안드로이드는 설치 창, 아이폰 Safari는 방법 안내), 닫으면 30일 동안 숨김

## 마라톤 뉴스

- 글은 `src/data/news.json`의 `items`에 하나씩 더한다(한국어만): `id`(주소), `date`, `tag`, `title`, `short`, `dek`, `source`(이름·주소), `points`(소제목과 요약), `take`(런지수 덧붙임), `links`(관련 도구·글), `related`(관련 보도).
- 원문을 옮기지 않고 요약하며, 출연자·기자의 주장은 그 사람의 말로 밝힌다. 원문 링크는 꼭 단다.
- 쪽은 `news/`와 `news/<id>/`. 한국어 위 메뉴의 '마라톤 뉴스'와 첫 화면 최근 3개에 나온다.

## 검색 제외 설정 (애드센스 재심사용, 2026-12-12)

- `indexTranslations`: `false`면 영어·일본어판 전체가 `noindex`가 되고 사이트맵·hreflang에서 빠진다. 화면 위 KO · EN · JA 전환은 그대로 된다. 번역판에 남은 한글이 없어지면 `true`로 되돌린다.
- `indexGoalPages`: `false`면 목표별 페이스표 23쪽(`pace-chart/<목표>/`)이 `noindex`가 된다. 목록 쪽 `pace-chart/`는 그대로 검색에 나온다.
- 코스 설명(`course`)이 없는 대회 쪽은 자동으로 `noindex`. `races.json`에 코스를 넣으면 다시 검색에 나온다.
- 애드센스 승인 뒤 두 값을 `true`로 바꾸고 다시 빌드하면 원래대로 돌아간다.

## 공유 이미지 글꼴

대회·글 공유 이미지(og.png, event-*.png)는 빌드할 때 rsvg-convert로 그립니다. 한글이 깨끗하게 나오려면 빌드하는 컴퓨터에 Noto Sans CJK 글꼴이 있어야 합니다(우분투: `sudo apt-get install fonts-noto-cjk`). 없으면 다른 글꼴로 대신 그려져 획이 뭉개질 수 있습니다.
- `indexNewsHub: false` (2026-12-15): 마라톤 뉴스 목록(/news/)은 다른 매체 기사 요약이 대부분이라 검색에서 뺐습니다. 런지수가 직접 쓴 정리 글(/news/<id>/)은 그대로 검색에 나옵니다. 승인 뒤 `true`로 되돌릴 수 있습니다.
- 부상 글 8편(2026-12-15): `src/data/guides.json`의 `injury:*`에 진료실 설명(h, p), 헷갈리는 통증·복귀 순서(sections), 전문의 메모(doc)를 넣었습니다. `sections`는 `{"h", "p", "items": [[굵은 글자, 설명]], "ol"}` 모양입니다.

## 훈련 코치 · 레이스 해부 (한국어만)

- `src/coach-core.js` 계획·조정·레이스 분석 계산, `src/coach.js` 화면, `src/ko/coach.html`·`src/ko/autopsy.html` 글.
- 대회 목록은 `src/data/races.json`에서 날짜가 정해진 대회를 자동으로 씁니다.
- 계산을 고친 뒤에는 `node test/coach.test.js`를 돌립니다. 무작위 계획 6,000개로 안전 규칙(한 번에 110% 이하, 힘든 날 연속 금지 등)을 검사합니다.
- 기록은 방문자 기기(localStorage)에만 남습니다.

## Autophagy 알람기 (한국어만)

- 주소는 `/autophagy-alarm/`. `src/routine-core.js`가 시간표와 캘린더 파일을 만들고, `src/routine.js`가 화면, `src/ko/routine.html`이 글입니다. 자주 묻는 질문은 `build.py`의 `KO_FAQ`에 있습니다.
- 계산을 고친 뒤에는 `node test/routine.test.js`를 돌립니다. 안전 항목을 확인하지 않으면 긴 공복이 절대 켜지지 않는지도 검사합니다.
- 이 쪽에서 홈 화면에 추가하면 `manifest.routine.webmanifest`에 따라 따로 된 앱으로 설치됩니다. 아이콘은 `src/pwa/routine-icon.svg`.
- 화면 알람은 쪽이 열려 있을 때만 울립니다. 잠근 상태의 알림은 캘린더 파일(.ics)이 맡습니다.

## 안드로이드 앱

- `android/`: runjisu.com을 전체 화면으로 여는 앱(Trusted Web Activity)에 훈련 알림과 홈 화면 위젯을 더한 것. 패키지 이름 `com.runjisu.app`. 화면은 사이트 그대로라 사이트를 고치면 앱을 다시 올리지 않아도 바뀝니다.
- `android/`를 고쳐 푸시하면 GitHub Actions가 빌드하고 에뮬레이터에서 열어 본 뒤 `android-build` 브랜치에 **서명 없는** 파일과 화면 사진을 둡니다.
- 서명 열쇠와 비밀번호는 저장소에 절대 넣지 않습니다. 새 버전을 낼 때는 `versionCode`를 1씩 올립니다.
- `src/static/.well-known/assetlinks.json`의 지문이 앱 서명과 맞아야 주소창 없이 열립니다. 플레이에 올리면 플레이가 다시 서명하므로 콘솔의 '앱 서명' 지문을 이 파일에 **추가**합니다.
