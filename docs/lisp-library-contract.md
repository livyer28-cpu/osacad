# LISP library — the contract

One page. Endpoints, payloads, what the app keeps on the device, and how a paid program runs offline.
Nothing here is built yet. Base host is the licence worker the app already talks to:
`https://osacad-licence.19lmiw.workers.dev`.

## 1. List the library

`GET /api/lib/list?app=0.31.357&lang=ar`

```json
{ "updated_at": "2026-12-17T10:00:00Z",
  "items": [ { "id": "shutter", "name_ar": "الشدة", "name_en": "Formwork",
               "desc_ar": "رسم تنفيذي وحصر الشدة", "desc_en": "Formwork drawing and take-off",
               "version": "1.4.0", "bytes": 37852, "sha256": "…",
               "price": 0, "currency": "USD", "free": true,
               "preview_url": "https://…/shutter.png",
               "min_app": "0.31.300", "updated_at": "2026-12-01" } ] }
```

`price: 0` and `free: true` together mean free. An item whose `min_app` is newer than the running build is listed but
not installable, with that reason shown — never silently missing.

## 2. One item's details

`GET /api/lib/item/shutter?app=0.31.357` → the same object plus
`"changelog": "…", "commands": ["SHSH","SHFW","SHFINFO"], "requires_licence": false, "download": true|false`
(`download: false` for a paid item this device does not own).

## 3. Download

`POST /api/lib/download` `{ "item_id": "shutter", "device_id": "…", "app": "0.31.357" }`

- free, or paid and owned → `{ "url": "https://…/shutter.lsp?sig=…", "sha256": "…", "bytes": 37852, "expires_at": "…" }`
- paid and not owned → `402 { "reason": "not_owned", "item_id": "shutter" }`

The app hashes the bytes it actually received and refuses to store a mismatch. The signed URL expires in 10 minutes and
is never stored.

## 4. Buying a paid item

`POST /api/lib/buy` `{ "item_id": "…", "device_id": "…", "receipt_b64": "…", "note": "…" }` → `{ "order_id": "…", "status": "pending" }`

`GET /api/lib/order/{order_id}` → `{ "status": "pending" | "approved" | "rejected", "unlock": "…", "until": "…", "reason": "…" }`

Same shape as the app's existing licence flow: upload the receipt, poll every 30 s while the screen is open, and only an
`approved` answer carrying a signed `unlock` installs anything. No approval, no file.

## 5. What the device keeps

One record per downloaded item, in the existing LISP storage:

```
osacad_lib_v1 = { "items": { "shutter": {
    "name": "SHUT.lsp", "version": "1.4.0", "sha256": "…", "bytes": 37852,
    "src": "…the LISP source…", "bought": false, "unlock": null, "installed_at": "…",
    "source": "lib" } } }
```

The source is stored, not a link: a downloaded program runs with no connection. It appears in the panel as a card with
its own run buttons, exactly like a loaded file today, marked as coming from the library.

## 6. How a paid item runs offline

`unlock` is a token signed by the library's private key over `item_id + device_id + until`. The app carries the public
key and checks it locally on every launch — no network, no server call. `until` is 365 days from purchase.

When `until` passes, the app asks `POST /api/lib/verify` `{ "device_id": "…", "item_id": "…", "unlock": "…" }` once, when
a connection next exists, and takes a fresh token. Until then the rule the licence already uses applies: **cannot verify
is not not-activated** — an unreachable server never disables a program the user paid for. Only a signed refusal from
the server does, and the reason is shown.

## 7. What this changes in the app

- The bundled SHUT/SCAF cards stop shipping as built-ins; the LISP panel shows the library when online and the installed
  list offline. A phone with no connection and nothing installed sees the library entry greyed with "needs a connection",
  not an empty screen.
- Nothing in the LISP sandbox changes: a downloaded program runs under the same layer pick, the same run cap and the same
  interpreter as a pasted one. The library is a delivery route, not a new execution path.
