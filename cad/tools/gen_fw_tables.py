#!/usr/bin/env python3
"""Generate cad/builtin_fwt.lsp from the manufacturer formwork tables (formwork-tables.json).

The tables are DATA. The logic that reads them lives in builtin_shut.lsp (SHFTAB), so a system can be
swapped by regenerating this file from a different JSON without touching a line of the LISP.

    python3 tools/gen_fw_tables.py tools/formwork-tables.json

Every spacing emitted here is a MAXIMUM PERMITTED value transcribed from the manufacturer's own PDF;
nothing is computed, rounded or interpolated.
"""
import json, sys, io

def lisp_str(s):
    return '"' + str(s).replace("\\", "\\\\").replace('"', '\\"') + '"'

def num(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        f = float(v)
        return ("%g" % f) if f != int(f) else str(int(f)) + ".0"
    try:
        return num(float(v))
    except Exception:
        return None

def rows_out(name, rows, note):
    body = " ".join("'(" + " ".join(r) + ")" for r in rows)
    return ";;; %s\n(setq %s\n  (list %s))\n\n" % (note, name, body)

def main(src, out):
    d = json.load(io.open(src, encoding="utf-8"))
    T, M = d["tables"], d["meta"]
    L = []
    L.append(";;; ============================================================\n")
    L.append(";;; FWT.LSP — جداول أنظمة الشدة المصنعية (بيانات فقط)\n")
    L.append(";;; مولّد آلياً من formwork-tables.json — متعدلش الملف ده بإيدك، عدّل الـJSON وأعد التوليد.\n")
    L.append(";;; المصادر: Doka Dokaflex 999776002 - 08/2024 · PERI TRIO Edition 01 | 2017 · PERI GT 24\n")
    L.append(";;; كل مسافة هنا حد أقصى مسموح من كتالوج المصنع. الحصر بيها تقدير شراء، مش تصميم.\n")
    L.append(";;; ============================================================\n\n")

    docs = M.get("documents") or []
    src_rows = []
    for i, dv in enumerate(docs if isinstance(docs, list) else docs.values()):
        if isinstance(dv, dict):
            nm = str(dv.get("system") or ("doc%d" % i)).upper().replace(" ", "_").replace("/", "_")
            txt = str(dv.get("title") or "")[:900]
        else:
            nm, txt = "DOC%d" % i, str(dv)[:900]
        src_rows.append("'(%s . %s)" % (lisp_str(nm), lisp_str(txt)))
    L.append(";;; المصادر كما وردت في ملف البيانات\n")
    L.append("(setq SHF:FW_SRC\n  (list %s))\n\n" % " ".join(src_rows))

    # --- Dokaflex 20 / XT: c (secondary), b (primary), a (props)
    for key, pref, label in [("dokaflex20", "DK20", "Dokaflex 20"), ("dokaflexXT", "DKXT", "Dokaflex XT")]:
        c = []
        for r in T[key + "_max_secondary_beam_spacing"]:
            v = num(r.get("max_secondary_beam_spacing_c_m"))
            if v is None:
                continue
            c.append([num(r.get("slab_thickness_cm")) or "0.0", lisp_str(r.get("sheeting")), lisp_str(r.get("deflection_limit")), v])
        L.append(rows_out("SHF:FW_%s_C" % pref, c,
                          "%s — أقصى تباعد عروق ثانوية c (سماكة سم، اللوح، حد الترخيم، c متر) — %s" % (label, "p.12" if pref == "DK20" else "p.14")))
        b = []
        for r in T[key + "_primary_beam_spacing"]:
            vb, vc = num(r.get("max_primary_beam_spacing_b_m")), num(r.get("secondary_beam_spacing_c_m"))
            if vb is None or vc is None:
                continue
            b.append([num(r.get("slab_thickness_cm")) or "0.0", vc, vb])
        L.append(rows_out("SHF:FW_%s_B" % pref, b, "%s — أقصى تباعد عروق رئيسية b (سماكة سم، c المستخدم، b متر)" % label))
        a = []
        for r in T[key + "_prop_spacing"]:
            va, vb = num(r.get("max_prop_spacing_a_m")), num(r.get("primary_beam_spacing_b_m"))
            if va is None or vb is None:
                continue
            a.append([num(r.get("slab_thickness_cm")) or "0.0", vb, va])
        L.append(rows_out("SHF:FW_%s_A" % pref, a, "%s — أقصى تباعد قوائم a (سماكة سم، b المستخدم، a متر)" % label))

    # --- Dokaflex 1-2-4 rules
    r124 = []
    for r in T["dokaflex_1_2_4_rules"]:
        v = num(r.get("value"))
        if v is None:
            continue
        r124.append([lisp_str(r.get("parameter")), v, lisp_str(r.get("unit")), lisp_str(r.get("source_page"))])
    L.append(rows_out("SHF:FW_124", r124, "Dokaflex 1-2-4 — قاعدة العلامات (البند، القيمة، الوحدة، الصفحة)"))

    # --- TRIO pressure table: the evenness column is NOT a pressure
    p = []
    for r in T["peri_trio_fresh_concrete_pressure"]:
        v = num(r.get("permitted_fresh_concrete_pressure_kN_per_m2"))
        if v is None:
            continue
        p.append([lisp_str(r.get("variant")), lisp_str(r.get("pressure_type")), v,
                  lisp_str(r.get("evenness_line_DIN_18202")), lisp_str(r.get("source_page"))])
    L.append(rows_out("SHF:FW_TRIO_P", p,
                      "PERI TRIO — الضغط المسموح (النوع، نوع الضغط، kN/m2، خط استواء DIN 18202، الصفحة) — العمود الرابع مش ضغط"))

    # --- GT 24 girder
    g = []
    for r in T["peri_gt24_girder"]:
        g.append([lisp_str(r.get("girder")), num(r.get("permitted_bearing_force_kN")), num(r.get("permitted_bending_moment_kNm")), num(r.get("weight_kg_per_m"))])
    L.append(rows_out("SHF:FW_GT24", g, "PERI GT 24 — قيم مميزة (الجيردر، قوة تحمل kN، عزم kNm، وزن kg/m)"))

    io.open(out, "w", encoding="utf-8").write("".join(L))
    print("wrote", out, "rows:", {k: len(v) for k, v in [("dk20_c", T["dokaflex20_max_secondary_beam_spacing"]), ("dk20_b", T["dokaflex20_primary_beam_spacing"]), ("dk20_a", T["dokaflex20_prop_spacing"])]})

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "tools/formwork-tables.json",
         sys.argv[2] if len(sys.argv) > 2 else "builtin_fwt.lsp")
