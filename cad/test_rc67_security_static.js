/* RC67: static guard on WebView settings, permissions and manifest flags. Reads source files only; fails if any of them changes. */
const fs = require("fs"), path = require("path"); const A = path.join(__dirname, "..", "android", "app", "src");
const J = fs.readFileSync(A + "/main/java/com/bldgen/cad/MainActivity.java", "utf8"), M = fs.readFileSync(A + "/main/AndroidManifest.xml", "utf8"), T = fs.readFileSync(A + "/trial/AndroidManifest.xml", "utf8");
let F = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { F++; process.exitCode = 1; } };
ok("allowFileAccess false", /setAllowFileAccess\(false\)/.test(J) && !/setAllowFileAccess\(true\)/.test(J));
ok("content access false", /setAllowContentAccess\(false\)/.test(J) && !/setAllowContentAccess\(true\)/.test(J));
/* 0.31.251 (the parent's decision, 2026-12-16): the file-URL access RC72n turned on is off again, and it was never the
   right fix anyway - a file:// page sends a null Origin, and supabase refuses a null origin in CORS, so opening the
   WebView would have widened it and still failed. The licence call is made in Java now (MainActivity.licenceFetch, an
   HttpURLConnection that hands the answer back through window.__licNative) and the page uses it whenever the bridge
   exists. This check now holds both halves: no file-URL access, and a native licence path. */
const H = fs.readFileSync(path.join(__dirname, "index.src.html"), "utf8");
ok("file URL access off and universal access off", /setAllowFileAccessFromFileURLs\(false\)/.test(J) && /setAllowUniversalAccessFromFileURLs\(false\)/.test(J) && !/setAllowFileAccessFromFileURLs\(true\)|setAllowUniversalAccessFromFileURLs\(true\)/.test(J));
ok("the licence call is native, not a WebView fetch", /licenceFetch\s*\(final String id/.test(J) && /__licNative/.test(J) && /AndroidBridge\.licenceFetch/.test(H) && /window\.__licNative\s*=/.test(H));
ok("0.31.286: the native licence transport only contacts the worker", /url\.startsWith\("https:\/\/osacad-licence\.19lmiw\.workers\.dev\/"\)\)/.test(J) && !/osa-licence\.netlify\.app\/"\)/.test(J));
ok("mixed content never allowed", /MIXED_CONTENT_NEVER_ALLOW/.test(J) && !/MIXED_CONTENT_ALWAYS_ALLOW|MIXED_CONTENT_COMPATIBILITY_MODE/.test(J));
ok("web contents debugging explicitly false", /setWebContentsDebuggingEnabled\(false\)/.test(J) && !/setWebContentsDebuggingEnabled\(true\)/.test(J));
ok("geolocation off", /setGeolocationEnabled\(false\)/.test(J));
ok("non-asset URLs blocked in shouldInterceptRequest", /shouldInterceptRequest[\s\S]*startsWith\("file:\/\/\/android_asset\/"\)\) return null;[\s\S]*403/.test(J));
ok("navigation limited to cad.html", /shouldOverrideUrlLoading[\s\S]*file:\/\/\/android_asset\/cad\.html/.test(J));
/* RC72o: the WebView blocks every URL that is not the asset page (403 in shouldInterceptRequest). That block also stopped the page's fetch() to the licence service, which is why activation still said it could not reach it after RC72n. The two licence origins are now allowed through and everything else stays blocked. */
ok("0.31.286: the worker and the suggestions host are allowed through the interceptor", /shouldInterceptRequest[\s\S]*osacad-licence\.19lmiw\.workers\.dev[\s\S]*mgkjynftnixgozjgxdzg\.supabase\.co\/functions\/v1\/licence[\s\S]*return null/.test(J));
ok("RC72o: every other URL is still blocked with 403", /Blocked/.test(J) && /403/.test(J) && /startsWith\("file:\/\/\/android_asset\/"\)\) return null/.test(J));
ok("0.31.286: no other remote origin is allowed", !/https:\/\/(?!osacad-licence\.19lmiw\.workers\.dev|mgkjynftnixgozjgxdzg\.supabase\.co)/.test((J.match(/shouldInterceptRequest[\s\S]{0,600}/)||[""])[0]));
const perms = x => [...x.matchAll(/<uses-permission android:name="([^"]+)"/g)].map(m => m[1].replace("android.permission.", ""));
ok("full manifest permissions are RECORD_AUDIO and INTERNET (RC72l: the licence gate and the heartbeat must reach the service; it was RECORD_AUDIO only before)", JSON.stringify(perms(M)) === '["RECORD_AUDIO","INTERNET"]');
ok("trial manifest permissions are exactly INTERNET", JSON.stringify(perms(T)) === '["INTERNET"]');
ok("allowBackup false", /android:allowBackup="false"/.test(M));
ok("cleartext traffic explicitly false", /android:usesCleartextTraffic="false"/.test(M));
ok("not debuggable", !/android:debuggable="true"/.test(M) && !/android:debuggable="true"/.test(T));
ok("DWG service and native bridge are absent", !/\.DwgService/.test(M) && !/NativeDwg|dwgOpenPickedAsync|dwgWrite/.test(J));
ok("only MainActivity exported", (M.match(/android:exported="true"/g) || []).length === 1);
console.log(F ? "FAILED " + F : "ALL OK");
