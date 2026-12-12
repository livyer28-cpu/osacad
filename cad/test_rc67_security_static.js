/* RC67: static guard on WebView settings, permissions and manifest flags. Reads source files only; fails if any of them changes. */
const fs = require("fs"), path = require("path"); const A = path.join(__dirname, "..", "android", "app", "src");
const J = fs.readFileSync(A + "/main/java/com/bldgen/cad/MainActivity.java", "utf8"), M = fs.readFileSync(A + "/main/AndroidManifest.xml", "utf8"), T = fs.readFileSync(A + "/trial/AndroidManifest.xml", "utf8");
let F = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { F++; process.exitCode = 1; } };
ok("allowFileAccess false", /setAllowFileAccess\(false\)/.test(J) && !/setAllowFileAccess\(true\)/.test(J));
ok("content access false", /setAllowContentAccess\(false\)/.test(J) && !/setAllowContentAccess\(true\)/.test(J));
/* RC72n: the owner asked for file-URL access so the page's own fetch() to the https licence hosts is not blocked
   (the page is loaded from file:///android_asset/cad.html). Compensating controls stay on: file access itself off,
   content access off, mixed content never allowed, non-asset URLs 403 and navigation limited to cad.html. */
ok("file URL access on for the asset origin only; file and content access still off", /setAllowFileAccessFromFileURLs\(true\)/.test(J) && /setAllowUniversalAccessFromFileURLs\(true\)/.test(J) && /setAllowFileAccess\(false\)/.test(J) && /setAllowContentAccess\(false\)/.test(J));
ok("mixed content never allowed", /MIXED_CONTENT_NEVER_ALLOW/.test(J) && !/MIXED_CONTENT_ALWAYS_ALLOW|MIXED_CONTENT_COMPATIBILITY_MODE/.test(J));
ok("web contents debugging explicitly false", /setWebContentsDebuggingEnabled\(false\)/.test(J) && !/setWebContentsDebuggingEnabled\(true\)/.test(J));
ok("geolocation off", /setGeolocationEnabled\(false\)/.test(J));
ok("non-asset URLs blocked in shouldInterceptRequest", /shouldInterceptRequest[\s\S]*startsWith\("file:\/\/\/android_asset\/"\)\) return null;[\s\S]*403/.test(J));
ok("navigation limited to cad.html", /shouldOverrideUrlLoading[\s\S]*file:\/\/\/android_asset\/cad\.html/.test(J));
/* RC72o: the WebView blocks every URL that is not the asset page (403 in shouldInterceptRequest). That block also stopped the page's fetch() to the licence service, which is why activation still said it could not reach it after RC72n. The two licence origins are now allowed through and everything else stays blocked. */
ok("RC72o: the two licence origins are allowed through the interceptor", /shouldInterceptRequest[\s\S]*osa-licence\.netlify\.app[\s\S]*mgkjynftnixgozjgxdzg\.supabase\.co\/functions\/v1\/licence[\s\S]*return null/.test(J));
ok("RC72o: every other URL is still blocked with 403", /Blocked/.test(J) && /403/.test(J) && /startsWith\("file:\/\/\/android_asset\/"\)\) return null/.test(J));
ok("RC72o: no other remote origin is allowed", !/https:\/\/(?!osa-licence\.netlify\.app|mgkjynftnixgozjgxdzg\.supabase\.co)/.test((J.match(/shouldInterceptRequest[\s\S]{0,600}/)||[""])[0]));
const perms = x => [...x.matchAll(/<uses-permission android:name="([^"]+)"/g)].map(m => m[1].replace("android.permission.", ""));
ok("full manifest permissions are RECORD_AUDIO and INTERNET (RC72l: the licence gate and the heartbeat must reach the service; it was RECORD_AUDIO only before)", JSON.stringify(perms(M)) === '["RECORD_AUDIO","INTERNET"]');
ok("trial manifest permissions are exactly INTERNET", JSON.stringify(perms(T)) === '["INTERNET"]');
ok("allowBackup false", /android:allowBackup="false"/.test(M));
ok("cleartext traffic explicitly false", /android:usesCleartextTraffic="false"/.test(M));
ok("not debuggable", !/android:debuggable="true"/.test(M) && !/android:debuggable="true"/.test(T));
ok("DwgService not exported", /<service android:name="\.DwgService"[^>]*android:exported="false"/.test(M));
ok("only MainActivity exported", (M.match(/android:exported="true"/g) || []).length === 1);
console.log(F ? "FAILED " + F : "ALL OK");
