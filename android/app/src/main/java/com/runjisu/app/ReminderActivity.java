package com.runjisu.app;

import android.Manifest;
import android.app.Activity;
import android.app.TimePickerDialog;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;

/** 알림을 켜고 시각을 고르고 위젯을 붙이는 화면 */
public class ReminderActivity extends Activity {
    private Switch sw;
    private Button time;
    private TextView state;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (b == null) Store.take(this, getIntent());
        int g = dp(20);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(g, g, g, g);
        box.addView(text(getString(R.string.reminder_title), 28, true));
        box.addView(text("훈련이 있는 날에만 알려 드립니다. 쉬는 날과 이미 달린 날에는 울리지 않습니다.", 16, false));

        LinearLayout c1 = card(box);
        sw = new Switch(this);
        sw.setText("오늘의 훈련 알림"); sw.setTextSize(18); sw.setTextColor(getColor(R.color.ink)); sw.setMinHeight(dp(48));
        c1.addView(sw, new LinearLayout.LayoutParams(-1, -2));
        time = button("");
        c1.addView(time);
        state = text("", 15, false);
        c1.addView(state);
        sw.setOnClickListener(v -> { if (sw.isChecked()) on(); else { Store.p(this).edit().putBoolean("on", false).apply(); Store.schedule(this); show(); } });
        time.setOnClickListener(v -> {
            int t = Store.p(this).getInt("time", 7 * 60);
            new TimePickerDialog(this, (d, h, m) -> { Store.p(this).edit().putInt("time", h * 60 + m).apply(); Store.schedule(this); show(); }, t / 60, t % 60, false).show();
        });

        AppWidgetManager m = getSystemService(AppWidgetManager.class);
        LinearLayout c2 = card(box);
        c2.addView(text("홈 화면 위젯", 18, true));
        c2.addView(text("앱을 열지 않아도 대회까지 남은 날과 오늘 뛸 거리가 보입니다.", 15, false));
        if (Build.VERSION.SDK_INT >= 26 && m != null && m.isRequestPinAppWidgetSupported()) {
            Button w = button("홈 화면에 붙이기");
            w.setOnClickListener(v -> m.requestPinAppWidget(new ComponentName(this, TodayWidget.class), null, null));
            c2.addView(w);
        } else c2.addView(text("홈 화면 빈 곳을 길게 눌러 위젯에서 런지수를 고르세요.", 15, false));

        box.addView(text("계획과 알림 시각은 이 기기에만 저장됩니다. 훈련을 기록하거나 계획을 바꾸면 알림도 따라 바뀝니다.", 14, false));
        Button back = button("런지수로 돌아가기");
        back.setOnClickListener(v -> { if (isTaskRoot()) startActivity(Store.open(this, "")); finish(); });
        box.addView(back);

        ScrollView s = new ScrollView(this);
        s.addView(box);
        s.setOnApplyWindowInsetsListener((v, in) -> { pad(v, in); return in; });
        setContentView(s);
        if (Build.VERSION.SDK_INT >= 26 && (getResources().getConfiguration().uiMode & 48) != 32)
            s.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }
    @SuppressWarnings("deprecation") private static void pad(View v, WindowInsets in) {
        v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); Store.take(this, i); show(); }
    @Override protected void onResume() { super.onResume(); show(); }

    private void on() {
        Store.p(this).edit().putBoolean("on", true).apply();
        Store.schedule(this);
        if (!AlarmReceiver.allowed(this)) {
            if (Build.VERSION.SDK_INT >= 33 && !Store.p(this).getBoolean("asked", false)) {
                Store.p(this).edit().putBoolean("asked", true).apply();
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
            } else if (Build.VERSION.SDK_INT >= 26) startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }
        show();
    }
    @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) { super.onRequestPermissionsResult(r, p, g); show(); }

    private void show() {
        int t = Store.p(this).getInt("time", 7 * 60), h = t / 60;
        boolean on = Store.p(this).getBoolean("on", false), ok = AlarmReceiver.allowed(this);
        Plan p = Store.plan(this);
        sw.setChecked(on);
        time.setEnabled(on);
        time.setText("알림 시각  " + (h < 12 ? "오전 " : "오후 ") + (h % 12 == 0 ? 12 : h % 12) + ":" + (t % 60 < 10 ? "0" : "") + t % 60);
        String s;
        if (p == null) s = "아직 훈련 계획이 없습니다. 런지수 코치에서 계획을 먼저 만드세요.";
        else if (on && !ok) s = "휴대폰 설정에서 런지수 알림이 꺼져 있습니다. 스위치를 껐다 켜면 설정으로 갑니다.";
        else { Plan.Day n = p.on(Store.today()); if (n == null || n.role == 'O') n = p.after(Store.today()); s = n == null ? "남은 훈련이 없습니다." : "가까운 훈련: " + Plan.dow(n.date) + "요일 " + Plan.title(n) + (on ? "\n절전 상태에서는 몇 분 늦게 울릴 수 있습니다." : ""); }
        state.setText(s);
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s); t.setTextSize(sp); t.setTextColor(getColor(bold ? R.color.ink : R.color.sub)); t.setLineSpacing(0, 1.25f); t.setPadding(0, dp(6), 0, dp(6));
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }
    private Button button(String s) {
        Button b = new Button(this, null, 0, android.R.style.Widget_DeviceDefault_Button_Borderless);
        b.setText(s); b.setTextSize(17); b.setAllCaps(false); b.setTextColor(getColor(android.R.color.white)); b.setGravity(Gravity.CENTER); b.setMinHeight(dp(52));
        GradientDrawable d = new GradientDrawable(); d.setColor(getColor(R.color.brand)); d.setCornerRadius(dp(14)); b.setBackground(d);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2); p.setMargins(0, dp(10), 0, dp(10)); b.setLayoutParams(p);
        return b;
    }
    private LinearLayout card(LinearLayout box) {
        LinearLayout c = new LinearLayout(this); c.setOrientation(LinearLayout.VERTICAL); c.setPadding(dp(18), dp(14), dp(18), dp(14));
        GradientDrawable d = new GradientDrawable(); d.setColor(getColor(R.color.card)); d.setCornerRadius(dp(20)); c.setBackground(d);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2); p.setMargins(0, dp(12), 0, dp(12)); box.addView(c, p);
        return c;
    }
}
