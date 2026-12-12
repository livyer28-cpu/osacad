package com.bldgen.cad;
import java.net.HttpURLConnection; import java.net.URL; import java.util.ArrayList; import java.util.Collections;
/** Trial edition only. Reads the HTTP Date header from up to three HTTPS hosts (TLS authenticated, no cookies, no identifiers, no redirects). Returns the median time in ms when at least two hosts agree within 5 minutes, else 0. */
final class NetTime {
  static final String[] HOSTS = { "https://www.google.com/generate_204", "https://www.cloudflare.com/cdn-cgi/trace", "https://www.microsoft.com/" };
  static long get() {
    ArrayList<Long> v = new ArrayList<>();
    for (String h : HOSTS) { HttpURLConnection c = null; try { c = (HttpURLConnection) new URL(h).openConnection(); c.setInstanceFollowRedirects(false); c.setConnectTimeout(6000); c.setReadTimeout(6000); c.setUseCaches(false); c.setRequestMethod("HEAD"); c.setRequestProperty("User-Agent", "OSACAD-trial"); c.getResponseCode(); long d = c.getHeaderFieldDate("Date", 0); if (d > 1600000000000L) v.add(d); } catch (Throwable e) { } finally { if (c != null) c.disconnect(); } }
    Collections.sort(v); if (v.size() < 2) return 0;
    for (int i = 0; i + 1 < v.size(); i++) if (v.get(i + 1) - v.get(i) <= 300000L) return v.get(i + 1);
    return 0;
  }
}
