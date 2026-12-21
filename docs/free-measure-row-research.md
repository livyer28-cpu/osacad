# What the mobile CAD competitors give away free — sourced

Written before laying out the used-first row, on the parent's instruction: a row filled with the wrong tools is worse
than the row he has now. Two sources, both the vendors' own pages, checked 2026-12-17.

## AutoCAD mobile (Autodesk)

Source: https://www.autodesk.com/ca-en/compare/compare-features/autocad-mobile ("Compare AutoCAD mobile app plans").

The Free plan's own summary is "View and measure 2D CAD drawings" plus "Connect to cloud storage including Autodesk's
cloud, as well as OneDrive, Box, Dropbox, and Google Drive." Everything else - "Create, edit, and share 2D drawings",
"Mark up and annotate", "Manipulate layers and blocks", "2D drawing and editing tools", "Create new 2D drawings",
"Annotation tools", "Manage layers", "Object properties", "Blocks" - is listed under "Get everything in Free, plus",
i.e. Premium and above. "Measuring tools" is in the row marked "All", so measuring is in every plan including Free.

**Free in AutoCAD mobile: open and view a drawing, measure it, and reach it from cloud storage.**

## DWG FastView (Gstarsoft)

Source: https://blog.dwgfastview.com/faq/ - "Q4. What is the difference between Free, Premium, and Super VIP plans?"
Answer, verbatim: "Free tier provides basic 2D CAD viewing and linear measurement; Premium unlocks full 2D drafting,
editing tools, format convers[ion]...".

**Free in DWG FastView: view a 2D drawing and measure a linear distance.**

## What the two agree on

Both vendors give away the same three things and charge for the rest:

1. **Open and view a drawing** (including from the phone's storage / a cloud folder).
2. **Measure it** - distance at minimum; DWG FastView says "linear measurement", AutoCAD says "measuring tools".
3. **Navigate it** - zoom and pan are not sold separately by either; a viewer without them is not a viewer.

Both charge for drawing, editing, layers, blocks and annotation. Our row today is the opposite of that: it leads with
LINE, RECTANG and TEXT - the things these two charge for - and puts the measure fourth.

## What this means for the row

The free set that seeds the row, from the sources above and from what this app already has:

| seed | tool id | why it is there |
|---|---|---|
| قياس حر (the free measure) | `DIMFREE` | free in both competitors; his own most-used measurement; pinned first, icon at twice the normal size, full label. **Not `DIST`** - DIST is plain distance, and the first cut of this row pinned DIST because this table said so. |
| قياس عنصر | `MEASOBJ` | measuring an existing line/circle/polyline is the same free promise, without picking points |
| مساحة | `AREAPTS` | area is the other half of "measure" in both vendors' words |
| عرض الكل (zoom fit) | `FIT` | navigation, free everywhere |
| فتح ملف | `OPEN` | open and view, the first item on both lists |

The drawing tools that competitors charge for (LINE, RECTANG, TEXT, VOL) stay in the row **after** the free seed, in the
order usage puts them - they are not removed, because this app gives them away and that is a selling point, not a defect.

## The one question I am not deciding alone

His words put «القياس الحر» (DIMFREE) "first among the measurement tools", and the parent's reading is that the free set seeds the
row with usage ordering taking over from there, القياس الحر pinned first among the measurement tools rather than first
overall. A flat row cannot show "first among measurement tools" without either (a) grouping the row into free-measure
first then everything else by usage, or (b) pinning القياس الحر to the very first slot and accepting that it is also
first overall. I am building (a) - the seed order above, then usage - and will say so in the report rather than let the
layout imply a decision nobody made.

## Correction (2026-12-17, from the first photographs of the row)

The first cut pinned `DIST` and called it «القياس الحر» here, in the test and in the code comment. The tool whose Arabic
name is the free measure is **`DIMFREE`**; `DIST` is plain distance. The check passed because it asserted the same wrong
id the row used. Corrected in the row, the test and this document.

The row also led with five measuring and file buttons, so on a fresh install no drawing tool was on screen. `LINE` and
`RECTANG` now sit immediately after the pinned free measure, before the rest of the free seed.
