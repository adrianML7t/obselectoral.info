"""Ingesta oficial del Informe de Resultados Provisionales 29N 2026 (Ministerio del Interior, PDF).

Extrae con precisión por coordenadas PDF (sin OCR):
- `public/data/provinces_2026.json`: las 52 circunscripciones del Congreso (350 escaños exactos).
- `public/data/municipal_2026.json`: todos los municipios de España cruzados con CUMUN e INE 2023.
- Actualiza `public/data/manifest.json` activando `2026.municipal_ready = true` (Fase 1 provisional).
"""

from __future__ import annotations

import json
import os
import re
import unicodedata
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from difflib import get_close_matches
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
RAW_PDF = ROOT / "raw_data" / "resultados-eleccionesprov26.pdf"
DATA_DIR = ROOT / "public" / "data"

# Columnas fijas (en puntos PDF) de los bloques municipales de 5 columnas (páginas 109-786)
MUNI_COL_BOUNDS: List[Tuple[float, float]] = [
    (115.0, 208.0),
    (208.0, 299.0),
    (299.0, 391.0),
    (391.0, 482.0),
    (482.0, 585.0),
]


def norm_text(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.upper().strip()
    s = re.sub(r"\s+", " ", s)
    return s


def norm_muni_key(name: str) -> str:
    """Normaliza nombres municipales tolerando inversión de artículos: 'ACEBEDA (LA)', 'ELIANA (L')' <-> 'L'Eliana'."""
    s = norm_text(name)
    # Convertir 'NOMBRE (LA)' / 'NOMBRE (L')' o 'NOMBRE, LA' ANTES de quitar apóstrofos
    m = re.match(r"^(.+?)\s*\((EL|LA|LOS|LAS|L'|L|ES|SA|SES|OS|AS|O|A|ELS|LES)\)\s*$", s)
    if m:
        s = f"{m.group(2)} {m.group(1)}"
    m2 = re.match(r"^(.+?),\s*(EL|LA|LOS|LAS|L'|L|ES|SA|SES|OS|AS|O|A|ELS|LES)\s*$", s)
    if m2:
        s = f"{m2.group(2)} {m2.group(1)}"
    s = s.replace("'", " ").replace("’", " ").replace("`", " ").replace("-", " ").replace(".", " ")
    s = re.sub(r"[^A-Z0-9 /]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_es_int(raw: str) -> Optional[int]:
    cleaned = raw.replace(".", "").replace("\xa0", "").strip()
    if cleaned.isdigit():
        return int(cleaned)
    return None


def parse_es_float(raw: str) -> Optional[float]:
    cleaned = raw.replace("%", "").replace("\xa0", "").replace("p.p.", "").replace("+", "").strip()
    cleaned = cleaned.replace(".", "").replace(",", ".")
    try:
        return float(cleaned)
    except ValueError:
        return None


def classify_party_2026(raw_name: str) -> str:
    """Mapea siglas oficiales del 29N 2026 al código canónico del observatorio."""
    n = norm_text(raw_name)
    compact = re.sub(r"[^A-Z0-9]+", "", n)

    if compact == "PP" or n == "PARTIDO POPULAR":
        return "PP"
    if n in {"PSOE", "PSC", "PSDEG-PSOE", "PSE-EE (PSOE)", "PSIB-PSOE", "PSN-PSOE"} or "PSOE" in n or n == "PSC":
        return "PSOE"
    if compact == "VOX":
        return "VOX"
    if compact in {"ERC", "ER"} or "ESQUERRA REPUBLICANA" in n:
        return "ERC"
    if (
        compact == "FA"
        or "FRENTE AMPLIO" in n
        or "FRONT AMPLI" in n
        or "FRONTE AMPLA" in n
        or "ARAMES-EU-MS" in n
        or "ARAMÉS-EU-MS" in raw_name.upper()
    ):
        return "FA"
    if "BILDU" in n:
        return "BILDU"
    if compact in {"JXCAT", "JUNTS"} or "JXCAT" in n or "JUNTS" in n:
        return "JUNTS"
    if "ADELANTE ANDALUCIA" in n:
        return "ADELANTE"
    if "COMPROMIS" in n:
        return "COMPROMIS"
    if compact == "BNG":
        return "BNG"
    if "PNV" in n:
        return "PNV"
    if "UPN" in n:
        return "UPN"
    if "CCA" in compact or "CANCCA" in compact or "COALICION CANARIA" in n:
        return "CCA"
    return "OTROS"


def extract_page_tokens(page: Any) -> List[Tuple[float, float, str]]:
    items: List[Tuple[float, float, str]] = []

    def visitor(text: str, cm: List[float], tm: List[float], _font_dict: Any, _font_size: float) -> None:
        if text and text.strip():
            x = round(float(cm[4]) + float(tm[4]), 1)
            y = round(float(cm[5]) + float(tm[5]), 1)
            items.append((y, x, text.strip()))

    page.extract_text(visitor_text=visitor)
    return items


def build_province_lookup(provinces_2023: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    lookup: Dict[str, Dict[str, Any]] = {}
    for p in provinces_2023:
        key = norm_text(p["province"])
        lookup[key] = p
        if "/" in key:
            for part in key.split("/"):
                lookup[part.strip()] = p
    # Alias habituales en informes del Ministerio del Interior
    aliases = {
        "ALACANT/ALICANTE": "03",
        "ALICANTE": "03",
        "ARABA/ALAVA": "01",
        "ASTURIAS": "33",
        "BALEARS, ILLES": "07",
        "ILLES BALEARS": "07",
        "BIZKAIA": "48",
        "CASTELLO/CASTELLON": "12",
        "CORUNA, A": "15",
        "A CORUNA": "15",
        "GIPUZKOA": "20",
        "GIRONA": "17",
        "LLEIDA": "25",
        "OURENSE": "32",
        "PALMAS, LAS": "35",
        "LAS PALMAS": "35",
        "RIOJA, LA": "26",
        "LA RIOJA": "26",
        "SANTA CRUZ DE TENERIFE": "38",
        "VALENCIA/VALENCIA": "46",
        "VALENCIA": "46",
    }
    by_code = {p["prov_code"]: p for p in provinces_2023}
    for alias, code in aliases.items():
        if code in by_code:
            lookup[alias] = by_code[code]
    return lookup


def parse_provinces_2026(reader: PdfReader, prov_lookup: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []

    for pno in range(57, 109):
        page = reader.pages[pno - 1]
        raw_text = page.extract_text() or ""
        tokens = extract_page_tokens(page)

        # Nombre de provincia
        header_line = next((t for _y, _x, t in tokens if t.startswith("España >")), "")
        prov_raw = header_line.split(">")[-1].strip() if ">" in header_line else ""
        ref = prov_lookup.get(norm_text(prov_raw))
        if ref is None:
            raise ValueError(f"Provincia no reconocida en p.{pno}: {prov_raw!r}")

        # Escaños totales de la circunscripción
        m_seats = re.search(r"(\d+)\s+DIPUTADO(?:S)?/(?:AS|A)\s+A\s+REPARTIR", raw_text)
        total_seats = int(m_seats.group(1)) if m_seats else int(ref["seats"])

        # Tabla de candidaturas (columna izquierda x < 300)
        y_start = next((y for y, x, t in tokens if t == "Candidaturas" and x < 100), None)
        y_end = next((y for y, x, t in tokens if t == "Participación" and x < 100 and y_start and y < y_start), -1.0)
        if y_start is None:
            raise ValueError(f"No se encontró cabecera Candidaturas en p.{pno} ({prov_raw})")

        row_buckets: Dict[float, List[Tuple[float, str]]] = defaultdict(list)
        for y, x, t in tokens:
            if y_end < y < y_start - 2.0 and x < 300.0:
                by = next((k for k in row_buckets if abs(k - y) < 3.0), y)
                row_buckets[by].append((x, t))

        votes_by_party: Dict[str, int] = defaultdict(int)
        seats_by_party: Dict[str, int] = defaultdict(int)
        minor_seat_holders: List[Dict[str, Any]] = []

        for by in sorted(row_buckets.keys(), reverse=True):
            cells = sorted(row_buckets[by], key=lambda item: item[0])
            name_parts = [t for x, t in cells if x < 160.0]
            seat_parts = [t for x, t in cells if 160.0 <= x < 210.0]
            vote_parts = [t for x, t in cells if 210.0 <= x < 260.0]
            if not name_parts or not seat_parts or not vote_parts:
                continue

            raw_party = "".join(name_parts) if len(name_parts) > 1 and len(name_parts[0]) <= 2 else " ".join(name_parts)
            seats_val = parse_es_int(seat_parts[0])
            votes_val = parse_es_int(vote_parts[0])
            if seats_val is None or votes_val is None:
                continue

            code = classify_party_2026(raw_party)
            votes_by_party[code] += votes_val
            if seats_val > 0:
                seats_by_party[code] += seats_val
                if code == "OTROS":
                    minor_seat_holders.append({"sigla": raw_party, "seats": seats_val, "votes": votes_val})

        # Bloque inferior de participación / votos válidos / blancos / nulos (y < y_end)
        lower_rows: Dict[float, List[Tuple[float, str]]] = defaultdict(list)
        for y, x, t in tokens:
            if 30.0 < y < y_end:
                by = next((k for k in lower_rows if abs(k - y) < 3.0), y)
                lower_rows[by].append((x, t))

        votes_cast = 0
        abstention = 0
        turnout_pct = 0.0
        null_votes = 0
        valid_votes = 0
        blank_votes = 0

        for by in sorted(lower_rows.keys(), reverse=True):
            cells = sorted(lower_rows[by], key=lambda item: item[0])
            left_cells = [(x, t) for x, t in cells if x < 300.0]
            right_cells = [(x, t) for x, t in cells if x >= 300.0]
            if not left_cells:
                continue
            label = left_cells[0][1]
            if label == "2026":
                # Fila: 2026 | 79,73 % | +16,81 p.p. | 740.016 || 2026 | 20,26 % | -16,81 p.p. | 188.091
                for _x, t in left_cells[1:]:
                    if "%" in t and turnout_pct == 0.0:
                        turnout_pct = parse_es_float(t) or 0.0
                    elif parse_es_int(t) is not None:
                        votes_cast = parse_es_int(t) or 0
                for _x, t in right_cells[1:]:
                    if parse_es_int(t) is not None:
                        abstention = parse_es_int(t) or 0
            elif label == "Votos nulos":
                nums = [parse_es_int(t) for _x, t in left_cells[1:] if parse_es_int(t) is not None]
                if nums:
                    null_votes = nums[0] or 0
            elif label == "Votos válidos":
                nums = [parse_es_int(t) for _x, t in left_cells[1:] if parse_es_int(t) is not None]
                if nums:
                    valid_votes = nums[0] or 0
            elif label == "En blanco":
                nums = [parse_es_int(t) for _x, t in left_cells[1:] if parse_es_int(t) is not None]
                if nums:
                    blank_votes = nums[0] or 0

        census = votes_cast + abstention
        if valid_votes == 0:
            valid_votes = sum(votes_by_party.values()) + blank_votes
        if turnout_pct == 0.0 and census > 0:
            turnout_pct = round((votes_cast / census) * 100.0, 2)

        named_votes = {k: v for k, v in votes_by_party.items() if k != "OTROS" and v > 0}
        winner = (
            max(named_votes.items(), key=lambda kv: kv[1])[0]
            if named_votes
            else (max(votes_by_party.items(), key=lambda kv: kv[1])[0] if votes_by_party else "OTROS")
        )

        prov_rec: Dict[str, Any] = {
            "prov_code": ref["prov_code"],
            "province": ref["province"],
            "ccaa": ref["ccaa"],
            "seats": total_seats,
            "census": census,
            "valid_votes": valid_votes,
            "blank_votes": blank_votes,
            "null_votes": null_votes,
            "turnout_pct": round(turnout_pct, 2),
            "winner": winner,
            "votes": {k: v for k, v in votes_by_party.items() if v > 0},
            "official_seats_by_party": {k: v for k, v in seats_by_party.items() if v > 0},
            "has_sections_layer": False,
            "ine": dict(ref["ine"]),
        }
        if minor_seat_holders:
            prov_rec["minor_seat_holders"] = minor_seat_holders

        assert sum(seats_by_party.values()) == total_seats, (
            f"Descuadre de escaños en {ref['province']}: {sum(seats_by_party.values())} != {total_seats}"
        )
        results.append(prov_rec)

    results.sort(key=lambda item: item["prov_code"])
    return results


def col_index_for_x(x: float) -> Optional[int]:
    for idx, (lo, hi) in enumerate(MUNI_COL_BOUNDS):
        if lo <= x < hi:
            return idx
    return None


def _extract_municipal_chunk(args: Tuple[str, int, int]) -> List[Tuple[int, str, str, Dict[str, Any]]]:
    """Worker paralelo: extrae bloques municipales crudos de un rango [start_pno, end_pno) del PDF."""
    pdf_path, start_pno, end_pno = args
    reader = PdfReader(pdf_path)
    out: List[Tuple[int, str, str, Dict[str, Any]]] = []

    for pno in range(start_pno, end_pno):
        page = reader.pages[pno - 1]
        tokens = extract_page_tokens(page)
        if not tokens:
            continue

        header_line = next((t for _y, _x, t in tokens if t.startswith("España >")), "")
        m_prov = re.search(r"Municipios de\s+(.+)$", header_line)
        if not m_prov:
            continue
        prov_raw = m_prov.group(1).strip()

        rows: Dict[float, List[Tuple[float, str]]] = defaultdict(list)
        for y, x, t in tokens:
            if 35.0 < y < 724.0:
                by = next((k for k in rows if abs(k - y) < 3.0), y)
                rows[by].append((x, t))

        ordered_ys = sorted(rows.keys(), reverse=True)
        tot_indices = [
            i for i, by in enumerate(ordered_ys) if any(x < 115.0 and t == "Totalizado" for x, t in rows[by])
        ]
        if not tot_indices:
            continue

        for b_pos, tot_i in enumerate(tot_indices):
            prev_end = tot_indices[b_pos - 1] if b_pos > 0 else -1
            name_lines: List[float] = []
            j = tot_i - 1
            while j > prev_end:
                if any(x < 115.0 for x, _t in rows[ordered_ys[j]]):
                    break
                name_lines.append(ordered_ys[j])
                j -= 1
            name_lines.reverse()

            tot_cols = sorted(
                {col_index_for_x(x) for x, _t in rows[ordered_ys[tot_i]] if x >= 115.0 and col_index_for_x(x) is not None}
            )
            if not tot_cols:
                continue

            col_names: Dict[int, str] = {}
            for col in tot_cols:
                parts: List[str] = []
                for ny in name_lines:
                    toks = [t for x, t in sorted(rows[ny]) if col_index_for_x(x) == col]
                    if toks:
                        parts.append(" ".join(toks))
                col_names[col] = " ".join(parts).strip()

            if b_pos + 1 < len(tot_indices):
                next_tot = tot_indices[b_pos + 1]
                block_end = next_tot
                while block_end - 1 > tot_i and not any(x < 115.0 for x, _t in rows[ordered_ys[block_end - 1]]):
                    block_end -= 1
            else:
                block_end = len(ordered_ys)

            col_data: Dict[int, Dict[str, Any]] = {
                col: {
                    "votes_cast": 0,
                    "abstention": 0,
                    "turnout_pct": 0.0,
                    "null_votes": 0,
                    "blank_votes": 0,
                    "votes": {},
                }
                for col in tot_cols
            }

            for r_i in range(tot_i + 1, block_end):
                cells = sorted(rows[ordered_ys[r_i]], key=lambda item: item[0])
                left_toks = [t for x, t in cells if x < 115.0]
                if not left_toks:
                    continue
                label = "".join(left_toks) if len(left_toks) > 1 and len(left_toks[0]) <= 2 else " ".join(left_toks)

                for col in tot_cols:
                    col_toks = [t for x, t in cells if col_index_for_x(x) == col]
                    if not col_toks:
                        continue
                    num_val = parse_es_int(col_toks[0])
                    pct_val = parse_es_float(col_toks[1]) if len(col_toks) > 1 and "%" in col_toks[1] else None
                    if num_val is None:
                        continue

                    cd = col_data[col]
                    if label == "Participación":
                        cd["votes_cast"] = num_val
                        if pct_val is not None:
                            cd["turnout_pct"] = pct_val
                    elif label == "Abstención":
                        cd["abstention"] = num_val
                    elif label == "Votos nulos":
                        cd["null_votes"] = num_val
                    elif label == "En blanco":
                        cd["blank_votes"] = num_val
                    elif num_val > 0:
                        party_code = classify_party_2026(label)
                        cd["votes"][party_code] = cd["votes"].get(party_code, 0) + num_val

            for col in tot_cols:
                mname_raw = col_names.get(col, "")
                # Ignorar subtablas de 'Distritos de MADRID/BARCELONA/MÁLAGA...' que el informe añade aparte
                if mname_raw and not norm_text(mname_raw).startswith("DISTRITOS DE "):
                    out.append((pno, prov_raw, mname_raw, col_data[col]))
    return out


# Cambios oficiales de denominación municipal 2023 -> 2026: (prov_code, clave_2026) -> cumun_2023
MUNI_RENAME_ALIASES: Dict[Tuple[str, str], str] = {
    ("03", "ALCOSSER"): "03007",
    ("10", "HIGUERA DE ALBALAT"): "10097",
    ("17", "CASTELL D ARO PLATJA D ARO I S AGARO"): "17048",
    ("17", "MASARAC I VILARNADAL"): "17100",
    ("17", "PALAMOS I SANT JOAN"): "17118",
    ("24", "VALLE DE ANCARES"): "24036",
    ("26", "LUMBRERAS DE CAMEROS"): "26091",
    ("31", "VAL DE GONI/GONERRI"): "31118",
    ("32", "A RUA"): "32072",
    ("36", "CANGAS DE MORRAZO"): "36008",
    ("43", "LA BISBAL DE MONTSANT"): "43027",
    ("46", "CASTELLO"): "46257",
}


def parse_municipal_2026(
    pdf_path: Path,
    prov_lookup: Dict[str, Dict[str, Any]],
    municipal_2023: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    muni23_by_cumun = {m["cumun"]: m for m in municipal_2023}
    muni23_by_prov: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)
    for m in municipal_2023:
        pcode = m["prov_code"]
        base_key = norm_muni_key(m["municipality"])
        muni23_by_prov[pcode][base_key] = m
        if "/" in base_key:
            for part in base_key.split("/"):
                part = part.strip()
                if part:
                    muni23_by_prov[pcode].setdefault(part, m)

    workers = min(8, os.cpu_count() or 4)
    start_p, end_p = 109, 787
    step = max(1, (end_p - start_p + workers - 1) // workers)
    chunks = [(str(pdf_path), p, min(end_p, p + step)) for p in range(start_p, end_p, step)]

    raw_rows: List[Tuple[int, str, str, Dict[str, Any]]] = []
    with ProcessPoolExecutor(max_workers=workers) as ex:
        for part_rows in ex.map(_extract_municipal_chunk, chunks):
            raw_rows.extend(part_rows)

    parsed_by_cumun: Dict[str, Dict[str, Any]] = {}
    unmatched: List[Tuple[str, str]] = []
    exact_matches = 0
    fuzzy_matches = 0

    for pno, prov_raw, mname_raw, cd in raw_rows:
        prov_ref = prov_lookup.get(norm_text(prov_raw))
        if prov_ref is None:
            raise ValueError(f"Provincia municipal no reconocida en p.{pno}: {prov_raw!r}")
        pcode = prov_ref["prov_code"]
        prov_map = muni23_by_prov[pcode]

        key = norm_muni_key(mname_raw)
        alias_cumun = MUNI_RENAME_ALIASES.get((pcode, key))
        ref_m = muni23_by_cumun.get(alias_cumun) if alias_cumun else prov_map.get(key)
        if ref_m is None and "/" in key:
            for part in key.split("/"):
                ref_m = prov_map.get(part.strip())
                if ref_m is not None:
                    break
        if ref_m is not None:
            exact_matches += 1
        else:
            candidates = get_close_matches(key, list(prov_map.keys()), n=1, cutoff=0.72)
            if candidates:
                ref_m = prov_map[candidates[0]]
                fuzzy_matches += 1
            elif pcode == "48" and key == "USANSOLO":
                # Municipio creado en 2024 por segregación de Galdakao (código INE 48916)
                ref_m = {
                    "cumun": "48916",
                    "prov_code": "48",
                    "municipality": "Usansolo",
                    "province": prov_ref["province"],
                    "ccaa": prov_ref["ccaa"],
                    "sections_count": 0,
                    "ine": {
                        "net_income_person": None,
                        "net_income_household": None,
                        "pct_age_18_29": None,
                        "pct_age_65_plus": None,
                        "pct_female": None,
                        "pct_higher_ed": None,
                        "pct_self_employed": None,
                        "pct_unemployed": None,
                    },
                }
                exact_matches += 1
            else:
                unmatched.append((pcode, mname_raw))
                continue

        census = cd["votes_cast"] + cd["abstention"]
        valid_votes = max(0, cd["votes_cast"] - cd["null_votes"])
        votes_dict = {k: v for k, v in cd["votes"].items() if v > 0}
        named_votes = {k: v for k, v in votes_dict.items() if k != "OTROS"}
        winner = (
            max(named_votes.items(), key=lambda kv: kv[1])[0]
            if named_votes
            else (max(votes_dict.items(), key=lambda kv: kv[1])[0] if votes_dict else "OTROS")
        )
        turnout = (
            cd["turnout_pct"]
            if cd["turnout_pct"] > 0
            else (round((cd["votes_cast"] / census) * 100.0, 2) if census > 0 else 0.0)
        )

        parsed_by_cumun[ref_m["cumun"]] = {
            "cumun": ref_m["cumun"],
            "prov_code": ref_m["prov_code"],
            "municipality": ref_m["municipality"],
            "province": ref_m["province"],
            "ccaa": ref_m["ccaa"],
            "sections_count": ref_m["sections_count"],
            "census": census,
            "valid_votes": valid_votes,
            "turnout_pct": round(turnout, 2),
            "winner": winner,
            "votes": votes_dict,
            "ine": dict(ref_m["ine"]),
            **({"lat": ref_m["lat"], "lng": ref_m["lng"]} if "lat" in ref_m and "lng" in ref_m else {}),
        }

    out = sorted(parsed_by_cumun.values(), key=lambda m: m["cumun"])
    stats = {
        "total": len(out),
        "exact_matches": exact_matches,
        "fuzzy_matches": fuzzy_matches,
        "unmatched": len(unmatched),
    }
    if unmatched:
        print(f"    [AVISO] {len(unmatched)} municipios sin enlace exacto (muestra: {unmatched[:10]})", flush=True)
    return out, stats


def main() -> None:
    if not RAW_PDF.exists():
        raise FileNotFoundError(f"No se encontró {RAW_PDF}")

    provinces_2023 = json.loads((DATA_DIR / "provinces_2023.json").read_text(encoding="utf-8"))
    municipal_2023 = json.loads((DATA_DIR / "municipal_2023.json").read_text(encoding="utf-8"))
    prov_lookup = build_province_lookup(provinces_2023)

    print(f"1/3 Abriendo PDF oficial provisional 29N 2026 ({RAW_PDF.name})...")
    reader = PdfReader(str(RAW_PDF))
    print(f"    {len(reader.pages)} páginas detectadas")

    print("2/3 Extrayendo las 52 provincias del Congreso (páginas 57-108)...")
    provinces_2026 = parse_provinces_2026(reader, prov_lookup)
    total_seats = sum(p["seats"] for p in provinces_2026)
    seats_by_party: Dict[str, int] = defaultdict(int)
    for p in provinces_2026:
        for k, v in p["official_seats_by_party"].items():
            seats_by_party[k] += v
    total_valid = sum(p["valid_votes"] for p in provinces_2026)
    total_blank = sum(p["blank_votes"] for p in provinces_2026)
    total_null = sum(p["null_votes"] for p in provinces_2026)
    total_census = sum(p["census"] for p in provinces_2026)
    print(
        f"    [OK] 52 provincias | {total_seats} escaños | válidos={total_valid:,} | "
        f"blancos={total_blank:,} | nulos={total_null:,} | censo={total_census:,}"
    )
    print("    Escaños por partido:", dict(sorted(seats_by_party.items(), key=lambda kv: -kv[1])))

    assert len(provinces_2026) == 52
    assert total_seats == 350
    assert total_valid == 28_290_539, f"Descuadre votos válidos nacionales: {total_valid}"
    assert total_blank == 359_232, f"Descuadre votos en blanco nacionales: {total_blank}"
    assert total_null == 303_309, f"Descuadre votos nulos nacionales: {total_null}"

    print("3/3 Extrayendo municipios del Congreso (páginas 109-786) en paralelo y enlazando con CUMUN + INE...", flush=True)
    municipal_2026, mstats = parse_municipal_2026(RAW_PDF, prov_lookup, municipal_2023)
    muni_valid_sum = sum(m["valid_votes"] for m in municipal_2026)
    print(
        f"    [OK] {mstats['total']} municipios (exact={mstats['exact_matches']}, fuzzy={mstats['fuzzy_matches']}, "
        f"unmatched={mstats['unmatched']}) | suma votos válidos={muni_valid_sum:,}"
    )

    (DATA_DIR / "provinces_2026.json").write_text(
        json.dumps(provinces_2026, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (DATA_DIR / "municipal_2026.json").write_text(
        json.dumps(municipal_2026, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    manifest_path = DATA_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["generated_at"] = "2026-12-01T00:25:00Z"
    manifest["is_demo_data"] = False
    manifest["elections"]["2026"] = {
        "label": "Generales 29N 2026 (Provisional 99,99% · Interior)",
        "municipal_ready": True,
        "sections_ready": False,
        "sections_partitioned": False,
        "cis_ready": False,
        "cis_study_id": "29N-POST",
        "cis_sample_size": 0,
        "municipalities_count": len(municipal_2026),
        "sections_count": 0,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("[LISTO] Generados provinces_2026.json, municipal_2026.json y actualizado manifest.json.")


if __name__ == "__main__":
    main()
