package com.runjisu.app;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.TimeZone;

/**
 * 사이트가 보낸 훈련 계획. 안드로이드와 무관한 계산만 둔다.
 * 다른 누구라도 runjisu:// 주소를 열 수 있으므로 글자는 받지 않는다. 날짜·종류·숫자만 받고 문장은 앱이 만든다.
 * 형식: "대회날(20270321)~훈련_훈련_…", 훈련 = 날짜.종류.거리x10.빠른페이스-느린페이스(초).상태
 */
final class Plan {
    static final class Day { int date, km10, fast, slow; char role, state; }

    int race;
    final List<Day> days = new ArrayList<>();

    static Plan parse(String s) {
        if (s == null || s.length() > 12000) return null;
        String[] top = s.split("~", -1);
        if (top.length != 2) return null;
        try {
            Plan p = new Plan();
            p.race = date(top[0]);
            if (!top[1].isEmpty()) for (String t : top[1].split("_")) {
                String[] f = t.split("\\.", -1);
                if (f.length != 5 || f[1].length() != 1 || "ELTIMRO".indexOf(f[1].charAt(0)) < 0) return null;
                String[] pc = f[3].split("-", -1);
                Day d = new Day();
                d.date = date(f[0]); d.role = f[1].charAt(0); d.km10 = num(f[2], 1000);
                d.fast = num(pc[0], 1500); d.slow = pc.length > 1 ? num(pc[1], 1500) : 0;
                d.state = f[4].isEmpty() ? '-' : f[4].charAt(0);
                p.days.add(d);
                if (p.days.size() > 320) return null;
            }
            return p;
        } catch (RuntimeException e) { return null; }
    }

    private static int num(String s, int max) { int n = Integer.parseInt(s); if (n < 0 || n > max) throw new IllegalArgumentException(); return n; }
    private static int date(String s) {
        int n = Integer.parseInt(s), m = n / 100 % 100, d = n % 100;
        if (n < 20260101 || n > 20991231 || m < 1 || m > 12 || d < 1 || d > 31) throw new IllegalArgumentException();
        return n;
    }

    Day on(int date) { for (Day d : days) if (d.date == date) return d; return null; }
    Day after(int date) { Day b = null; for (Day d : days) if (d.date > date && d.role != 'O' && (b == null || d.date < b.date)) b = d; return b; }

    static Calendar cal(int date) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear(); c.set(date / 10000, date / 100 % 100 - 1, date % 100); return c;
    }
    static int left(int from, int to) { return (int) ((cal(to).getTimeInMillis() - cal(from).getTimeInMillis()) / 86400000L); }
    static int ymd(Calendar c) { return c.get(Calendar.YEAR) * 10000 + (c.get(Calendar.MONTH) + 1) * 100 + c.get(Calendar.DAY_OF_MONTH); }
    static String dow(int date) { return "일월화수목금토".substring(cal(date).get(Calendar.DAY_OF_WEEK) - 1, cal(date).get(Calendar.DAY_OF_WEEK)); }

    static String title(Day d) {
        if (d.role == 'R') return "대회 날";
        if (d.role == 'O') return "쉬는 날";
        String n = d.role == 'E' ? "이지 런" : d.role == 'L' ? "장거리" : d.role == 'T' ? "역치 훈련" : d.role == 'I' ? "인터벌" : "마라톤 페이스";
        return n + " " + (d.km10 % 10 == 0 ? String.valueOf(d.km10 / 10) : d.km10 / 10 + "." + d.km10 % 10) + "km";
    }
    static String pace(Day d) {
        if (d.fast == 0) return "";
        return mmss(d.fast) + (d.slow > d.fast ? "~" + mmss(d.slow) : "") + "/km";
    }
    private static String mmss(int s) { return s / 60 + ":" + (s % 60 < 10 ? "0" : "") + s % 60; }
    String dday(int today) { int n = left(today, race); return n > 0 ? "대회 D-" + n : n == 0 ? "대회 D-DAY" : ""; }

    /** 위젯 세 줄 */
    String[] widget(int today) {
        if (left(today, race) < 0) return new String[]{"대회 완주", "수고하셨습니다", "눌러서 레이스를 해부해 보세요"};
        Day d = on(today), n = after(today);
        String next = n == null ? "" : "다음 " + dow(n.date) + "요일 " + title(n);
        if (d == null || d.role == 'O') return new String[]{dday(today) + " · 오늘", "쉬는 날", next};
        if (d.state == 'd') return new String[]{dday(today) + " · 오늘", "✓ " + title(d), next};
        if (d.state == 's' || d.state == 'p') return new String[]{dday(today) + " · 오늘", "오늘은 쉬어요", next};
        return new String[]{dday(today) + " · 오늘의 훈련", title(d), d.role == 'R' ? "첫 5km는 참으세요" : pace(d)};
    }
    /** 알림 두 줄. 알릴 것이 없으면 null */
    String[] notice(int today) {
        Day d = on(today);
        if (d == null || d.role == 'O' || d.state == 'd' || d.state == 's' || d.state == 'p') return null;
        if (d.role == 'R') return new String[]{"대회 날입니다", "여기까지 온 것을 믿고, 첫 5km는 참으세요."};
        String pc = pace(d);
        return new String[]{"오늘은 " + title(d), (pc.isEmpty() ? "" : pc + " · ") + dday(today)};
    }
}
