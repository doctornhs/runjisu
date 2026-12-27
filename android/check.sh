#!/bin/bash
# 에뮬레이터에서 실제 사용 순서대로 눌러 본다: 계획 만들기 → 알림 켜기 → 위젯 → 알림 → 훈련 기록
mkdir -p shots; S() { adb exec-out screencap -p > shots/$1.png; }
adb root; sleep 3; adb wait-for-device
adb shell settings put global hide_error_dialogs 1
adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run --disable-features=Translate --disable-digital-asset-link-verification-for-url=https://runjisu.com' > /data/local/tmp/chrome-command-line"
adb shell setprop persist.sys.locale ko-KR; adb shell setprop persist.sys.timezone Asia/Seoul; adb shell stop; sleep 2; adb shell start; sleep 5
for i in $(seq 40); do [ "$(adb shell getprop init.svc.bootanim | tr -d '\r')" = stopped ] && break; sleep 3; done; sleep 40
adb shell settings put global hide_error_dialogs 1; adb shell am set-debug-app --persistent com.android.chrome
adb install -r android/app/build/outputs/apk/debug/app-debug.apk; adb logcat -c
find() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml | tr '>' '\n' | grep -E "$1" | head -1 | grep -oE 'bounds="[^"]*"' | grep -oE '[0-9]+' | tr '\n' ' '; }
tap() { for i in $(seq ${2:-3}); do B=$(find "$1"); set -- "$1" "$2" $B; if [ -n "$6" ] && [ $(($6-$4)) -gt 20 ] && [ $((($4+$6)/2)) -lt ${LIM:-2120} ]; then adb shell input tap $((($3+$5)/2)) $((($4+$6)/2)); echo "눌렀음 $1"; sleep 3; return; fi; [ -n "$SW" ] && adb shell input swipe 540 1500 540 900 400; sleep 2; set -- "$1" "$2"; done; echo "못 찾음 $1"; }
open() { adb shell am start -n com.runjisu.app/com.google.androidbrowserhelper.trusted.LauncherActivity -a android.intent.action.VIEW -d "$1" >/dev/null; sleep ${2:-12}; }
{
adb shell monkey -p com.runjisu.app -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 35; S 1-home
open https://runjisu.com/training-plan/ 14; S 2-coach
SW=1 tap '이 계획으로 시작하기' 8; sleep 2; S 3-plan
open https://runjisu.com/ 12; S 4-today
SW=1 tap '매일 알림 · 홈 화면 위젯' 6; sleep 2; S 5-reminder
SW= tap '오늘의 훈련 알림' 3; S 6-permission; tap 'permission_allow_button' 3; S 7-on
tap "홈 화면에 붙이기" 3; S 8-pin; LIM=2380 tap '홈 화면에 추가|자동으로 추가|Add to home|automatically' 3
adb shell am broadcast -n com.runjisu.app/.AlarmReceiver -a com.runjisu.app.REMIND; sleep 3
adb shell cmd statusbar expand-notifications; sleep 3; S 9-notice; adb shell cmd statusbar collapse; sleep 1
adb shell input keyevent HOME; sleep 5; S 10-widget
open https://runjisu.com/race-analysis/ 12; S 11-autopsy
open https://runjisu.com/ 12; SW=1 tap '오늘은 쉴래요' 4; sleep 3; S 12-skip
adb shell "am start -a android.intent.action.VIEW -d 'runjisu://sync?d=garbage'"; sleep 2
adb shell input keyevent HOME; sleep 4; S 13-widget-after
echo "== 저장"; adb shell run-as com.runjisu.app cat shared_prefs/runjisu.xml
echo "== 알람"; adb shell dumpsys alarm | grep -A2 'com.runjisu.app' | grep -E 'tag=|origWhen' | head
echo "== 오류"; adb logcat -d | grep -E "FATAL|E AndroidRuntime|TWALauncher|OriginVerifier" | head -30
} > shots/report.txt 2>&1
exit 0
