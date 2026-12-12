# acad-ts DWG adapter: the facts measured so far (0.31.115 work)

Written 2026-12-11 while starting the swap. Everything here was measured on his file
`plan-osama-ac1032.dwg`, not assumed.

## The contract the app already has

`cad/index.src.html` `openDwg()` reads the bytes, converts them, and calls
`DWGIMPORT.toDoc(db, readCode)` in `cad/dwgimport.js`. That function owns the drawing, the
carried / view-only / not-carried lists, every message he reads, and the import-details screen.
So the swap is one adapter: build the same `db` from an acad-ts `CadDocument` and leave `toDoc`
alone.

What `toDoc` reads off `db`:

- `db.entities` - an array of plain records, each with `type` (the DWG type name, e.g. `"LINE"`),
  `layer` (string), `colorIndex` (256 = by layer), `lineType` (string), `lineweight`,
  `isVisible`, `handle`, and the geometry fields per type:
  `startPoint`/`endPoint`, `center`, `radius`, `startAngle`/`endAngle` (radians), `majorAxisEndPoint`,
  `axisRatio`, `startAngle`/`endAngle` for the ellipse parameter range, `startPoint`+`textHeight`+`text`+`rotation`
  for TEXT, `vertices` (`[{x,y,bulge}]`) + `flag` (512 = closed) for LWPOLYLINE,
  `insertionPoint`/`name`/`xScale`/`yScale`/`zScale`/`rotation`/`columnCount`/`rowCount`/`attribs` for INSERT,
  `solidFill`/`boundaryPaths`/`numberOfBoundaryPaths`/`gradientFlag`/`associativity`/`transparency` for HATCH,
  `fitPoints`/`startTangent`/`endTangent`/`flag`/`degree`/knot and control counts for SPLINE,
  `position`/`thickness`/`angle` for POINT, `extrusionDirection` for all of them (the plane test).
- `db.header.INSUNITS` - the units code (0 = not stated).
- `db.tables.LAYER.entries` - `[{name, colorIndex, color, off, frozen}]`.
- `db.tables.BLOCK_RECORD.entries` - `[{name, handle}]`, model space is the entry named `*Model_Space`.
- `db.tables.DIMSTYLE.entries`.

The DIMENSION branch of `toDoc` (lines ~300-407 of dwgimport.js) has not been read yet. That is the
next read, and it decides how `DimensionLinear` / `DimensionAligned` map.

## acad-ts 3.10.0 (MIT)

- `DwgReader.readFromStream(arrayBuffer)` returns a `CadDocument` **synchronously**. It is not a
  callback API; passing a callback as the second argument silently yields an empty drawing.
- `doc.entities` is a collection, not an array: `Array.from(doc.entities)` works.
- `doc.header.insUnits` is INSUNITS (his file 1 = 4).
- `doc.layers`, `doc.blockRecords`, `doc.dimensionStyles`, `doc.textStyles`, `doc.lineTypes` exist as
  collections, but `collection.at(0)` returned `undefined` on his file - the accessor still has to be
  established (length is populated). Do not assume `.at()`.
- Write: `DwgWriter.writeToBuffer(doc)`. Its writer does not emit INSUNITS, so the write path must set
  `doc.header.insUnits` itself.

### Class inventory, his file 1 (8,823 entities, 2.0 s in node)

    Line 3486, Ellipse 2320, LwPolyline 941, Arc 903, Insert 544, MText 365,
    Hatch 150, Circle 88, DimensionLinear 23, DimensionAligned 2, Spline 1

No `Text` instances in this file (it is MText-only). The fixture set is where TEXT and POINT will show up.

### Property names differ from the LibreDWG db - this is the work

