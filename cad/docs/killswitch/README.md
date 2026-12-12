# OSACAD owner stop switch (design, status: client code present and inactive)

What it is: the app can read one small signed status file from a URL the owner chooses, only when online. A valid signed "stop" shows a notice and pauses editing; the user can still save the drawing as DXF. A valid signed "ok" with a higher number lifts it.

Inactive in this build: KS_CFG.url and KS_CFG.pub (in index.src.html) are empty, and the Android app has no INTERNET permission and blocks every non-asset request. Nothing is sent or fetched.

To turn it on (owner decisions, not made yet):
1. Owner generates the key on their own machine: `node ks_sign.js genkey owner_ks.pem`. Keep the .pem private; never put it in the repo or the app. Put the printed public key in KS_CFG.pub.
2. Owner picks the URL (a static file on a host they control) and sets KS_CFG.url.
3. Android: add INTERNET permission and let MainActivity allow exactly that one URL (today every other request returns 403). This changes the app from fully offline to "offline, one optional status check"; the store/privacy text must say so.
4. Publish: `node ks_sign.js sign owner_ks.pem <seq> stop "message"` or `... <seq> ok ""`, upload the JSON. seq must always grow.

Behaviour: no query string, cookies, referrer or identifiers are sent (plain GET). Offline, HTTP errors, bad signatures, wrong shape, bodies over 4 KB, older sequence numbers and same-number conflicts never change the state. The last valid state is cached on the device and applies offline.

Limits: anyone can rebuild the app from the GPL source without this code, and an installed copy that never goes online (or whose owner blocks the host) never sees a stop. A user can clear app data to drop a cached stop until the next successful check; a stop can only be re-applied while online. Loss of the private key means no more stop or ok messages can be published; a leaked key lets someone else stop every copy, so keep it offline.
