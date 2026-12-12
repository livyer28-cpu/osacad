package com.bldgen.cad;

import android.app.Service;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Message;
import android.os.Messenger;
import android.os.Process;

/** RC58: runs the native DWG converter in its own process (android:process=":dwg"). If a damaged file makes the converter hang or crash, only this process is lost: MainActivity kills it after a timeout and the app keeps running. */
public class DwgService extends Service {
  static final int HELLO = 0, OP_DWG_TO_DXF = 1, OP_DXF_TO_DWG = 2;
  private HandlerThread ht;
  private Messenger me;
  @Override public void onCreate() {
    super.onCreate();
    ht = new HandlerThread("dwgconv"); ht.start();
    me = new Messenger(new Handler(ht.getLooper()) {
      @Override public void handleMessage(Message m) {
        Messenger to = m.replyTo; if (to == null) return;
        Message r = Message.obtain(null, m.what); r.arg2 = Process.myPid();
        try {
          if (m.what == HELLO) { r.arg1 = 0; }
          else { Bundle b = m.getData(); String in = b.getString("in"), out = b.getString("out"), msgs = b.getString("msgs");
            if (!NativeDwg.OK) r.arg1 = -100; else r.arg1 = m.what == OP_DWG_TO_DXF ? NativeDwg.dwgToDxf(in, out, msgs) : NativeDwg.dxfToDwg(in, out, msgs); }
        } catch (Throwable t) { r.arg1 = -103; }
        try { to.send(r); } catch (Exception e) { }
      }
    });
  }
  @Override public IBinder onBind(Intent i) { return me.getBinder(); }
  @Override public void onDestroy() { if (ht != null) ht.quit(); super.onDestroy(); }
}
