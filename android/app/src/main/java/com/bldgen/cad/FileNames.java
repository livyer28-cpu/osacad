package com.bldgen.cad;

/** Pure Java (no Android classes) so it can be tested on a plain JVM. */
public final class FileNames {
  private FileNames() {}
  /** Keeps letters and digits of any script (Arabic names stay readable), dot, dash, underscore. Never empty, never starts with a dot, never a path. */
  public static String sanitize(String name, String fallback) {
    String n = name == null ? "" : name;
    int cut = Math.max(n.lastIndexOf('/'), n.lastIndexOf('\\'));
    if (cut >= 0) n = n.substring(cut + 1);
    StringBuilder b = new StringBuilder();
    for (int i = 0; i < n.length(); ) {
      int cp = n.codePointAt(i); i += Character.charCount(cp);
      if (Character.isLetterOrDigit(cp) || cp == '.' || cp == '-' || cp == '_') b.appendCodePoint(cp); else b.append('_');
    }
    String s = b.toString();
    while (s.startsWith(".")) s = s.substring(1);
    if (s.length() > 100) { int dot = s.lastIndexOf('.'); String ext = dot > 0 && s.length() - dot <= 6 ? s.substring(dot) : ""; s = s.substring(0, 100 - ext.length()) + ext; }
    if (s.isEmpty() || s.replace("_", "").replace(".", "").isEmpty()) s = fallback;
    return s;
  }
}