| meaning | LibreDWG db (what toDoc reads) | acad-ts |
| --- | --- | --- |
| plane normal | `extrusionDirection` | `normal` |
| circle/arc radius | `radius` | `radius` (getter; the field is `_radius`) |
| arc angles | `startAngle`/`endAngle` | `startAngle`/`endAngle` (radians, same) |
| ellipse ratio | `axisRatio` | `radiusRatio` |
| ellipse parameter range | `startAngle`/`endAngle` | `startParameter`/`endParameter` |
| text body | `text` | `plainText` / `value` |
| polyline closed flag | `flag & 512` | `flags` (128 seen), `isClosed` (false on the same entity - check before trusting either) |
| insert target | `name` (string) | `block` (BlockRecord, has `.name`), `insertPoint`, `xScale`/`yScale`/`zScale` |
| hatch fill | `solidFill === 1` | `isSolid`, `paths` (HatchBoundaryPath) |
| layer | `layer` (string) | `layer` (Layer object; `.name` gives the string) |
| colour | `colorIndex` | `color.index` (+ `isByLayer`, `isByBlock`) |
| linetype | `lineType` (string) | `lineType` (LineType object; `.name`) |
| lineweight | `lineweight` | `lineWeight` |
| hidden | `isVisible === false` | `isInvisible` |

So the adapter is a per-class translation into toDoc's record shape, roughly 12 classes plus three
tables. It is not a pass-through, and a guessed field name here silently drops geometry, which is the
defect the swap exists to fix.

## Order of work when it resumes

1. Read the DIMENSION branch of `toDoc` (dwgimport.js lines 300-407) and the collection accessors.
2. Write `cad/acadts.js`: `OSAACADTS.toDb(cadDocument)` producing the db above, plus the bundle loader.
3. Wire `openDwg` to it ahead of the wasm path; the bundle (1,301,209 B minified, class names kept) is
   staged at `/tmp/acadts-keepnames.js`.
4. Prove it on his two files and the eight fixtures against the measured counts
   (file 1: 8,823 entities / 89 layers; file 2: 20,507 / 353).
5. Add the entity type name to each not-carried line inside `toDoc`.
6. Then the write path (INSUNITS set, never overwrite), then remove dwgwasm, libosadwg, the JNI wrapper
   and the GPL notice, then the full suite run and the build.

## Answered on the second pass (measured)

- The table collections are iterable, which is the accessor to use: `[...doc.layers]` gives 89 layers on
  his file 1 (first is `0`, `color.index` = 7), `[...doc.blockRecords]` gives 657 and contains
  `*Model_Space`, `[...doc.dimensionStyles]` gives 7 (first `Standard`). `.length` and `.at(0)` are not
  the way in - length is undefined on the table object.
- `toDoc`'s DIMENSION branch (dwgimport.js ~line 300 on) does not draw dimensions: it keeps each one as
  raw DXF pairs in `doc.raw` with its drawing block and dimension style, and reports it as kept view-only.
  So DimensionLinear / DimensionAligned need their raw DXF pairs and their style, not geometry.

## cad/acadts.js written (not wired, not tested)

`cad/acadts.js` holds `OSAACADTS` with three entry points: `load()` (injects the bundle once from the
app assets, resolves `window.OSA_ACADTS`), `read(arrayBuffer)` (acad-ts `DwgReader.readFromStream`,
synchronous inside, promise outside) and `toDb(cadDocument)` (the db toDoc expects). `node --check`
passes; nothing references the file yet, so the tree is not half-swapped.

Covered: LINE, CIRCLE, ARC, ELLIPSE, LWPOLYLINE, SPLINE (fit points), POINT, TEXT (class `TextEntity`),
MTEXT, INSERT, HATCH (solid; straight-edge paths and polyline paths). Layers and block records map,
including each block's own entities so INSERT resolves as before. Every entity type it does not carry
lands in `db.unmapped` under its class name with a count.

Known stubs, deliberately not guessed:
- Layer off / frozen: property names not confirmed on acad-ts, left unset rather than hidden wrongly.
- DIMSTYLE entries: names only. Dimensions themselves (DimensionLinear / DimensionAligned) are unmapped
  this round, so nothing reads them yet.
