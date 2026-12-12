/* OSACAD native DWG bridge core (own code). Public LibreDWG API only. Linked statically with LibreDWG 0.15 (GPL-3.0). */
#include <stdio.h>
#include <string.h>
#include <stdlib.h>
#include <unistd.h>
#include <fcntl.h>
#include <dwg.h>
#include "out_dxf.h"
#include "osadwg.h"

static int exists(const char *p) { FILE *f = fopen(p, "rb"); if (f) { fclose(f); return 1; } return 0; }
/* the library reports problems on stderr; send them to a scratch file for the duration of one call so the caller can see every one */
static int cap_begin(const char *path) {
  int saved, fd; if (!path) return -1; fflush(stderr); saved = dup(2); if (saved < 0) return -1;
  fd = open(path, O_WRONLY | O_CREAT | O_TRUNC, 0600); if (fd < 0) { close(saved); return -1; }
  dup2(fd, 2); close(fd); return saved; }
static void cap_end(int saved) { if (saved < 0) return; fflush(stderr); dup2(saved, 2); close(saved); }

int osadwg_dwg_to_dxf(const char *in, const char *out, const char *msgs) {
  Dwg_Data d; Bit_Chain dat; int e, cap;
  if (!in || !out) return OSADWG_BADARG; if (exists(out)) return OSADWG_EXISTS;
  memset(&d, 0, sizeof d); memset(&dat, 0, sizeof dat); d.opts = 1; cap = cap_begin(msgs);
  e = dwg_read_file(in, &d);
  if (e < DWG_ERR_CRITICAL) {
    dat.version = d.header.version; dat.from_version = d.header.from_version; dat.fh = fopen(out, "wb");
    if (!dat.fh) e = DWG_ERR_IOERROR; else { int e2 = dwg_write_dxf(&dat, &d); fclose(dat.fh); if (e2 > e) e = e2; }
  }
  dwg_free(&d); cap_end(cap); return e; }

int osadwg_dxf_to_dwg(const char *in, const char *out, const char *msgs) {
  Dwg_Data d; int e, cap;
  if (!in || !out) return OSADWG_BADARG; if (exists(out)) return OSADWG_EXISTS;
  memset(&d, 0, sizeof d); d.opts = 1; d.header.version = R_2000; cap = cap_begin(msgs);
  e = dxf_read_file(in, &d);
  if (e < DWG_ERR_CRITICAL) {
    d.header.version = R_2000; if (d.header.from_version == R_INVALID) d.header.from_version = d.header.version;
    { int e2 = dwg_write_file(out, &d); if (e2 > e) e = e2; }
  }
  dwg_free(&d); cap_end(cap); return e; }
