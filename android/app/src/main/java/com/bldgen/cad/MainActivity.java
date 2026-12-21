package com.bldgen.cad;
import android.app.Activity; import android.app.AlertDialog; import android.content.ContentValues; import android.content.Intent; import android.database.Cursor; import android.net.Uri;
import android.os.Build; import android.os.Bundle; import android.os.Environment; import android.provider.MediaStore; import android.webkit.*;
import java.io.*; import java.nio.charset.StandardCharsets; import java.util.Arrays;
public class MainActivity extends Activity {
  WebView wv; ValueCallback<Uri[]> cb;

  /** Result of one save: the name Android really used (it may add " (1)" on a clash), where, and a handle for read-back. */
  static final class Saved { String shownName; String where; Uri uri; }

  /** Writes bytes to Downloads (API 29+, MediaStore, pending flag so a failed write leaves no half file) or the app's own external files dir (API 24-28). */
  Saved lastSaved; String lastSavedReq;
  /* Hands the verified APK to Android's installer. The file lives in the app's cache, so it goes out through a
     FileProvider URI with a read grant - a file:// URI would be refused outright on API 24 and above. */
  /* 0.31.422 (his phone: the file downloads and the install never lands): the hand-off used to be an ACTION_VIEW with a
     content:// URI, which on a modern Android hands the package to an activity that may never show anything and reports
     nothing back. It goes through a PackageInstaller session now: the system owns the install, it asks for its own
     confirmation, and every outcome - confirm, success, failure - comes back to a receiver and out to the page. The old
     intent stays as a fallback for a device where the session route throws. */
  static final String INSTALL_STATUS = "com.bldgen.cad.INSTALL_STATUS";
  volatile String installState = ""; volatile String installMsg = "";
  void installApk(File apk) {
    try { if (installViaSession(apk)) return; } catch (Throwable t) { installState = ""; }
    try {
      android.net.Uri u = android.net.Uri.parse("content://" + getPackageName() + ".updates/" + UpdateProvider.NAME);
      Intent i = new Intent(Intent.ACTION_VIEW);
      i.setDataAndType(u, "application/vnd.android.package-archive");
      i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
      startActivity(i);
      installState = "installing";
    } catch (Throwable e) { installState = "error"; installMsg = String.valueOf(e.getMessage()); }
  }
  boolean installViaSession(File apk) throws Exception {
    if (Build.VERSION.SDK_INT < 21) return false;
    android.content.pm.PackageInstaller pi = getPackageManager().getPackageInstaller();
    android.content.pm.PackageInstaller.SessionParams sp = new android.content.pm.PackageInstaller.SessionParams(android.content.pm.PackageInstaller.SessionParams.MODE_FULL_INSTALL);
    int sid = pi.createSession(sp);
    android.content.pm.PackageInstaller.Session ses = pi.openSession(sid);
    try {
      java.io.OutputStream os = ses.openWrite("base.apk", 0, apk.length());
      java.io.FileInputStream in = new java.io.FileInputStream(apk);
      try {
        byte[] buf = new byte[65536]; int n;
        while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
        os.flush();
      } finally { try { in.close(); } catch (Throwable t) { } try { os.close(); } catch (Throwable t) { } }
      Intent cb = new Intent(INSTALL_STATUS).setPackage(getPackageName());
      int fl = android.app.PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? android.app.PendingIntent.FLAG_MUTABLE : 0);
      android.app.PendingIntent p = android.app.PendingIntent.getBroadcast(this, sid, cb, fl);
      ses.commit(p.getIntentSender());
      installState = "installing";
      return true;
    } finally { try { ses.close(); } catch (Throwable t) { } }
  }
  void installStatus(Intent i) {
    try {
      int st = i.getIntExtra(android.content.pm.PackageInstaller.EXTRA_STATUS, -1);
      String msg = i.getStringExtra(android.content.pm.PackageInstaller.EXTRA_STATUS_MESSAGE);
      if (st == android.content.pm.PackageInstaller.STATUS_PENDING_USER_ACTION) {
        Intent conf = (Intent) i.getParcelableExtra(Intent.EXTRA_INTENT);
        installState = "confirm";
        if (conf != null) { conf.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(conf); }
      } else if (st == android.content.pm.PackageInstaller.STATUS_SUCCESS) { installState = "done"; installMsg = ""; }
      else { installState = "error"; installMsg = (msg == null ? ("status " + st) : msg); }
    } catch (Throwable t) { installState = "error"; installMsg = String.valueOf(t.getMessage()); }
  }
  Saved saveBytes(String name, byte[] data) throws IOException {
    Saved r = new Saved();
    if (Build.VERSION.SDK_INT >= 29) {
      final String lown = name.toLowerCase(java.util.Locale.ROOT); final String mt = lown.endsWith(".pdf") ? "application/pdf" : lown.endsWith(".png") ? "image/png" : lown.endsWith(".csv") ? "text/csv" : lown.endsWith(".dxf") ? "application/dxf" : "application/octet-stream";
      ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.DISPLAY_NAME, name); v.put(MediaStore.Downloads.MIME_TYPE, mt); v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS); v.put(MediaStore.Downloads.IS_PENDING, 1);
      Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
      if (u == null) throw new IOException("MediaStore insert returned no Uri");
      try { try (OutputStream o = getContentResolver().openOutputStream(u)) { if (o == null) throw new IOException("no output stream"); o.write(data); }
        ContentValues done = new ContentValues(); done.put(MediaStore.Downloads.IS_PENDING, 0); getContentResolver().update(u, done, null, null);
      } catch (IOException | RuntimeException e) { try { getContentResolver().delete(u, null, null); } catch (Exception ignore) { } throw e instanceof IOException ? (IOException) e : new IOException(e); }
      r.uri = u; r.shownName = name; r.where = "Downloads";
      try (Cursor c = getContentResolver().query(u, new String[]{MediaStore.Downloads.DISPLAY_NAME, MediaStore.Downloads.RELATIVE_PATH}, null, null, null)) { if (c != null && c.moveToFirst()) { r.shownName = c.getString(0); String rp = c.getString(1); if (rp != null) r.where = rp; } }
      return r;
    }
    File f = new File(getExternalFilesDir(null), name); try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
    r.shownName = f.getName(); r.where = f.getParent(); r.uri = Uri.fromFile(f); return r;
  }

  byte[] readBack(Uri u) throws IOException { try (InputStream in = getContentResolver().openInputStream(u); ByteArrayOutputStream bo = new ByteArrayOutputStream()) { if (in == null) throw new IOException("no input stream"); byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); return bo.toByteArray(); } }

  /** User-started diagnostic. Writes ONE disposable file named OSACAD_selftest_<time>.csv through the same save routine as the app, reads it back through the Uri Android returned, then deletes it. Existing user files are never touched. */
  String selfTest() {
    StringBuilder out = new StringBuilder();
    out.append("Android API ").append(Build.VERSION.SDK_INT).append(", storage route: ").append(Build.VERSION.SDK_INT >= 29 ? "MediaStore Downloads" : "app external files dir").append("\n");
    String name = FileNames.sanitize("OSACAD_selftest_" + System.currentTimeMillis() + ".csv", "OSACAD_selftest.csv");
    byte[] data = ("\uFEFFمرحبا,الشدة,1.5\n'=1+1,\"a,b\",x\n").getBytes(StandardCharsets.UTF_8);
    Saved s = null;
    try { s = saveBytes(name, data); out.append("PASS write: ").append(data.length).append(" bytes, saved as ").append(s.shownName).append(" in ").append(s.where).append("\n"); }
    catch (Exception e) { out.append("FAIL write: ").append(e).append("\n"); return out.toString(); }
    try { byte[] back = readBack(s.uri); out.append(Arrays.equals(back, data) ? "PASS read-back through the Uri returned by the save (bytes identical, BOM and Arabic kept)\n" : "FAIL read-back differs: " + back.length + " bytes vs " + data.length + "\n"); }
    catch (Exception e) { out.append("FAIL read-back: ").append(e).append("\n"); }
    try { int n = Build.VERSION.SDK_INT >= 29 ? getContentResolver().delete(s.uri, null, null) : (new File(s.uri.getPath()).delete() ? 1 : 0); out.append(n > 0 ? "PASS test file deleted (nothing left in Downloads)\n" : "NOTE test file could not be deleted: remove " + s.shownName + " yourself\n"); }
    catch (Exception e) { out.append("NOTE test file could not be deleted (").append(e.getClass().getSimpleName()).append("): remove ").append(s.shownName).append(" yourself\n"); }
    out.append("Not verified here: what a file manager shows in Downloads, the file picker, back button, soft keyboard.\n");
    return out.toString();
  }


  // ---- native DWG bridge (read as DXF text, write a checked new DWG). Large inputs are refused so the caller falls back; nothing is overwritten. ----
  /** Measured: the native converter needs roughly 3x the file size on top of the DWG itself (DWG + DXF text + parse).
   *  96 MB keeps peak well under a 300 MB budget on a 2 GB device; the JS route stays the path below 6 MiB. */
  static byte[] readAll(File f) throws IOException { try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream bo = new ByteArrayOutputStream()) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) bo.write(b, 0, n); return bo.toByteArray(); } }
  static void writeAll(File f, byte[] d) throws IOException { try (FileOutputStream o = new FileOutputStream(f)) { o.write(d); } }
  /** Strict UTF-8 first (DXF from R2007 and later); otherwise the code page named by $DWGCODEPAGE (ANSI_125x). Unknown code page: null (refuse, caller falls back). */


  // ---- voice notes: recorded with MediaRecorder into the app's private files dir (no storage permission, nothing leaves the device). Needs RECORD_AUDIO, asked only when the user taps Record. ----
  static final int REQ_MIC = 7; static final java.util.regex.Pattern NOTE_ID = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{1,64}");
  android.media.MediaRecorder rec; long recT0 = 0, recMs = 0; int recState = 0; /* 0 idle, 1 recording, 2 stopped, file waits for recStop */ File recTmp;
  File notesDir() { File d = new File(getFilesDir(), "notes"); if (!d.exists()) d.mkdirs(); return d; }
  synchronized String voiceStart() {
    if (recState == 1) return "busy";
    if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) { requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_MIC); return "perm"; }
    try {
      if (recTmp != null) recTmp.delete(); recTmp = new File(notesDir(), "tmp.m4a"); recState = 0;
      rec = new android.media.MediaRecorder(); rec.setAudioSource(android.media.MediaRecorder.AudioSource.MIC); rec.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4); rec.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC); rec.setAudioChannels(1); rec.setAudioSamplingRate(16000); rec.setAudioEncodingBitRate(48000); rec.setMaxDuration(125000);
      rec.setOnInfoListener((mr, what, extra) -> { if (what == android.media.MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) voiceHalt(); });
      rec.setOutputFile(recTmp.getAbsolutePath()); rec.prepare(); rec.start(); recT0 = android.os.SystemClock.elapsedRealtime(); recMs = 0; recState = 1; return "ok";
    } catch (Exception e) { try { if (rec != null) rec.release(); } catch (Exception x) { } rec = null; recState = 0; if (recTmp != null) recTmp.delete(); return "err:" + e.getClass().getSimpleName(); }
  }
  /** Stops the recorder and keeps the finished file waiting for recStop. A recorder that stops with no data is an error, so the file is dropped. */
  synchronized boolean voiceHalt() {
    if (recState != 1 || rec == null) return recState == 2;
    boolean ok = true; try { rec.stop(); } catch (RuntimeException e) { ok = false; } try { rec.release(); } catch (Exception e) { } rec = null;
    if (!ok) { if (recTmp != null) recTmp.delete(); recState = 0; return false; } recMs = android.os.SystemClock.elapsedRealtime() - recT0; recState = 2; return true;
  }
  synchronized String voiceSave(String id) {
    if (id == null || !NOTE_ID.matcher(id).matches()) return "err:id";
    if (recState == 1) voiceHalt(); if (recState != 2 || recTmp == null || !recTmp.exists() || recTmp.length() < 200) { recState = 0; if (recTmp != null) recTmp.delete(); return "err:empty"; }
    File dst = new File(notesDir(), id + ".m4a"); if (dst.exists()) { recState = 0; recTmp.delete(); return "err:exists"; }
    if (!recTmp.renameTo(dst)) { recState = 0; recTmp.delete(); return "err:rename"; } recState = 0; return "saved:" + dst.length();
  }
  synchronized String voiceInfo() { return recState == 0 ? "0:0" : recState + ":" + (recState == 1 ? android.os.SystemClock.elapsedRealtime() - recT0 : recMs); }
  synchronized void voiceCancel() { if (recState == 1) voiceHalt(); if (recTmp != null) recTmp.delete(); recState = 0; }
  String voiceB64(String id) { if (id == null || !NOTE_ID.matcher(id).matches()) return ""; File f = new File(notesDir(), id + ".m4a"); if (!f.exists() || f.length() > 8000000L) return ""; try { return android.util.Base64.encodeToString(readAll(f), android.util.Base64.NO_WRAP); } catch (IOException e) { return ""; } }
  String voiceDelete(String id) { if (id == null || !NOTE_ID.matcher(id).matches()) return "err:id"; File f = new File(notesDir(), id + ".m4a"); if (!f.exists()) return "gone"; return f.delete() ? "deleted" : "err:delete"; }
  /** RC59: photo notes and package import. Same store as voice notes, .jpg files, 15 MB cap. */
  String photoSave(String id, String b64) { if (id == null || !NOTE_ID.matcher(id).matches()) return "err:id"; if (b64 == null || b64.length() > 20000000) return "err:big"; File f = new File(notesDir(), id + ".jpg"); if (f.exists()) return "err:exists"; try { byte[] d = android.util.Base64.decode(b64, android.util.Base64.DEFAULT); if (d.length < 8 || d.length > 15000000) return "err:big"; java.io.FileOutputStream o = new java.io.FileOutputStream(f); o.write(d); o.close(); return "saved"; } catch (Exception e) { return "err:io"; } }
  String photoB64(String id) { if (id == null || !NOTE_ID.matcher(id).matches()) return ""; File f = new File(notesDir(), id + ".jpg"); if (!f.exists() || f.length() > 15000000L) return ""; try { return android.util.Base64.encodeToString(readAll(f), android.util.Base64.NO_WRAP); } catch (Exception e) { return ""; } }
  String photoDelete(String id) { if (id == null || !NOTE_ID.matcher(id).matches()) return "err:id"; File f = new File(notesDir(), id + ".jpg"); if (!f.exists()) return "gone"; return f.delete() ? "deleted" : "err:io"; }
  String voicePut(String id, String b64) { if (id == null || !NOTE_ID.matcher(id).matches()) return "err:id"; if (b64 == null || b64.length() > 12000000) return "err:big"; File f = new File(notesDir(), id + ".m4a"); if (f.exists()) return "err:exists"; try { byte[] d = android.util.Base64.decode(b64, android.util.Base64.DEFAULT); if (d.length < 4 || d.length > 8000000) return "err:big"; java.io.FileOutputStream o = new java.io.FileOutputStream(f); o.write(d); o.close(); return "saved"; } catch (Exception e) { return "err:io"; } }
  @Override public void onRequestPermissionsResult(int rq, String[] perms, int[] res) { super.onRequestPermissionsResult(rq, perms, res); if (rq == REQ_MIC && wv != null) { final boolean g = res != null && res.length > 0 && res[0] == android.content.pm.PackageManager.PERMISSION_GRANTED; wv.evaluateJavascript("(function(){try{if(window.__micResult)window.__micResult(" + g + ")}catch(e){}})()", null); } }
  @Override protected void onStop() { super.onStop(); synchronized (this) { if (recState == 1) voiceHalt(); } }

  // ---- files handed in by Android (open with / share): read here, the page pulls them through takeIncoming ----
  volatile String incomingJson;
  /* 0.31.190: two changes from the review.
     1) Only a content:// URI is accepted. A file:// URI let another app ask this app to read any path it can
        reach, and it never arrives from the system picker or the share sheet.
     2) The read runs on a worker thread. It used to run on the UI thread, up to 20 MB plus the base64 copy of it.
     The page is told when the bytes are ready; takeIncoming still pulls the value. */
  void readIncoming(Intent it) {
    if (it == null) return; String act = it.getAction(); Uri u = null;
    if (Intent.ACTION_VIEW.equals(act)) u = it.getData(); else if (Intent.ACTION_SEND.equals(act)) u = (Uri) it.getParcelableExtra(Intent.EXTRA_STREAM);
    if (u == null) return;
    if (!"content".equals(u.getScheme())) { try { incomingJson = new org.json.JSONObject().put("err", "scheme").toString(); } catch (Exception x) { } return; }
    final Uri uu = u;
    new Thread(() -> {
      String res;
      try { res = readIncomingNow(uu); } catch (Throwable t) { try { res = new org.json.JSONObject().put("err", "read").toString(); } catch (Exception x) { res = null; } }
      final String r = res; incomingJson = r;
      runOnUiThread(() -> { try { if (wv != null && r != null) wv.evaluateJavascript("(function(){try{if(window.__incoming)window.__incoming()}catch(e){}})()", null); } catch (Throwable e) { } });
    }, "incoming-read").start();
  }
  private String readIncomingNow(Uri u) throws Exception {
    String name = null; long size = -1;
    try (Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME, android.provider.OpenableColumns.SIZE}, null, null, null)) { if (c != null && c.moveToFirst()) { name = c.getString(0); if (!c.isNull(1)) size = c.getLong(1); } }
    if (name == null) name = u.getLastPathSegment(); if (name == null) name = "drawing";
    if (size > 20000000L) return new org.json.JSONObject().put("err", "big").toString();
    byte[] d; try (InputStream in = getContentResolver().openInputStream(u); ByteArrayOutputStream bo = new ByteArrayOutputStream()) { if (in == null) throw new IOException("no input stream"); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) { bo.write(b, 0, n); if (bo.size() > 20000000) return new org.json.JSONObject().put("err", "big").toString(); } d = bo.toByteArray(); }
    return new org.json.JSONObject().put("name", name).put("b64", android.util.Base64.encodeToString(d, android.util.Base64.NO_WRAP)).toString();
  }
  @Override protected void onNewIntent(Intent it) { super.onNewIntent(it); setIntent(it); readIncoming(it); }

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    try {
      android.content.BroadcastReceiver ir = new android.content.BroadcastReceiver() {
        @Override public void onReceive(android.content.Context c, Intent i) { installStatus(i); }
      };
      android.content.IntentFilter f = new android.content.IntentFilter(INSTALL_STATUS);
      if (Build.VERSION.SDK_INT >= 33) registerReceiver(ir, f, android.content.Context.RECEIVER_NOT_EXPORTED);
      else registerReceiver(ir, f);
    } catch (Throwable t) { } wv = new WebView(this); setContentView(wv); if (b == null) readIncoming(getIntent());
    /* 0.31.391 (his report 2026-12-18: the drawing area is cut in half while a command runs): after the keyboard
       closes the web view can keep the smaller height it had while the keyboard was open, and the page then paints
       into the top of the window with the rest blank. Every change of the visible height forces a layout pass and
       tells the page to measure again, so the drawing comes back without the user doing anything. */
    try {
      final android.view.View root = wv;
      root.getViewTreeObserver().addOnGlobalLayoutListener(new android.view.ViewTreeObserver.OnGlobalLayoutListener() {
        int lastH = -1, lastW = -1;
        @Override public void onGlobalLayout() {
          int h = root.getHeight(), w2 = root.getWidth();
          if (h == lastH && w2 == lastW) return;
          lastH = h; lastW = w2;
          root.requestLayout();
          try { wv.evaluateJavascript("(function(){try{window.dispatchEvent(new Event('resize'));}catch(e){}})()", null); } catch (Throwable t) { }
        }
      });
    } catch (Throwable t) { }
    WebView.setWebContentsDebuggingEnabled(false);
    WebSettings s = wv.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); /* RC72n: the page is loaded from file:///android_asset/cad.html, and a WebView refuses fetch() to https from a
       file:// origin unless this is on. That is why the licence call failed on the phone with internet on.
       Only the asset page is local (file access itself stays off); the two licence hosts are https. */
       /* RC143 security review: a file:// page may not read other files or reach other origins. The app page is
       loaded from the asset path only (see the client below) and its network calls are https to the licence hosts. */
       s.setAllowFileAccessFromFileURLs(false); s.setAllowUniversalAccessFromFileURLs(false); s.setGeolocationEnabled(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW); s.setSupportMultipleWindows(false);
    wv.setWebViewClient(new WebViewClient() { @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return !"file:///android_asset/cad.html".equals(r.getUrl().toString().split("#")[0]); } @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) { String u = r.getUrl().toString(); if (u.startsWith("file:///android_asset/")) return null; /* RC72o: the licence service is the only remote origin the page may reach. Everything else is still 403 below, and the page itself still cannot read device files. */ /* 0.31.286: the licence host is the worker; the supabase function is kept for the ideas/suggestions channel only. Netlify is gone. */ /* 0.31.381: the user's own AI key is called straight from the page to the provider he picked, so exactly these three
         hosts are reachable - exact hosts, no wildcard, and nothing else changes: everything not listed here is still 403. */
      if (u.startsWith("https://generativelanguage.googleapis.com/") || u.startsWith("https://api.groq.com/") || u.startsWith("https://openrouter.ai/")
          /* the free path a normal user never sees the inside of: three public keyless endpoints, tried in order */
          || u.startsWith("https://text.pollinations.ai/") || u.startsWith("https://flm.stonech.at/") || u.startsWith("https://api.apillmfree.com/")) return null;
      if (u.startsWith("https://osacad-licence.19lmiw.workers.dev/") || u.startsWith("https://mgkjynftnixgozjgxdzg.supabase.co/functions/v1/licence")) return null; return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, new java.io.ByteArrayInputStream(new byte[0])); } });
    wv.addJavascriptInterface(new Object() {
      @JavascriptInterface public String save(String name, String text) {
        if (name == null || text == null || text.length() > 30000000) return "REJECTED";
        try { Saved r = saveBytes(FileNames.sanitize(name, "drawing.dxf"), text.getBytes(StandardCharsets.UTF_8)); lastSaved = r; lastSavedReq = FileNames.sanitize(name, "drawing.dxf");
          return "saved to " + (r.where.startsWith("/") ? r.where + "/" : r.where.endsWith("/") ? r.where : r.where + "/") + r.shownName;
        } catch (Exception e) { return "SAVE FAILED: " + e; } }
      /* 0.31.386: a big drawing is written in chunks. Handing 8.4 million characters to one bridge call is the shape
         that fails on a phone and passes on a stub, and any single-string limit is a ceiling that moves rather than
         disappears. The chunks land in a temp file in the cache, and saveEnd moves it to Downloads the same way save()
         always did, so the user sees one file and the same message. */
      private java.io.OutputStream chunkOut = null;
      private java.io.File chunkFile = null;
      private String chunkName = null;
      private long chunkBytes = 0;
      @JavascriptInterface public String saveBegin(String name) {
        if (name == null) return "REJECTED";
        try {
          chunkName = FileNames.sanitize(name, "drawing.dxf");
          chunkFile = new java.io.File(getCacheDir(), "chunk-" + System.currentTimeMillis() + ".part");
          chunkOut = new java.io.BufferedOutputStream(new java.io.FileOutputStream(chunkFile), 65536);
          chunkBytes = 0;
          return "ok";
        } catch (Exception e) { chunkOut = null; return "SAVE FAILED: " + e; }
      }
      @JavascriptInterface public String saveChunk(String part) {
        if (chunkOut == null || part == null) return "REJECTED";
        try { byte[] b = part.getBytes(StandardCharsets.UTF_8); chunkOut.write(b); chunkBytes += b.length; return "ok:" + chunkBytes; }
        catch (Exception e) { return "SAVE FAILED: " + e; }
      }
      @JavascriptInterface public String saveEnd() {
        if (chunkOut == null) return "REJECTED";
        try {
          chunkOut.flush(); chunkOut.close(); chunkOut = null;
          long len = chunkFile.length();
          if (len <= 0) { chunkFile.delete(); chunkFile = null; return "SAVE FAILED: empty"; }
          byte[] bytes = new byte[(int) len];
          java.io.FileInputStream in = new java.io.FileInputStream(chunkFile);
          int off = 0, n; while (off < bytes.length && (n = in.read(bytes, off, bytes.length - off)) > 0) off += n;
          in.close();
          Saved r = saveBytes(chunkName, bytes);
          lastSaved = r; lastSavedReq = chunkName;
          try { chunkFile.delete(); } catch (Exception e) { }
          chunkFile = null;
          return "saved to " + (r.where.startsWith("/") ? r.where + "/" : r.where.endsWith("/") ? r.where : r.where + "/") + r.shownName;
        } catch (Exception e) { chunkOut = null; return "SAVE FAILED: " + e; }
      }
      @JavascriptInterface public String saveAbort() {
        try { if (chunkOut != null) { chunkOut.close(); chunkOut = null; } } catch (Exception e) { }
        try { if (chunkFile != null) { chunkFile.delete(); chunkFile = null; } } catch (Exception e) { }
        chunkBytes = 0; return "ok";
      }
      @JavascriptInterface public String saveB64(String name, String b64) {
        if (name == null || b64 == null || b64.length() > 40000000) return "REJECTED";
        try { byte[] bytes; try { bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT); } catch (IllegalArgumentException iae) { return "SAVE FAILED: not base64"; }
          Saved r = saveBytes(FileNames.sanitize(name, "image.png"), bytes); lastSaved = r; lastSavedReq = FileNames.sanitize(name, "image.png");
          return "saved to " + (r.where.startsWith("/") ? r.where + "/" : r.where.endsWith("/") ? r.where : r.where + "/") + r.shownName;
        } catch (Exception e) { return "SAVE FAILED: " + e; } }
      @JavascriptInterface public String shareLast(String name) {
        final Saved r = lastSaved;
        if (r == null || r.uri == null || name == null || !FileNames.sanitize(name, "drawing.dxf").equals(r.shownName) && !FileNames.sanitize(name, "drawing.dxf").equals(lastSavedReq)) return "SHARE NOT AVAILABLE: no saved file to share";
        if (!"content".equals(r.uri.getScheme())) return "SHARE NOT AVAILABLE: needs Android 10 or newer";
        final Uri u = r.uri; final String ln = r.shownName != null ? r.shownName.toLowerCase(java.util.Locale.ROOT) : ""; final String mime = ln.endsWith(".pdf") ? "application/pdf" : ln.endsWith(".png") ? "image/png" : ln.endsWith(".csv") ? "text/csv" : ln.endsWith(".dxf") ? "application/dxf" : "application/octet-stream";
        runOnUiThread(() -> { try { Intent i = new Intent(Intent.ACTION_SEND); i.setType(mime); i.putExtra(Intent.EXTRA_STREAM, u); i.setClipData(android.content.ClipData.newRawUri("", u)); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); startActivity(Intent.createChooser(i, "OSACAD")); } catch (Exception e) { } });
        return "share sheet requested"; }
      /** RC57: lists the files THIS app saved (Android 10+: MediaStore Downloads rows the app owns; Android 7-9: the app's external files dir). One line per file: name TAB bytes TAB date-millis TAB folder. */
      @JavascriptInterface public String listSaved() {
        try { StringBuilder sb = new StringBuilder(); int n = 0;
          if (Build.VERSION.SDK_INT >= 29) { try (Cursor c = getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, new String[]{MediaStore.Downloads.DISPLAY_NAME, MediaStore.Downloads.SIZE, MediaStore.Downloads.DATE_ADDED, MediaStore.Downloads.RELATIVE_PATH}, MediaStore.Downloads.OWNER_PACKAGE_NAME + "=?", new String[]{getPackageName()}, MediaStore.Downloads.DATE_ADDED + " DESC")) { while (c != null && c.moveToNext() && n < 300) { String nm = c.getString(0); if (nm == null) continue; sb.append(nm.replace('\t', ' ').replace('\n', ' ')).append('\t').append(c.getLong(1)).append('\t').append(c.getLong(2) * 1000L).append('\t').append(String.valueOf(c.getString(3))).append('\n'); n++; } } }
          else { File d = getExternalFilesDir(null); File[] fs = d == null ? null : d.listFiles(); if (fs != null) { Arrays.sort(fs, (x, y) -> Long.compare(y.lastModified(), x.lastModified())); for (File f : fs) { if (!f.isFile() || n >= 300) continue; sb.append(f.getName().replace('\t', ' ').replace('\n', ' ')).append('\t').append(f.length()).append('\t').append(f.lastModified()).append('\t').append(d.getAbsolutePath()).append('\n'); n++; } } }
          return "OK\n" + sb;
        } catch (Exception e) { return "LIST FAILED: " + e; } }
      /** RC57: open or share one saved file by name (Android 10+, newest row with that name among this app's files). mode is "view" or "send". */
      @JavascriptInterface public String useSaved(String name, String mode) {
        if (name == null || mode == null) return "NOT AVAILABLE";
        if (Build.VERSION.SDK_INT < 29) return "NOT AVAILABLE: needs Android 10 or newer";
        try { Uri found = null; String ln = name.toLowerCase(java.util.Locale.ROOT);
          try (Cursor c = getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, new String[]{MediaStore.Downloads._ID}, MediaStore.Downloads.DISPLAY_NAME + "=? AND " + MediaStore.Downloads.OWNER_PACKAGE_NAME + "=?", new String[]{name, getPackageName()}, MediaStore.Downloads.DATE_ADDED + " DESC")) { if (c != null && c.moveToFirst()) found = android.content.ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, c.getLong(0)); }
          if (found == null) return "NOT FOUND";
          final Uri u = found; final boolean send = "send".equals(mode); final String mime = ln.endsWith(".pdf") ? "application/pdf" : ln.endsWith(".png") ? "image/png" : ln.endsWith(".csv") ? "text/csv" : ln.endsWith(".dxf") ? "application/dxf" : "application/octet-stream";
          runOnUiThread(() -> { try { Intent i; if (send) { i = new Intent(Intent.ACTION_SEND); i.setType(mime); i.putExtra(Intent.EXTRA_STREAM, u); } else { i = new Intent(Intent.ACTION_VIEW); i.setDataAndType(u, mime); } i.setClipData(android.content.ClipData.newRawUri("", u)); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); startActivity(send ? Intent.createChooser(i, "OSACAD") : i); } catch (Exception e) { } });
          return send ? "share sheet requested" : "open requested";
        } catch (Exception e) { return "FAILED: " + e; } }
      /* 0.31.527 (measured on his phone, 20/12): the update button did nothing because the page asked the bridge for
         openUrl, the bridge never had that method, and the WebView swallows window.open - so the tap ended in silence.
         The page keeps its rule from 0.31.443 (it does not install anything itself); it hands the one download address to
         Android, which opens it in the browser and lets the system installer finish. Only the licence host is accepted. */
      @JavascriptInterface public String openUrl(String url) {
        try {
          if (url == null || !url.startsWith("https://osacad-licence.19lmiw.workers.dev/")) return "blocked";
          Intent i = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url));
          i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
          startActivity(i);
          return "ok";
        } catch (Throwable e) { return "error:" + e.getClass().getSimpleName(); }
      }
      @JavascriptInterface public String edition() { return BuildConfig.EDITION; }
      @JavascriptInterface public String versionName() { return BuildConfig.VERSION_NAME; }
      /* 0.31.335 (parent's instruction): the in-app updater. The page fetches the manifest, compares, and only calls
         this when the published versionCode is higher. Everything that decides whether an APK is safe to install
         happens here, in Java: the download, the SHA-256 of the bytes actually received, and the comparison with
         the manifest. A mismatch deletes the file and reports it; nothing is installed and nothing is retried. */
      @JavascriptInterface public int versionCode() { return BuildConfig.VERSION_CODE; }
      @JavascriptInterface public String updateInstall(String url, String sha256, String name) {
        if (url == null || !url.startsWith("https://")) return "bad-url";
        if (sha256 == null || sha256.length() != 64) return "bad-hash";
        File out = new File(getCacheDir(), "update.apk");
        try {
          java.net.URLConnection c = new java.net.URL(url).openConnection();
          c.setConnectTimeout(15000); c.setReadTimeout(60000);
          c.setRequestProperty("Accept", "application/octet-stream");
          java.io.InputStream in = c.getInputStream();
          java.io.OutputStream os = new java.io.FileOutputStream(out);
          java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
          byte[] buf = new byte[65536]; int n; long total = 0;
          try { while ((n = in.read(buf)) > 0) { os.write(buf, 0, n); md.update(buf, 0, n); total += n; } }
          finally { try { in.close(); } catch (Throwable t) { } try { os.close(); } catch (Throwable t) { } }
          StringBuilder sb = new StringBuilder(); for (byte b : md.digest()) sb.append(String.format("%02x", b));
          String got = sb.toString();
          if (!got.equalsIgnoreCase(sha256)) { out.delete(); return "hash-mismatch:" + got; }
          if (total <= 0) { out.delete(); return "empty"; }
          /* the file is what the manifest says it is; now Android's own installer decides the rest */
          if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            runOnUiThread(() -> { try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, android.net.Uri.parse("package:" + getPackageName()))); } catch (Throwable t) { } });
            return "need-permission";
          }
          runOnUiThread(() -> installApk(out));
          return "installing";
        } catch (Throwable e) { try { out.delete(); } catch (Throwable t) { } return "net-error:" + e.getClass().getSimpleName(); }
      }
      /* 0.31.418 (his ask: the update comes down from inside the app): the same download and the same hash check as
         updateInstall, but on a background thread that reports how many bytes have arrived, so the page can draw a line
         that follows the file instead of a dead button for the whole download. */
      volatile long updGot = 0, updTotal = 0; volatile String updState = "idle", updMsg = "";
      @JavascriptInterface public String updateStart(String url, String sha256, String name) {
        if (url == null || !url.startsWith("https://")) return "bad-url";
        if (sha256 == null || sha256.length() != 64) return "bad-hash";
        /* only a download in flight refuses a second one: a finished attempt that ended at the permission screen or at the
           installer must not leave the button dead for the rest of the session */
        if ("downloading".equals(updState)) return "busy";
        final String U = url, H = sha256;
        updGot = 0; updTotal = 0; updMsg = ""; updState = "downloading"; installState = ""; installMsg = "";
        new Thread(() -> {
          File out = new File(getCacheDir(), "update.apk");
          try {
            java.net.URLConnection c = new java.net.URL(U).openConnection();
            c.setConnectTimeout(15000); c.setReadTimeout(60000);
            c.setRequestProperty("Accept", "application/octet-stream");
            try { updTotal = Math.max(0, c.getContentLengthLong()); } catch (Throwable t) { updTotal = 0; }
            java.io.InputStream in = c.getInputStream();
            java.io.OutputStream os = new java.io.FileOutputStream(out);
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[65536]; int n; long total = 0;
            try { while ((n = in.read(buf)) > 0) { os.write(buf, 0, n); md.update(buf, 0, n); total += n; updGot = total; } }
            finally { try { in.close(); } catch (Throwable t) { } try { os.close(); } catch (Throwable t) { } }
            StringBuilder sb = new StringBuilder(); for (byte b : md.digest()) sb.append(String.format("%02x", b));
            String got = sb.toString();
            if (!got.equalsIgnoreCase(H)) { out.delete(); updState = "error"; updMsg = "hash-mismatch"; return; }
            if (total <= 0) { out.delete(); updState = "error"; updMsg = "empty"; return; }
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
              runOnUiThread(() -> { try { startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, android.net.Uri.parse("package:" + getPackageName()))); } catch (Throwable t) { } });
              updState = "need-permission"; return;
            }
            updState = "installing";
            runOnUiThread(() -> installApk(out));
          } catch (Throwable e) { try { out.delete(); } catch (Throwable t) { } updState = "error"; updMsg = "net-error"; }
        }).start();
        return "started";
      }
      @JavascriptInterface public String updateProgress() {
        /* the installer owns the last step: its own state wins over the download's, so the page can say what happened */
        if (installState != null && installState.length() > 0) return updGot + "|" + updTotal + "|" + installState + "|" + (installMsg == null ? "" : installMsg);
        return updGot + "|" + updTotal + "|" + updState + "|" + updMsg; }
      @JavascriptInterface public String updateHashOfLast() { try { File out = new File(getCacheDir(), "update.apk"); if (!out.exists()) return ""; java.io.InputStream in = new java.io.FileInputStream(out); java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256"); byte[] buf = new byte[65536]; int n; while ((n = in.read(buf)) > 0) md.update(buf, 0, n); in.close(); StringBuilder sb = new StringBuilder(); for (byte b : md.digest()) sb.append(String.format("%02x", b)); return sb.toString(); } catch (Throwable e) { return ""; } }
      /* 0.31.298 (his request 2026-12-16): a startup chime of our own. It ships as assets/splash.wav - nothing is
         synthesised at runtime - and it is played by the bridge when the page boots. Silent/vibrate mode is respected
         (no sound there at all) and the settings toggle stores a mute flag in this device's prefs. */
      android.media.MediaPlayer splashMp;
      @JavascriptInterface public String splashMute() { try { return getSharedPreferences("ui", MODE_PRIVATE).getBoolean("splash_mute", false) ? "1" : "0"; } catch (Throwable t) { return "0"; } }
      @JavascriptInterface public void setSplashMute(String v) { try { getSharedPreferences("ui", MODE_PRIVATE).edit().putBoolean("splash_mute", "1".equals(v)).apply(); } catch (Throwable t) { } }
      /* 0.31.300: a touch on the splash ends it, so the chime stops with it instead of playing to a finished screen. */
      @JavascriptInterface public void stopSplash() { try { runOnUiThread(() -> { if (splashMp != null) { try { if (splashMp.isPlaying()) splashMp.stop(); } catch (Throwable t) { } try { splashMp.release(); } catch (Throwable t) { } splashMp = null; } }); } catch (Throwable t) { } }
      /* 0.31.302 (his decision 2026-12-17): the splash lasts as long as the chime, read from the asset itself,
         so replacing assets/splash.wav changes the splash with no code change. 0 when the file is missing. */
      @JavascriptInterface public long splashSoundMs() { return audioDurationMs("splash.wav"); }
      @JavascriptInterface public long audioDurationMs(String assetName) {
        android.media.MediaPlayer mp = null; android.content.res.AssetFileDescriptor afd = null;
        try {
          String n = sanitizeAssetName(assetName); if (n == null) return 0L;
          afd = getAssets().openFd(n);
          mp = new android.media.MediaPlayer();
          mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
          mp.prepare();
          int d = mp.getDuration();
          return d > 0 ? (long) d : 0L;
        } catch (Throwable t) { return 0L; }
        finally {
          if (mp != null) { try { mp.release(); } catch (Throwable x) { } }
          if (afd != null) { try { afd.close(); } catch (Throwable x) { } }
        }
      }
      /** an asset name from the page is untrusted: no absolute path, no "..", plain characters only. */
      static String sanitizeAssetName(String n) {
        if (n == null) return null;
        String s = n.trim();
        if (s.isEmpty() || s.length() > 120) return null;
        if (s.startsWith("/") || s.contains("..") || s.contains("\\")) return null;
        if (!s.matches("[A-Za-z0-9._/-]+")) return null;
        return s;
      }
      @JavascriptInterface public String playSplash() {
        try {
          if (getSharedPreferences("ui", MODE_PRIVATE).getBoolean("splash_mute", false)) return "muted";
          android.media.AudioManager am = (android.media.AudioManager) getSystemService(AUDIO_SERVICE);
          if (am != null && am.getRingerMode() != android.media.AudioManager.RINGER_MODE_NORMAL) return "silent";
          runOnUiThread(() -> {
            try {
              if (splashMp != null) { try { splashMp.release(); } catch (Throwable t) { } splashMp = null; }
              android.media.MediaPlayer mp = new android.media.MediaPlayer();
              android.content.res.AssetFileDescriptor afd = getAssets().openFd("splash.wav");
              mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength()); afd.close();
              mp.setAudioAttributes(new android.media.AudioAttributes.Builder()
                .setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
              mp.setOnCompletionListener(x -> { try { x.release(); } catch (Throwable t) { } if (splashMp == x) splashMp = null; });
              mp.prepare(); mp.start(); splashMp = mp;
            } catch (Throwable t) { }
          });
          return "ok";
        } catch (Throwable t) { return "err:" + t.getClass().getSimpleName(); }
      } /* RC72i: About shows the build version */
      /* RC72j: the licence record lives encrypted with a key that never leaves the Android Keystore. */
      @JavascriptInterface public String licRead() { try { String v = getSharedPreferences("lic", MODE_PRIVATE).getString("rec", null); if (v == null) return ""; return licDec(v); } catch (Throwable t) { return ""; } }
      @JavascriptInterface public void licWrite(String json) { try { String v = licEnc(json == null ? "" : json); getSharedPreferences("lic", MODE_PRIVATE).edit().putString("rec", v).apply(); } catch (Throwable t) { } }
      @JavascriptInterface public String deviceId() { try { String a = android.provider.Settings.Secure.getString(getContentResolver(), android.provider.Settings.Secure.ANDROID_ID); if (a == null || a.length() < 6) a = "unknown"; return "A" + a.toUpperCase(); } catch (Throwable t) { return "unknown"; } }
      /* 0.31.190: the signature check runs in EVERY edition, not only trial and fast. Before this a repackaged
         APK signed with another key answered "1" (intact) in full, trades, simple and lite, so the licence gate
         trusted it. The expected certificate is the release key's SHA-256, the same one sign_release.sh uses;
         an edited page is refused separately and earlier by the CADHASH check in onCreate. */
      @JavascriptInterface public String trialIntegrity() { try { android.content.pm.Signature[] sg; if (Build.VERSION.SDK_INT >= 28) { android.content.pm.SigningInfo si = getPackageManager().getPackageInfo(getPackageName(), android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES).signingInfo; if (si == null || si.hasMultipleSigners()) return "0"; sg = si.getApkContentsSigners(); } else { sg = getPackageManager().getPackageInfo(getPackageName(), android.content.pm.PackageManager.GET_SIGNATURES).signatures; } if (sg == null || sg.length != 1) return "0"; byte[] h = java.security.MessageDigest.getInstance("SHA-256").digest(sg[0].toByteArray()); StringBuilder sb = new StringBuilder(); for (byte x : h) sb.append(String.format("%02x", x)); return "633a7bb2ebe7ba7b38fa77c1e6108bad40f093193466a1f65e86aff6f52e450f".equals(sb.toString()) ? "1" : "0"; } catch (Throwable e) { return "0"; } }
      @JavascriptInterface public void trialSync() { if (!"trial".equals(BuildConfig.EDITION) && !"fast".equals(BuildConfig.EDITION)) return; new Thread(() -> { long t = NetTime.get(); if (t > 0) runOnUiThread(() -> { try { wv.evaluateJavascript("window.__trialNet&&window.__trialNet(" + t + ")", null); } catch (Throwable e) { } }); }).start(); }
      @JavascriptInterface public void openTraining(String u) { if (!"https://www.youtube.com/playlist?list=PLOeMwTQI7w0E".equals(u)) return; runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Throwable e) { } }); }
      @JavascriptInterface public void openOrder(String u) { if ((!"trial".equals(BuildConfig.EDITION) && !"fast".equals(BuildConfig.EDITION)) || u == null || !u.matches("https://wa\\.me/[0-9]{8,15}(\\?text=[A-Za-z0-9%._~-]{0,900})?")) return; runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Throwable e) { } }); }
      /* 0.31.291: the activation contact line. Only a wa.me number or a tel: number may leave the page - nothing else -
         so the page can never fire an arbitrary intent. */
      @JavascriptInterface public void openLink(String u) {
        if (u == null || u.length() > 80) return;
        if (!(u.matches("https://wa\\.me/[0-9]{8,15}") || u.matches("tel:\\+[0-9]{8,15}"))) return;
        runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Throwable e) { } });
      }
      /* RC72m: the activation window opens the licence bot. The destination is an exact constant here and the method
         takes no URL from the page, so the page can never point it elsewhere. The purchase route is left exactly as it
         was (openOrder, unchanged); no phone number is added to the Java layer. */
      @JavascriptInterface public void openBot() { runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://t.me/OSACAD_licence_bot"))); } catch (Throwable e) { } }); }
      @JavascriptInterface public String takeIncoming() { String s = MainActivity.this.incomingJson; MainActivity.this.incomingJson = null; return s == null ? "" : s; }
      @JavascriptInterface public String voiceStart() { try { return MainActivity.this.voiceStart(); } catch (Throwable t) { return "err:" + t.getClass().getSimpleName(); } }
      @JavascriptInterface public String voiceSave(String id) { try { return MainActivity.this.voiceSave(id); } catch (Throwable t) { return "err:" + t.getClass().getSimpleName(); } }
      @JavascriptInterface public String voiceInfo() { try { return MainActivity.this.voiceInfo(); } catch (Throwable t) { return "0:0"; } }
      @JavascriptInterface public void voiceCancel() { try { MainActivity.this.voiceCancel(); } catch (Throwable t) { } }
      @JavascriptInterface public String voiceB64(String id) { try { return MainActivity.this.voiceB64(id); } catch (Throwable t) { return ""; } }
      @JavascriptInterface public String voiceDelete(String id) { try { return MainActivity.this.voiceDelete(id); } catch (Throwable t) { return "err:" + t.getClass().getSimpleName(); } }
      @JavascriptInterface public String photoSave(String id, String b64) { try { return MainActivity.this.photoSave(id, b64); } catch (Throwable t) { return "err:" + t.getClass().getSimpleName(); } }
      @JavascriptInterface public String photoB64(String id) { try { return MainActivity.this.photoB64(id); } catch (Throwable t) { return ""; } }
      @JavascriptInterface public String photoDelete(String id) { try { return MainActivity.this.photoDelete(id); } catch (Throwable t) { return "err:" + t.getClass().getSimpleName(); } }
      @JavascriptInterface public String voicePut(String id, String b64) { try { return MainActivity.this.voicePut(id, b64); } catch (Throwable t) { return "err:" + t.getClass().getSimpleName(); } }
      @JavascriptInterface public String selfTest() { try { return MainActivity.this.selfTest(); } catch (Throwable t) { return "FAIL self-test crashed: " + t; } }
      /* 0.31.251 (the parent's decision, 2026-12-16): the licence call leaves the WebView. A file:// page has a null
         Origin and a hosted service refuses a null origin in CORS, so opening file-URL access would widen the WebView and still
         come back refused. The request is made here instead - no CORS outside the WebView at all - and the answer is
         handed back to the page. Only the one licence host is ever contacted; anything else answers status 0. */
      @JavascriptInterface public void licenceFetch(final String id, final String method, final String url, final String body) { licDo(id, method, url, body, null); }
      /* 0.31.289: the poll GET and the ack POST need x-request-secret / x-request-device. The old bridge dropped every
         header, so the worker answered 404 not_found to a request it had just created itself. */
      @JavascriptInterface public void licenceFetchH(final String id, final String method, final String url, final String body, final String headersJson) { licDo(id, method, url, body, headersJson); }
      private void licDo(final String id, final String method, final String url, final String body, final String headersJson) {
        if (id == null || url == null || id.length() > 40) return;
        /* 0.31.286: one licence host only - the owner's worker. The netlify and supabase hosts are removed here too, so
           no build of this app can reach a server that does not hold its requests. */
        if (!url.startsWith("https://osacad-licence.19lmiw.workers.dev/")) { licReply(id, 0, ""); return; }
        new Thread(() -> {
          int code = 0; String text = ""; java.net.HttpURLConnection c = null;
          try {
            c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
            c.setConnectTimeout(9000); c.setReadTimeout(9000); c.setUseCaches(false);
            c.setRequestMethod("POST".equalsIgnoreCase(method) ? "POST" : "GET");
            c.setRequestProperty("accept", "application/json");
            /* the page's own headers, minus the two the connection sets itself */
            if (headersJson != null && headersJson.length() > 2 && headersJson.length() < 2000) {
              try {
                org.json.JSONObject hj = new org.json.JSONObject(headersJson);
                java.util.Iterator<String> hk = hj.keys();
                while (hk.hasNext()) {
                  String k = hk.next();
                  if (k == null || k.length() < 1 || k.length() > 60) continue;
                  if ("content-type".equalsIgnoreCase(k) || "content-length".equalsIgnoreCase(k) || "accept".equalsIgnoreCase(k)) continue;
                  String v = hj.optString(k, "");
                  if (v != null && v.length() < 400) c.setRequestProperty(k, v);
                }
              } catch (Throwable t2) { }
            }
            if ("POST".equalsIgnoreCase(method)) {
              byte[] b = (body == null || body.length() == 0 ? "{}" : body).getBytes(java.nio.charset.StandardCharsets.UTF_8);
              c.setDoOutput(true); c.setRequestProperty("content-type", "application/json"); c.setFixedLengthStreamingMode(b.length);
              try (java.io.OutputStream o = c.getOutputStream()) { o.write(b); }
            }
            code = c.getResponseCode();
            java.io.InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) { try (java.io.InputStream i2 = in; java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream()) { byte[] buf = new byte[8192]; int n; while ((n = i2.read(buf)) > 0) { bo.write(buf, 0, n); if (bo.size() > 200000) break; } text = bo.toString("UTF-8"); } }
          } catch (Throwable t) { code = 0; text = ""; } finally { if (c != null) try { c.disconnect(); } catch (Throwable t) { } }
          licReply(id, code, text);
        }).start();
      }
    }, "AndroidBridge");
    wv.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> c, FileChooserParams p) { if (cb != null) cb.onReceiveValue(null); cb = c; Intent i = new Intent(Intent.ACTION_GET_CONTENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*");
        /* RC176: the DXF version converter can take several files at once (batch). The page asks for multiple only
           on its own input; every other picker keeps the single-file behaviour it had. */
        try { if (p != null && p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true); } catch (Throwable t) { }
        startActivityForResult(Intent.createChooser(i, "DXF"), 1); return true; }
      @Override public boolean onJsConfirm(WebView w, String u, String m, final JsResult r) { new AlertDialog.Builder(MainActivity.this).setMessage(m).setPositiveButton(android.R.string.ok, (d, x) -> r.confirm()).setNegativeButton(android.R.string.cancel, (d, x) -> r.cancel()).setOnCancelListener(d -> r.cancel()).show(); return true; } });
    /* RC72k: the packaged page must be the one this build shipped. The expected hash is baked in at
       build time (BuildConfig.CADHASH); a repackaged APK with an edited page is refused here. */
    String pageHash = cadAssetHash();
    if (BuildConfig.CADHASH != null && BuildConfig.CADHASH.length() == 64 && !BuildConfig.CADHASH.equals(pageHash)) {
      android.widget.TextView tv = new android.widget.TextView(this);
      tv.setText("This copy of the app has been modified. Install the original app.\n\nهذه النسخة من التطبيق متعدّلة. ثبّت النسخة الأصلية.");
      tv.setTextSize(17); tv.setPadding(48, 120, 48, 48); setContentView(tv); return;
    }
    wv.loadUrl("file:///android_asset/cad.html");
  }
  /** Back first closes an open screen, menu or running tool inside the app; only when nothing is open does it leave the app. */
  @Override public void onBackPressed() { wv.evaluateJavascript("(function(){try{return window.__back?window.__back():false}catch(e){return false}})()", v -> { if (!"true".equals(v)) MainActivity.super.onBackPressed(); }); }
  @Override protected void onActivityResult(int rq, int rs, Intent d) {
    if (rq == 1 && cb != null) {
      /* RC176: several picked files arrive in the clip data; one picked file still arrives as data. */
      Uri[] picked = null;
      if (rs == RESULT_OK && d != null) {
        android.content.ClipData cd = d.getClipData();
        if (cd != null && cd.getItemCount() > 0) { picked = new Uri[cd.getItemCount()]; for (int k = 0; k < picked.length; k++) picked[k] = cd.getItemAt(k).getUri(); }
        else if (d.getData() != null) picked = new Uri[]{d.getData()};
      }
      cb.onReceiveValue(picked);
      cb = null;
    }
  }

  /* RC72k: SHA-256 of the packaged page, streamed so a large page does not sit in memory. */
  private void licReply(String id, int code, String text) {
    final String js = "window.__licNative&&window.__licNative(" + org.json.JSONObject.quote(id) + "," + code + "," + org.json.JSONObject.quote(text == null ? "" : text) + ")";
    runOnUiThread(() -> { try { wv.evaluateJavascript(js, null); } catch (Throwable t) { } });
  }

  private String cadAssetHash() { java.io.InputStream in = null; try { in = getAssets().open("cad.html"); java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256"); byte[] buf = new byte[16384]; int n; while ((n = in.read(buf)) > 0) md.update(buf, 0, n); StringBuilder sb = new StringBuilder(); for (byte x : md.digest()) sb.append(String.format("%02x", x)); return sb.toString(); } catch (Throwable t) { return ""; } finally { try { if (in != null) in.close(); } catch (Throwable t) { } } }

  /* RC72j: AES/GCM with an Android Keystore key (never exported, no user auth so it works on first run). */
  private static final String KS_ALIAS = "osacad_lic_key";
  private javax.crypto.SecretKey licKey() throws Exception {
    java.security.KeyStore ks = java.security.KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
    if (!ks.containsAlias(KS_ALIAS)) {
      javax.crypto.KeyGenerator kg = javax.crypto.KeyGenerator.getInstance("AES", "AndroidKeyStore");
      kg.init(new android.security.keystore.KeyGenParameterSpec.Builder(KS_ALIAS, android.security.keystore.KeyProperties.PURPOSE_ENCRYPT | android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(android.security.keystore.KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(android.security.keystore.KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256).build());
      kg.generateKey();
    }
    return (javax.crypto.SecretKey) ks.getKey(KS_ALIAS, null);
  }
  private String licEnc(String plain) throws Exception {
    javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
    c.init(javax.crypto.Cipher.ENCRYPT_MODE, licKey());
    byte[] iv = c.getIV(), ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
    byte[] out = new byte[iv.length + ct.length];
    System.arraycopy(iv, 0, out, 0, iv.length); System.arraycopy(ct, 0, out, iv.length, ct.length);
    return android.util.Base64.encodeToString(out, android.util.Base64.NO_WRAP);
  }
  private String licDec(String b64) throws Exception {
    byte[] all = android.util.Base64.decode(b64, android.util.Base64.NO_WRAP);
    byte[] iv = Arrays.copyOfRange(all, 0, 12), ct = Arrays.copyOfRange(all, 12, all.length);
    javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
    c.init(javax.crypto.Cipher.DECRYPT_MODE, licKey(), new javax.crypto.spec.GCMParameterSpec(128, iv));
    return new String(c.doFinal(ct), StandardCharsets.UTF_8);
  }
}
