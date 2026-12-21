# Surveyor mode: point import/export, TIN and contours (owner's order, 2026-12-12 14:07)

His words: "all of it if possible". Order matters and is binding. Lands in the **full** build only, not the
fast one. Scheduled after the DIMENSION work and before the tablet layout.

## 1. Point import (CSV / TXT / XYZ / XLS)
- Detect the columns: point id, easting, northing, elevation.
- He confirms the mapping and the file's unit before anything is imported. No assumed unit, no assumed column
  order beyond a proposal.
- Rejected rows are reported with the row number and the reason. Never silently skipped.

## 2. Point export and annotation
- Export to the same formats (CSV / TXT / XYZ / XLS).
- Write coordinates onto the drawing: a label at each point, or a table. His choice, both available.

## 3. TIN and contours
- TIN from a selected set of points.
- Contours at an interval he chooses.

## 4. Honesty rules (not negotiable)
- Anything not supported, or not measured, is stated plainly in the UI and in the report.
- No invented engineering values: no interpolated surface claimed as surveyed, no contour claimed where the
  point set does not support one, no unit or datum assumed.

## Dependencies to state when it ships
- Units and CRS: the file's unit is what he confirms; the drawing's INSUNITS is separate and both are shown.
- TIN needs at least three non-collinear points; the UI must say so rather than produce a degenerate surface.
