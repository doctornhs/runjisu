package com.runjisu.app;

import android.app.Activity;
import android.os.Bundle;

public class SyncActivity extends Activity {
    @Override protected void onCreate(Bundle b) { super.onCreate(b); Store.take(this, getIntent()); finish(); }
}
