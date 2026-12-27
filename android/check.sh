#!/bin/bash
# 에뮬레이터에서 앱을 열고, 계획을 넘기고, 알림과 위젯 자료를 확인한다
mkdir -p shots; S() { adb exec-out screencap -p > shots/$1.png; }
adb root; sleep 3; adb wait-for-device
adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url=https://runjisu.com' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb shell settings put global time_zone Asia/Seoul; adb shell service call alarm 3 s16 Asia/Seoul
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
adb shell monkey -p com.runjisu.app -c android.intent.category.LAUNCHER 1; sleep 30; S 1-home
adb shell am start -n com.runjisu.app/com.google.androidbrowserhelper.trusted.LauncherActivity -a android.intent.action.VIEW -d https://runjisu.com/training-plan/; sleep 12; S 2-coach
T=$(adb shell date +%Y%m%d | tr -d '\r'); N=$(date -d "$T +1 day" +%Y%m%d); R=$(date -d "$T +84 day" +%Y%m%d)
adb shell "am start -a android.intent.action.VIEW -d 'runjisu://reminder?d=$R~$T.L.150.359-395.-_$N.E.60.359-395.-'"; sleep 4; S 3-reminder
tap() { adb shell uiautomator dump /sdcard/u.xml >/dev/null; B=$(adb shell cat /sdcard/u.xml | grep -o "text=\"$1\"[^>]*bounds=\"[^\"]*\"" | head -1 | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | tr -c '0-9\n' ' '); echo "tap $1 $B"; set -- $B; [ -n "$4" ] && adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)); sleep 2; }
tap '오늘의 훈련 알림'; S 4-permission; tap Allow; S 5-on
tap '홈 화면에 붙이기'; sleep 2; S 6-pin; tap 'Add automatically'; tap 'Add to home screen'; sleep 2
adb shell am broadcast -n com.runjisu.app/.AlarmReceiver -a com.runjisu.app.REMIND; sleep 3
adb shell cmd statusbar expand-notifications; sleep 3; S 7-notice; adb shell cmd statusbar collapse
adb shell input keyevent HOME; sleep 4; S 8-widget
adb shell "am start -a android.intent.action.VIEW -d 'runjisu://sync?d=garbage'"; sleep 2
{ echo "== 저장"; adb shell run-as com.runjisu.app cat shared_prefs/runjisu.xml; echo "== 알람"; adb shell dumpsys alarm | grep -A3 com.runjisu.app | head -30; echo "== 알림"; adb shell dumpsys notification --noredact | grep -A25 com.runjisu.app | grep -E 'title|text=' | head; echo "== 오류"; adb logcat -d | grep -E "AndroidRuntime|FATAL|TWALauncher|OriginVerifier|digital_asset" | head -40; } > shots/report.txt 2>&1
exit 0
