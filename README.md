# OSACAD

CAD on the phone for site work: draw, edit, measure, and count quantities on the drawing itself.

This repository is the free edition (Lite). It has no account and no tracking, and no drawing, file name or
measurement leaves the phone.

## What the internet connection is for

Every flavour asks for the INTERNET permission, because the licence gate needs it:

- activation and the licence check talk to one host, the licence service at `https://osacad-licence.19lmiw.workers.dev`,
  at `/api/licence`. Each request carries the licence token and the device identifier (the phone's Android ID).
  Nothing else is sent: no drawing content, no file names, no usage events.
- the trial's remaining days come from the signed trial end and the signed service time, plus the time elapsed on
  the device, so turning the phone's date back does not extend it.
- a last-seen heartbeat exists in the code but is switched off (`LIC_HB_ON = false` in `cad/index.src.html`). When
  it is switched on it runs once a month, to `/api/heartbeat`, and only records a last-seen time: it never gates
  the app, never changes a licence and never touches the device limit.
- a copy that was verified before keeps working on its last signed answer when the service cannot be reached.
- in a desktop browser there is no licence bridge, so the licence check is off and nothing is sent at all.

The drawing never uses the connection: those licence calls are the only ones the app makes on its own. The other
links in the app (YouTube, WhatsApp, Telegram) open only when you tap them.

## What is in Lite and what Pro adds

| Feature | Lite | Pro |
| --- | :---: | :---: |
| Drawing and editing | ✓ | ✓ |
| Measuring and dimensions | ✓ | ✓ |
| Open DXF, DWG and saved files | ✓ | ✓ |
| PDF and image export | ✓ | ✓ |
| Trade modes | — | ✓ |
| Quantities and takeoff | — | ✓ |
| 3D view | — | ✓ |
| LISP programs | — | ✓ |

The same table is inside the app: menu -> "What is in Pro". Pro features are named there, not hidden.

Basic measurements are free. Volume calculation and 3D features are in the paid editions.
(القياسات الأساسية مجانية. حساب الحجوم وميزات 3D متاحة في النسخ المدفوعة.)

The buy link lives in one constant, `PURCHASE_URL` in `cad/index.src.html`. It is empty in this repository, and nothing else in the code reads a URL.
