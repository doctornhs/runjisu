package com.runjisu.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import java.util.Calendar;

/** 기기에 적어 두는 것과 알람 시각 */
final class Store {
    static final String REMIND = "com.runjisu.app.REMIND", MIDNIGHT = "com.runjisu.app.MIDNIGHT";

    static SharedPreferences p(Context c) { return c.getSharedPreferences("runjisu", Context.MODE_PRIVATE); }
    static Plan plan(Context c) { return Plan.parse(p(c).getString("plan", null)); }
    static int today() { return Plan.ymd(Calendar.getInstance()); }

    /** 사이트에서 온 주소를 읽어 저장한다. d 가 "none" 이면 계획을 지운다 */
    static boolean take(Context c, Intent i) {
        Uri u = i == null ? null : i.getData();
        if (u == null || !"runjisu".equals(u.getScheme()) || !u.isHierarchical()) return false;
        String d = u.getQueryParameter("d");
        if ("none".equals(d)) p(c).edit().remove("plan").apply();
        else if (Plan.parse(d) != null) p(c).edit().putString("plan", d).apply();
        else return false;
        refresh(c);
        return true;
    }
    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m != null) TodayWidget.draw(c, m, m.getAppWidgetIds(new ComponentName(c, TodayWidget.class)));
        schedule(c);
    }
    private static PendingIntent pi(Context c, String action) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, AlarmReceiver.class).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private static long next(int h, int m) {
        Calendar k = Calendar.getInstance(), now = Calendar.getInstance();
        k.set(Calendar.HOUR_OF_DAY, h); k.set(Calendar.MINUTE, m); k.set(Calendar.SECOND, 0); k.set(Calendar.MILLISECOND, 0);
        if (!k.after(now)) k.add(Calendar.DATE, 1);
        return k.getTimeInMillis();
    }
    static void schedule(Context c) {
        AlarmManager a = c.getSystemService(AlarmManager.class);
        boolean plan = p(c).contains("plan");
        a.cancel(pi(c, REMIND)); a.cancel(pi(c, MIDNIGHT));
        if (!plan) return;
        int t = p(c).getInt("time", 7 * 60);
        if (p(c).getBoolean("on", false)) a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next(t / 60, t % 60), pi(c, REMIND));
        a.set(AlarmManager.RTC, next(0, 1), pi(c, MIDNIGHT));
    }
    static Intent open(Context c, String path) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse("https://runjisu.com/" + path)).setClassName(c, "com.google.androidbrowserhelper.trusted.LauncherActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }
    private Store() { }
}
