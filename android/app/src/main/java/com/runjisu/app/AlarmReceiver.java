package com.runjisu.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

public class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (Store.REMIND.equals(i.getAction())) {
            Plan p = Store.plan(c);
            String[] n = p == null ? null : p.notice(Store.today());
            if (n != null) show(c, n);
        }
        Store.refresh(c);
    }
    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
    private static void show(Context c, String[] n) {
        if (!allowed(c)) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel("today", c.getString(R.string.channel_name), NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription(c.getString(R.string.channel_desc));
            m.createNotificationChannel(ch);
            b = new Notification.Builder(c, "today");
        } else b = new Notification.Builder(c);
        m.notify(1, b.setSmallIcon(R.drawable.ic_bars).setColor(c.getColor(R.color.brand)).setContentTitle(n[0]).setContentText(n[1]).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 1, Store.open(c, ""), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
    }
}
