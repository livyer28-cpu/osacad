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
  static final int ERR_CRITICAL = 128;
  byte[] pendingDwg; String pendingDwgInfo;
  static byte[] readAll(File f) throws IOException { try (FileInputStream in = new FileInputStream(f); ByteArrayOutputStream bo = new ByteArrayOutputStream()) { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) bo.write(b, 0, n); return bo.toByteArray(); } }
  static void writeAll(File f, byte[] d) throws IOException { try (FileOutputStream o = new FileOutputStream(f)) { o.write(d); } }
  /** Strict UTF-8 first (DXF from R2007 and later); otherwise the code page named by $DWGCODEPAGE (ANSI_125x). Unknown code page: null (refuse, caller falls back). */
  static String decodeDxf(byte[] b) {
    try { return java.nio.charset.StandardCharsets.UTF_8.newDecoder().onMalformedInput(java.nio.charset.CodingErrorAction.REPORT).onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(b)).toString(); } catch (java.nio.charset.CharacterCodingException e) { }
    String head = new String(b, 0, Math.min(b.length, 4000), java.nio.charset.StandardCharsets.ISO_8859_1); java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\$DWGCODEPAGE\\s+3\\s+ANSI_(\\d{3,4})").matcher(head);
    if (!m.find()) return null; String cs = "windows-" + m.group(1);
    try { if (!java.nio.charset.Charset.isSupported(cs)) return null; return new String(b, java.nio.charset.Charset.forName(cs)); } catch (Exception e) { return null; }
  }
  static org.json.JSONArray msgLines(File f, int[] total) {
    org.json.JSONArray a = new org.json.JSONArray(); total[0] = 0;
    try { for (String l : new String(readAll(f), java.nio.charset.StandardCharsets.UTF_8).split("\n")) { if (l.startsWith("ERROR") || l.startsWith("Warning")) { total[0]++; if (a.length() < 6) a.put(l.length() > 160 ? l.substring(0, 160) : l); } } } catch (IOException e) { }
    return a;
  }
  private final Object dwgLock = new Object();
  /** RC58: converter runs in the :dwg process with a time limit. Codes: -104 timed out (process killed), -105 converter process died, -106 could not start it. */
  static final long CONV_TIMEOUT_MS = 90000L;
  private final Object convLock = new Object();
  int convIso(int op, String in, String out, String msgs) {
    synchronized (convLock) {
      final java.util.concurrent.CountDownLatch bound = new java.util.concurrent.CountDownLatch(1), done = new java.util.concurrent.CountDownLatch(1), hello = new java.util.concurrent.CountDownLatch(1);
      final int[] res = {-105}; final int[] pid = {0}; final android.os.Messenger[] svc = {null}; final boolean[] died = {false};
      android.os.HandlerThread rt = new android.os.HandlerThread("dwgreply"); rt.start();
      final android.os.Messenger reply = new android.os.Messenger(new android.os.Handler(rt.getLooper()) { @Override public void handleMessage(android.os.Message m) { if (m.arg2 != 0) pid[0] = m.arg2; if (m.what == 0) hello.countDown(); else { res[0] = m.arg1; done.countDown(); } } });
      android.content.ServiceConnection sc = new android.content.ServiceConnection() {
        public void onServiceConnected(android.content.ComponentName n, android.os.IBinder b) { svc[0] = new android.os.Messenger(b); bound.countDown(); }
        public void onServiceDisconnected(android.content.ComponentName n) { died[0] = true; done.countDown(); hello.countDown(); } };
      boolean started = false;
      try {
        started = bindService(new android.content.Intent(this, DwgService.class), sc, BIND_AUTO_CREATE);
        if (!started || !bound.await(10, java.util.concurrent.TimeUnit.SECONDS)) return -106;
        android.os.Message h = android.os.Message.obtain(null, 0); h.replyTo = reply; svc[0].send(h); hello.await(5, java.util.concurrent.TimeUnit.SECONDS);
        android.os.Message m = android.os.Message.obtain(null, op); android.os.Bundle bd = new android.os.Bundle(); bd.putString("in", in); bd.putString("out", out); bd.putString("msgs", msgs); m.setData(bd); m.replyTo = reply; svc[0].send(m);
        if (done.await(CONV_TIMEOUT_MS, java.util.concurrent.TimeUnit.MILLISECONDS)) return died[0] ? -105 : res[0];
        if (pid[0] != 0) android.os.Process.killProcess(pid[0]);
        return -104;
      } catch (InterruptedException e) { if (pid[0] != 0) android.os.Process.killProcess(pid[0]); return -104; }
      catch (Throwable t) { return -106; }
      finally { try { unbindService(sc); } catch (Throwable t) { } rt.quit(); }
    }
  }
  String nativeDwgToDxf(String b64) { synchronized (dwgLock) {
    org.json.JSONObject j = new org.json.JSONObject(); File in = null, out = null, mg = null;
    try {
      if (!NativeDwg.OK) { j.put("err", -100).put("why", "native library not loaded"); return j.toString(); }
      if (b64 == null || b64.length() > 2100000) { j.put("err", -100).put("why", "file too large for the native route"); return j.toString(); }
      File dir = getCacheDir(); in = File.createTempFile("osan", ".dwg", dir); out = new File(dir, in.getName() + ".dxf"); mg = new File(dir, in.getName() + ".msg");
      writeAll(in, android.util.Base64.decode(b64, android.util.Base64.DEFAULT));
      int e = convIso(1, in.getPath(), out.getPath(), mg.getPath()); int[] tot = new int[1]; org.json.JSONArray ml = msgLines(mg, tot);
      j.put("err", e).put("msgs", ml).put("nmsgs", tot[0]);
      if (e == -104 || e == -105 || e == -106) { j.put("why", e == -104 ? "converter timed out after 90 s on this file and was stopped" : e == -105 ? "converter stopped unexpectedly on this file" : "converter could not be started"); return j.toString(); }
      if (e < ERR_CRITICAL && out.exists()) { String d = decodeDxf(readAll(out)); if (d == null) j.put("err", -102).put("why", "unsupported text code page"); else j.put("dxf", d); }
      return j.toString();
    } catch (Throwable t) { try { return new org.json.JSONObject().put("err", -103).put("why", String.valueOf(t)).toString(); } catch (Exception x) { return "{\"err\":-103}"; } }
    finally { if (in != null) in.delete(); if (out != null) out.delete(); if (mg != null) mg.delete(); }
  } }
  /** Writes a NEW r2000 DWG from DXF text and reads it back to DXF. The bytes stay here (pendingDwg) until the page has checked the read-back and asks to commit. */
  String nativeDwgWrite(String dxf) { synchronized (dwgLock) {
    org.json.JSONObject j = new org.json.JSONObject(); File a = null, o = null, m1 = null, bk = null, m2 = null; pendingDwg = null;
    try {
      if (!NativeDwg.OK) { j.put("werr", -100).put("why", "native library not loaded"); return j.toString(); }
      if (dxf == null || dxf.length() > 8000000) { j.put("werr", -100).put("why", "drawing too large for the native route"); return j.toString(); }
      File dir = getCacheDir(); a = File.createTempFile("osaw", ".dxf", dir); String base = a.getName(); o = new File(dir, base + ".dwg"); m1 = new File(dir, base + ".m1"); bk = new File(dir, base + ".bk.dxf"); m2 = new File(dir, base + ".m2");
      writeAll(a, dxf.getBytes(StandardCharsets.UTF_8));
      int we = convIso(2, a.getPath(), o.getPath(), m1.getPath()); int[] t1 = new int[1]; j.put("werr", we).put("wmsgs", msgLines(m1, t1)).put("wn", t1[0]);
      if (we >= ERR_CRITICAL || !o.exists()) return j.toString();
      byte[] dwg = readAll(o);
      int re = convIso(1, o.getPath(), bk.getPath(), m2.getPath()); int[] t2 = new int[1]; j.put("rerr", re).put("rmsgs", msgLines(m2, t2)).put("rn", t2[0]);
      if (re < ERR_CRITICAL && bk.exists()) { String d = decodeDxf(readAll(bk)); if (d == null) j.put("rerr", -102); else j.put("back", d); }
      pendingDwg = dwg; j.put("bytes", dwg.length);
      return j.toString();
    } catch (Throwable t) { try { return new org.json.JSONObject().put("werr", -103).put("why", String.valueOf(t)).toString(); } catch (Exception x) { return "{\"werr\":-103}"; } }
    finally { for (File f : new File[]{a, o, m1, bk, m2}) if (f != null) f.delete(); }
  } }
  /** Saves the pending DWG as a new file. Never replaces an existing file: Android 10+ renames on a clash, older versions get a numbered name here. */
  String nativeDwgCommit(String name) {
    byte[] d = pendingDwg; if (d == null) return "NOPENDING"; pendingDwg = null;
    try {
      String n = FileNames.sanitize(name, "drawing.dwg"); if (!n.toLowerCase(java.util.Locale.ROOT).endsWith(".dwg")) n = n + ".dwg";
      if (Build.VERSION.SDK_INT < 29) { File dir = getExternalFilesDir(null); String stem = n.substring(0, n.length() - 4); int k = 1; while (new File(dir, n).exists()) { k++; n = stem + "_" + k + ".dwg"; } }
      Saved r = saveBytes(n, d); lastSaved = r; lastSavedReq = n;
      return "saved to " + (r.where.startsWith("/") ? r.where + "/" : r.where.endsWith("/") ? r.where : r.where + "/") + r.shownName;
    } catch (Exception e) { return "SAVE FAILED: " + e; }
  }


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
  void readIncoming(Intent it) {
    if (it == null) return; String act = it.getAction(); Uri u = null;
    if (Intent.ACTION_VIEW.equals(act)) u = it.getData(); else if (Intent.ACTION_SEND.equals(act)) u = (Uri) it.getParcelableExtra(Intent.EXTRA_STREAM);
    if (u == null) return;
    try {
      String name = null; long size = -1;
      try (Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME, android.provider.OpenableColumns.SIZE}, null, null, null)) { if (c != null && c.moveToFirst()) { name = c.getString(0); if (!c.isNull(1)) size = c.getLong(1); } }
      if (name == null) name = u.getLastPathSegment(); if (name == null) name = "drawing";
      if (size > 20000000L) { incomingJson = new org.json.JSONObject().put("err", "big").toString(); return; }
      byte[] d; try (InputStream in = getContentResolver().openInputStream(u); ByteArrayOutputStream bo = new ByteArrayOutputStream()) { if (in == null) throw new IOException("no input stream"); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) { bo.write(b, 0, n); if (bo.size() > 20000000) { incomingJson = new org.json.JSONObject().put("err", "big").toString(); return; } } d = bo.toByteArray(); }
      incomingJson = new org.json.JSONObject().put("name", name).put("b64", android.util.Base64.encodeToString(d, android.util.Base64.NO_WRAP)).toString();
    } catch (Throwable t) { try { incomingJson = new org.json.JSONObject().put("err", "read").toString(); } catch (Exception x) { } }
  }
  @Override protected void onNewIntent(Intent it) { super.onNewIntent(it); setIntent(it); readIncoming(it); if (incomingJson != null && wv != null) wv.evaluateJavascript("(function(){try{if(window.__incoming)window.__incoming()}catch(e){}})()", null); }

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); wv = new WebView(this); setContentView(wv); if (b == null) readIncoming(getIntent());
    WebView.setWebContentsDebuggingEnabled(false);
    WebSettings s = wv.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); /* RC72n: the page is loaded from file:///android_asset/cad.html, and a WebView refuses fetch() to https from a
       file:// origin unless this is on. That is why the licence call failed on the phone with internet on.
       Only the asset page is local (file access itself stays off); the two licence hosts are https. */
       s.setAllowFileAccessFromFileURLs(true); s.setAllowUniversalAccessFromFileURLs(true); s.setGeolocationEnabled(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW); s.setSupportMultipleWindows(false);
    wv.setWebViewClient(new WebViewClient() { @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return !"file:///android_asset/cad.html".equals(r.getUrl().toString().split("#")[0]); } @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) { String u = r.getUrl().toString(); if (u.startsWith("file:///android_asset/")) return null; /* RC72o: the licence service is the only remote origin the page may reach. Everything else is still 403 below, and the page itself still cannot read device files. */ if (u.startsWith("https://osa-licence.netlify.app/") || u.startsWith("https://mgkjynftnixgozjgxdzg.supabase.co/functions/v1/licence")) return null; return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, new java.io.ByteArrayInputStream(new byte[0])); } });
    wv.addJavascriptInterface(new Object() {
      @JavascriptInterface public String save(String name, String text) {
        if (name == null || text == null || text.length() > 30000000) return "REJECTED";
        try { Saved r = saveBytes(FileNames.sanitize(name, "drawing.dxf"), text.getBytes(StandardCharsets.UTF_8)); lastSaved = r; lastSavedReq = FileNames.sanitize(name, "drawing.dxf");
          return "saved to " + (r.where.startsWith("/") ? r.where + "/" : r.where.endsWith("/") ? r.where : r.where + "/") + r.shownName;
        } catch (Exception e) { return "SAVE FAILED: " + e; } }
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
          if (Build.VERSION.SDK_INT >= 29) { try (Cursor c = getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, new String[]{MediaStore.Downloads.DISPLAY_NAME, MediaStore.Downloads.SIZE, MediaStore.Downloads.DATE_ADDED, MediaStore.Downloads.RELATIVE_PATH}, null, null, MediaStore.Downloads.DATE_ADDED + " DESC")) { while (c != null && c.moveToNext() && n < 300) { String nm = c.getString(0); if (nm == null) continue; sb.append(nm.replace('\t', ' ').replace('\n', ' ')).append('\t').append(c.getLong(1)).append('\t').append(c.getLong(2) * 1000L).append('\t').append(String.valueOf(c.getString(3))).append('\n'); n++; } } }
          else { File d = getExternalFilesDir(null); File[] fs = d == null ? null : d.listFiles(); if (fs != null) { Arrays.sort(fs, (x, y) -> Long.compare(y.lastModified(), x.lastModified())); for (File f : fs) { if (!f.isFile() || n >= 300) continue; sb.append(f.getName().replace('\t', ' ').replace('\n', ' ')).append('\t').append(f.length()).append('\t').append(f.lastModified()).append('\t').append(d.getAbsolutePath()).append('\n'); n++; } } }
          return "OK\n" + sb;
        } catch (Exception e) { return "LIST FAILED: " + e; } }
      /** RC57: open or share one saved file by name (Android 10+, newest row with that name among this app's files). mode is "view" or "send". */
      @JavascriptInterface public String useSaved(String name, String mode) {
        if (name == null || mode == null) return "NOT AVAILABLE";
        if (Build.VERSION.SDK_INT < 29) return "NOT AVAILABLE: needs Android 10 or newer";
        try { Uri found = null; String ln = name.toLowerCase(java.util.Locale.ROOT);
          try (Cursor c = getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, new String[]{MediaStore.Downloads._ID}, MediaStore.Downloads.DISPLAY_NAME + "=?", new String[]{name}, MediaStore.Downloads.DATE_ADDED + " DESC")) { if (c != null && c.moveToFirst()) found = android.content.ContentUris.withAppendedId(MediaStore.Downloads.EXTERNAL_CONTENT_URI, c.getLong(0)); }
          if (found == null) return "NOT FOUND";
          final Uri u = found; final boolean send = "send".equals(mode); final String mime = ln.endsWith(".pdf") ? "application/pdf" : ln.endsWith(".png") ? "image/png" : ln.endsWith(".csv") ? "text/csv" : ln.endsWith(".dxf") ? "application/dxf" : "application/octet-stream";
          runOnUiThread(() -> { try { Intent i; if (send) { i = new Intent(Intent.ACTION_SEND); i.setType(mime); i.putExtra(Intent.EXTRA_STREAM, u); } else { i = new Intent(Intent.ACTION_VIEW); i.setDataAndType(u, mime); } i.setClipData(android.content.ClipData.newRawUri("", u)); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); startActivity(send ? Intent.createChooser(i, "OSACAD") : i); } catch (Exception e) { } });
          return send ? "share sheet requested" : "open requested";
        } catch (Exception e) { return "FAILED: " + e; } }
      @JavascriptInterface public String edition() { return BuildConfig.EDITION; }
      @JavascriptInterface public String versionName() { return BuildConfig.VERSION_NAME; } /* RC72i: About shows the build version */
      /* RC72j: the licence record lives encrypted with a key that never leaves the Android Keystore. */
      @JavascriptInterface public String licRead() { try { String v = getSharedPreferences("lic", MODE_PRIVATE).getString("rec", null); if (v == null) return ""; return licDec(v); } catch (Throwable t) { return ""; } }
      @JavascriptInterface public void licWrite(String json) { try { String v = licEnc(json == null ? "" : json); getSharedPreferences("lic", MODE_PRIVATE).edit().putString("rec", v).apply(); } catch (Throwable t) { } }
      @JavascriptInterface public String deviceId() { try { String a = android.provider.Settings.Secure.getString(getContentResolver(), android.provider.Settings.Secure.ANDROID_ID); if (a == null || a.length() < 6) a = "unknown"; return "A" + a.toUpperCase(); } catch (Throwable t) { return "unknown"; } }
      @JavascriptInterface public String trialIntegrity() { if (!"trial".equals(BuildConfig.EDITION) && !"fast".equals(BuildConfig.EDITION)) return "1"; try { android.content.pm.Signature[] sg; if (Build.VERSION.SDK_INT >= 28) { android.content.pm.SigningInfo si = getPackageManager().getPackageInfo(getPackageName(), android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES).signingInfo; if (si == null || si.hasMultipleSigners()) return "0"; sg = si.getApkContentsSigners(); } else { sg = getPackageManager().getPackageInfo(getPackageName(), android.content.pm.PackageManager.GET_SIGNATURES).signatures; } if (sg == null || sg.length != 1) return "0"; byte[] h = java.security.MessageDigest.getInstance("SHA-256").digest(sg[0].toByteArray()); StringBuilder sb = new StringBuilder(); for (byte x : h) sb.append(String.format("%02x", x)); return "633a7bb2ebe7ba7b38fa77c1e6108bad40f093193466a1f65e86aff6f52e450f".equals(sb.toString()) ? "1" : "0"; } catch (Throwable e) { return "0"; } }
      @JavascriptInterface public void trialSync() { if (!"trial".equals(BuildConfig.EDITION) && !"fast".equals(BuildConfig.EDITION)) return; new Thread(() -> { long t = NetTime.get(); if (t > 0) runOnUiThread(() -> { try { wv.evaluateJavascript("window.__trialNet&&window.__trialNet(" + t + ")", null); } catch (Throwable e) { } }); }).start(); }
      @JavascriptInterface public void openTraining(String u) { if (!"https://www.youtube.com/playlist?list=PLOeMwTQI7w0E".equals(u)) return; runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Throwable e) { } }); }
      @JavascriptInterface public void openOrder(String u) { if ((!"trial".equals(BuildConfig.EDITION) && !"fast".equals(BuildConfig.EDITION)) || u == null || !u.matches("https://wa\\.me/[0-9]{8,15}(\\?text=[A-Za-z0-9%._~-]{0,900})?")) return; runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Throwable e) { } }); }
      /* RC72m: the activation window opens the licence bot. The destination is an exact constant here and the method
         takes no URL from the page, so the page can never point it elsewhere. The purchase route is left exactly as it
         was (openOrder, unchanged); no phone number is added to the Java layer. */
      @JavascriptInterface public void openBot() { runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://t.me/OSACAD_licence_bot"))); } catch (Throwable e) { } }); }
      @JavascriptInterface public String dwgNative() { return NativeDwg.OK ? "1" : "0"; }
      @JavascriptInterface public String dwgToDxf(String b64) { return MainActivity.this.nativeDwgToDxf(b64); }
      @JavascriptInterface public void dwgToDxfAsync(String b64, String cb) { if (cb == null || !cb.matches("[A-Za-z0-9_]{1,40}")) return; new Thread(() -> { String r; try { r = MainActivity.this.nativeDwgToDxf(b64); } catch (Throwable t) { r = "{\"err\":-103,\"why\":\"async failed\"}"; } final String res = r; runOnUiThread(() -> { try { wv.evaluateJavascript("window.__dwgAsync&&window.__dwgAsync(" + org.json.JSONObject.quote(cb) + "," + org.json.JSONObject.quote(res) + ")", null); } catch (Throwable e) { } }); }).start(); }
      @JavascriptInterface public String dwgWrite(String dxf) { return MainActivity.this.nativeDwgWrite(dxf); }
      @JavascriptInterface public String takeIncoming() { String s = MainActivity.this.incomingJson; MainActivity.this.incomingJson = null; return s == null ? "" : s; }
      @JavascriptInterface public String dwgCommit(String name) { return MainActivity.this.nativeDwgCommit(name); }
      @JavascriptInterface public void dwgDiscard() { MainActivity.this.pendingDwg = null; }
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
    }, "AndroidBridge");
    wv.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> c, FileChooserParams p) { if (cb != null) cb.onReceiveValue(null); cb = c; Intent i = new Intent(Intent.ACTION_GET_CONTENT); i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*"); startActivityForResult(Intent.createChooser(i, "DXF"), 1); return true; }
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
  @Override protected void onActivityResult(int rq, int rs, Intent d) { if (rq == 1 && cb != null) { cb.onReceiveValue(rs == RESULT_OK && d != null && d.getData() != null ? new Uri[]{d.getData()} : null); cb = null; } }

  /* RC72k: SHA-256 of the packaged page, streamed so a large page does not sit in memory. */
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
