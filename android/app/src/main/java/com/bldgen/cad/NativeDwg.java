package com.bldgen.cad;

/** Bridge to the native DWG converter (own C code linked with LibreDWG, GPL-3.0). Both calls write a NEW file only and refuse an existing path (-101). */
final class NativeDwg {
  static final boolean OK;
  static { boolean ok = false; try { System.loadLibrary("osadwg"); ok = true; } catch (Throwable t) { ok = false; } OK = ok; }
  private NativeDwg() {}
  static native int dwgToDxf(String in, String out, String msgs);
  static native int dxfToDwg(String in, String out, String msgs);
}
