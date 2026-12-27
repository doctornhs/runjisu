package com.runjisu.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class PlanTest {
    static final String S = "20270321~20261227.L.150.359-395.-_20261229.T.70.299-0.d_20270102.O.0.0-0.-_20270321.R.422.0-0.-";
    @Test public void reads() {
        Plan p = Plan.parse(S);
        assertArrayEquals(new String[]{"대회 D-84 · 오늘의 훈련", "장거리 15km", "5:59~6:35/km"}, p.widget(20261227));
        assertArrayEquals(new String[]{"오늘은 장거리 15km", "5:59~6:35/km · 대회 D-84"}, p.notice(20261227));
        assertNull(p.notice(20261228)); assertNull(p.notice(20261229)); assertNull(p.notice(20270102));
        assertEquals("다음 화요일 역치 훈련 7km", p.widget(20261228)[2]);
        assertEquals("대회 날입니다", p.notice(20270321)[0]);
        assertEquals("수고하셨습니다", p.widget(20270322)[1]);
        assertEquals("쉬는 날", Plan.parse("20270321~").widget(20261227)[1]);
    }
    @Test public void refusesJunk() {
        for (String s : new String[]{null, "", "x", "20270321", "20270321~20261227.L.150.359-395", "20270321~20261227.Z.150.0-0.-", "20271399~", "20270321~20261227.L.99999.0-0.-", "20270321~<b>.L.1.0-0.-"}) assertNull(s, Plan.parse(s));
    }
}
