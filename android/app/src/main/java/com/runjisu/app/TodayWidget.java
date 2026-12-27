package com.runjisu.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

public class TodayWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, m, ids); Store.schedule(c); }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        if (ids.length == 0) return;
        Plan p = Store.plan(c);
        int t = Store.today();
        String[] w = p == null ? new String[]{"런지수 코치", "훈련 계획 만들기", "대회 날까지 매일 뭘 뛸지 알려 드려요"} : p.widget(t);
        String to = p == null ? "training-plan/" : Plan.left(t, p.race) < 0 ? "race-analysis/" : "";
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);
        v.setTextViewText(R.id.w_top, w[0]); v.setTextViewText(R.id.w_main, w[1]); v.setTextViewText(R.id.w_sub, w[2]);
        v.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(c, 2, Store.open(c, to), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        m.updateAppWidget(ids, v);
    }
}