- Control-point splines: acad-ts exposes no rational flag (checked SplineFlags and SplineFlags1), so
  `nativeSpline` is null and toDoc will report them as not carried instead of writing them wrongly.
  Fit-point splines are unaffected.

For the wiring run, the things to confirm against real files: `TextEntity.insertPoint` and `.value`,
`MText.value` versus `plainText`, `Insert.xScale` (getter), `HatchBoundaryPath.flags`, and that
`[...blockRecord.entities]` is populated for blocks other than model space.

## RC78: INSERT inside a dimension drawing block

His dimensions carry their arrowheads as INSERTs of two named blocks: `_Oblique` (one LINE) and `_ArchTick`
(one closed LWPOLYLINE). The block mapper in dwgimport.js refused any drawing block holding one, so 517 of
1,977 dimensions on file 2 and 4 of 25 on file 1 were refused. Now:

- `blkEnt(q, depth)` maps one entity of a block to DXF pairs and is shared by the drawing block and by any
  block an INSERT points at. Supported: LINE, ARC, SOLID, POINT, MTEXT, LWPOLYLINE, INSERT.
- `ensureBlk(name, depth)` writes the block an INSERT points at into `doc.xraw.blocks` (bounded at depth 3,
  cycle safe, base point carried as `base: [x, y]`), so a saved DXF never has a reference with nothing
  behind it. toDXF writes that base point and marks only `*D` blocks anonymous.
- cadcore `dimGeom` resolves the INSERT for the view-only drawing: point, uniform scale and rotation about
  the target block's base point; a closed polyline is drawn as its edges because the view draws LINE, SOLID
  and text only. A saved and reloaded DXF keeps these blocks as editable blocks (doc.blocks), so the same
  view is drawn from that form.
- Still refused, with the reason named: INSERT with attributes, INSERT arrays, a block that is not in the
  file, a scale that cannot be kept, and any entity the mapper does not write (SPLINE, ELLIPSE, gradient
  hatches).

## RC79: the writer (started, blocked on the DXF reader)

Goal: replace the LibreDWG write path with acad-ts, R2000 and R2018, INSUNITS from the drawing, the
never-overwrite rule kept, and the same "what could not be carried" report before writing.

What works, measured in node against the shipped bundle (cad/acadts-bundle.js, acad-ts 3.10.0):

- `new OSA_ACADTS.CadDocument()` gives the document. `DwgWriter.writeToBuffer(document)` returns the DWG
  bytes (6,352 bytes for a two-entity drawing); the version comes from `document.header.version`, so R2000
  is `ACadVersion.AC1015` (23) and R2018 is `ACadVersion.AC1032` (33) set on the header before writing.
  Passing a version as the first argument does not work: the first argument is the document.
- `writeToBuffer` and `writeToStream` grow their buffer themselves; the static helper is enough.
- Readers need `reader.onNotification = () => {}` before `read()` in node (the browser has it), and they
  take bytes, not a string: a string fails with "Invalid dxf code with value 0, at line 1".

What blocks it:

- `DxfReader` reads zero entities from the app's own DXF, and zero from a minimal hand-written DXF too,
  under `read()`, under `readHeader() -> readTables() -> readEntities()`, and under `readEntitiesOnly()`.
  Header, tables and the block records are read (layers and *Model_Space appear); `document.entities` and
  `modelSpace.entities` stay empty. So the DXF -> CadDocument leg is the missing piece, and the write path
  cannot be wired through DXF text until it is solved.
- The next thing to try, in order: (1) write a DXF with acad-ts's own `DxfWriter` from a hand-built document
  (the bundle exports `Line`, `Circle` and the rest) and read it back - that separates "our DXF shape" from
  "the reader needs a call we have not found"; (2) if that works, fix what our `toDXF` omits for the reader;
  (3) if it does not, map our document straight to a CadDocument (no DXF text in the middle), which is more
  code but has no text-format dependency.

Until the writer is replaced, the app keeps the old LibreDWG write path, so the GPL notice and libosadwg
must stay. Nothing was changed in the save path.
