/* OSACAD native DWG bridge core (own code). Public LibreDWG API only. Linked statically with LibreDWG 0.15 (GPL-3.0). */
#ifndef OSADWG_H
#define OSADWG_H
#define OSADWG_EXISTS (-101)
#define OSADWG_BADARG (-100)
/* Reads a DWG and writes it as DXF text to a NEW file. Returns the LibreDWG error code (>= 2048 is critical); -101 if out exists.
   Library ERROR/Warning lines are captured into msgs_path (a new or truncated scratch file). */
int osadwg_dwg_to_dxf(const char *in_dwg, const char *out_dxf, const char *msgs_path);
/* Reads a DXF and writes a NEW DWG (version 2000, AC1015). Same return and capture rules. */
int osadwg_dxf_to_dwg(const char *in_dxf, const char *out_dwg, const char *msgs_path);
#endif
