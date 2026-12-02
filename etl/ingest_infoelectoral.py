"""Parser CLI para resultados oficiales de Infoelectoral (Ministerio del Interior).

Soporta:
1. Directorio descomprimido o ZIP oficial de Infoelectoral con ficheros de ancho fijo:
   - `03*.DAT`: candidaturas (con código de acumulación nacional en pos. 226..232).
   - `05*.DAT` y `06*.DAT`: totales y votos por candidatura a nivel municipal (`CUMUN`).
   - `07*.DAT` y `08*.DAT`: totales, votos y escaños oficiales por provincia (52 circunscripciones, incluye CERA).
   - `09*.DAT` y `10*.DAT`: mesas electorales y votos por candidatura a nivel de sección censal (`CUSEC`).
2. CSV tabular de mesas/secciones para pruebas o extractos propios.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import zipfile
from pathlib import Path
from typing import Any, Dict, Iterable, List, Mapping, Optional, Tuple

try:
    from etl.common import (
        PARTY_ORDER,
        aggregate_sections_to_municipal,
        compute_winner,
        format_cusec,
        normalize_cusec,
        normalize_party,
    )
except ImportError:
    from common import (  # type: ignore[no-redef]
        PARTY_ORDER,
        aggregate_sections_to_municipal,
        compute_winner,
        format_cusec,
        normalize_cusec,
        normalize_party,
    )

CCAA_BY_INFOELECTORAL_CODE: Dict[str, str] = {
    "01": "Andalucía",
    "02": "Aragón",
    "03": "Principado de Asturias",
    "04": "Illes Balears",
    "05": "Canarias",
    "06": "Cantabria",
    "07": "Castilla-La Mancha",
    "08": "Castilla y León",
    "09": "Cataluña",
    "10": "Extremadura",
    "11": "Galicia",
    "12": "Comunidad de Madrid",
    "13": "Comunidad Foral de Navarra",
    "14": "País Vasco",
    "15": "Región de Murcia",
    "16": "La Rioja",
    "17": "Comunitat Valenciana",
    "18": "Ceuta",
    "19": "Melilla",
}


def _empty_ine() -> Dict[str, Optional[float]]:
    return {
        "net_income_person": None,
        "net_income_household": None,
        "pct_age_18_29": None,
        "pct_age_65_plus": None,
        "pct_female": None,
        "pct_higher_ed": None,
        "pct_self_employed": None,
        "pct_unemployed": None,
    }


def load_topojson_centroids(topo_path: Optional[Path]) -> Tuple[Dict[str, Tuple[float, float]], Dict[str, Tuple[float, float]]]:
    """Extrae centroides reales (lat, lng) por CUMUN y por provincia desde es-atlas TopoJSON."""
    if topo_path is None or not topo_path.exists():
        return {}, {}

    topo = json.loads(topo_path.read_text(encoding="utf-8"))
    transform = topo.get("transform") or {}
    scale = transform.get("scale", [1.0, 1.0])
    translate = transform.get("translate", [0.0, 0.0])

    decoded_arcs: List[List[Tuple[float, float]]] = []
    for arc in topo.get("arcs", []):
        x = 0.0
        y = 0.0
        pts: List[Tuple[float, float]] = []
        for dx, dy in arc:
            x += dx
            y += dy
            pts.append((x * scale[0] + translate[0], y * scale[1] + translate[1]))
        decoded_arcs.append(pts)

    def geom_centroid(geom: Mapping[str, Any]) -> Optional[Tuple[float, float]]:
        arcs_spec = geom.get("arcs")
        if not arcs_spec:
            return None
        ring_refs = arcs_spec[0] if geom.get("type") == "Polygon" else arcs_spec[0][0]
        sum_lng = 0.0
        sum_lat = 0.0
        count = 0
        for ref in ring_refs:
            idx = ref if ref >= 0 else ~ref
            pts = decoded_arcs[idx]
            for lng, lat in pts:
                sum_lng += lng
                sum_lat += lat
                count += 1
        if count == 0:
            return None
        return (round(sum_lat / count, 5), round(sum_lng / count, 5))

    mun_coords: Dict[str, Tuple[float, float]] = {}
    for g in topo.get("objects", {}).get("municipalities", {}).get("geometries", []):
        cid = str(g.get("id", "")).zfill(5)
        c = geom_centroid(g)
        if cid.isdigit() and c is not None:
            mun_coords[cid] = c

    prov_coords: Dict[str, Tuple[float, float]] = {}
    for g in topo.get("objects", {}).get("provinces", {}).get("geometries", []):
        pid = str(g.get("id", "")).zfill(2)
        c = geom_centroid(g)
        if pid.isdigit() and c is not None:
            prov_coords[pid] = c

    return mun_coords, prov_coords


def _open_dat_lines(source: Path, prefix: str) -> Optional[List[str]]:
    if source.is_dir():
        match = next((p for p in sorted(source.iterdir()) if p.is_file() and p.name.startswith(prefix) and p.name.upper().endswith(".DAT")), None)
        if match is None:
            return None
        return match.read_text(encoding="latin-1", errors="replace").splitlines()

    with zipfile.ZipFile(source, "r") as zf:
        match_name = next((n for n in sorted(zf.namelist()) if Path(n).name.startswith(prefix) and n.upper().endswith(".DAT")), None)
        if match_name is None:
            return None
        with zf.open(match_name, "r") as raw:
            return raw.read().decode("latin-1", errors="replace").splitlines()


def _parse_candidaturas(lines03: Iterable[str]) -> Tuple[Dict[str, str], Dict[str, str]]:
    """Devuelve (cand_code -> canonical_party, cand_code -> raw_sigla)."""
    siglas_by_code: Dict[str, str] = {}
    umbrella_by_code: Dict[str, str] = {}
    for line in lines03:
        if len(line) < 65:
            continue
        code = line[8:14].strip()
        sigla = line[14:64].strip()
        umbrella = line[226:232].strip() if len(line) >= 232 else code
        siglas_by_code[code] = sigla
        umbrella_by_code[code] = umbrella or code

    party_by_code: Dict[str, str] = {}
    for code, sigla in siglas_by_code.items():
        umbrella_sigla = siglas_by_code.get(umbrella_by_code.get(code, code), sigla)
        canonical = normalize_party(umbrella_sigla)
        if canonical == "OTROS":
            canonical = normalize_party(sigla)
        party_by_code[code] = canonical

    return party_by_code, siglas_by_code


def parse_official_provinces(source: Path) -> List[Dict[str, Any]]:
    """Parsea `03*`, `07*` y `08*` en registros provinciales oficiales (52 circunscripciones, incluye CERA)."""
    lines03 = _open_dat_lines(source, "03")
    lines07 = _open_dat_lines(source, "07")
    lines08 = _open_dat_lines(source, "08")
    if not (lines03 and lines07 and lines08):
        raise ValueError(f"Faltan ficheros 03*/07*/08* en {source}")

    party_by_code, siglas_by_code = _parse_candidaturas(lines03)

    provinces_map: Dict[str, Dict[str, Any]] = {}
    for line in lines07:
        if len(line) < 155:
            continue
        ccaa_code = line[9:11].strip()
        prov_code = line[11:13].strip()
        if not prov_code.isdigit() or prov_code == "99":
            continue
        name = line[14:64].strip()
        census_escr = int(line[85:93].strip() or 0)
        census_ine = int(line[77:85].strip() or 0)
        census = census_escr if census_escr > 0 else census_ine
        blank_votes = int(line[125:133].strip() or 0)
        null_votes = int(line[133:141].strip() or 0)
        cand_votes = int(line[141:149].strip() or 0)
        seats = int(line[149:155].strip() or 0)
        valid_votes = cand_votes + blank_votes
        total_voters = valid_votes + null_votes
        turnout_pct = round((total_voters / census) * 100.0, 2) if census > 0 else 0.0

        provinces_map[prov_code] = {
            "prov_code": prov_code,
            "province": name,
            "ccaa": CCAA_BY_INFOELECTORAL_CODE.get(ccaa_code, "España"),
            "seats": seats,
            "census": census,
            "valid_votes": valid_votes,
            "blank_votes": blank_votes,
            "null_votes": null_votes,
            "turnout_pct": turnout_pct,
            "votes": {},
            "official_seats_by_party": {},
            "minor_seat_holders": [],
            "has_sections_layer": False,
            "ine": {
                "net_income_person": None,
                "pct_age_65_plus": None,
            },
        }

    for line in lines08:
        if len(line) < 33:
            continue
        prov_code = line[11:13].strip()
        if prov_code not in provinces_map:
            continue
        cand_code = line[14:20].strip()
        votes_val = int(line[20:28].strip() or 0)
        seats_val = int(line[28:33].strip() or 0)
        party = party_by_code.get(cand_code, "OTROS")
        entry = provinces_map[prov_code]
        entry["votes"][party] = entry["votes"].get(party, 0) + votes_val
        if seats_val > 0:
            entry["official_seats_by_party"][party] = entry["official_seats_by_party"].get(party, 0) + seats_val
            if party == "OTROS":
                sigla = siglas_by_code.get(cand_code, "OTROS")
                entry["minor_seat_holders"].append({"sigla": sigla, "seats": seats_val, "votes": votes_val})

    out: List[Dict[str, Any]] = []
    for prov_code in sorted(provinces_map.keys()):
        entry = provinces_map[prov_code]
        ordered_votes = {p: int(entry["votes"][p]) for p in PARTY_ORDER if entry["votes"].get(p, 0) > 0}
        ordered_seats = {
            p: int(entry["official_seats_by_party"][p])
            for p in PARTY_ORDER
            if entry["official_seats_by_party"].get(p, 0) > 0
        }
        entry["votes"] = ordered_votes
        entry["official_seats_by_party"] = ordered_seats
        entry["winner"] = compute_winner(ordered_votes)
        if not entry["minor_seat_holders"]:
            del entry["minor_seat_holders"]
        out.append(entry)

    return out


def parse_official_municipalities(
    source: Path,
    provinces_by_code: Mapping[str, Mapping[str, Any]],
    coords_by_cumun: Optional[Mapping[str, Tuple[float, float]]] = None,
) -> List[Dict[str, Any]]:
    """Parsea `03*`, `05*` y `06*` en resultados oficiales por municipio (`CUMUN`)."""
    lines03 = _open_dat_lines(source, "03")
    lines05 = _open_dat_lines(source, "05")
    lines06 = _open_dat_lines(source, "06")
    if not (lines03 and lines05 and lines06):
        raise ValueError(f"Faltan ficheros 03*/05*/06* en {source}")

    party_by_code, _ = _parse_candidaturas(lines03)
    muni_map: Dict[str, Dict[str, Any]] = {}

    for line in lines05:
        if len(line) < 213:
            continue
        ccaa_code = line[9:11].strip()
        prov_code = line[11:13].strip()
        mun_code = line[13:16].strip()
        dist = line[16:18].strip()
        # Solo totales municipales (distrito '99'), excluyendo distritos internos y CERA (mun '999')
        if dist != "99" or not prov_code.isdigit() or prov_code == "99" or mun_code == "999":
            continue
        cumun = f"{prov_code}{mun_code}"
        name = line[18:118].strip()
        mesas = int(line[136:141].strip() or 0)
        census_escr = int(line[149:157].strip() or 0)
        census_ine = int(line[141:149].strip() or 0)
        census = census_escr if census_escr > 0 else census_ine
        blank_votes = int(line[189:197].strip() or 0)
        null_votes = int(line[197:205].strip() or 0)
        cand_votes = int(line[205:213].strip() or 0)
        valid_votes = cand_votes + blank_votes
        total_voters = valid_votes + null_votes
        turnout_pct = round((total_voters / census) * 100.0, 2) if census > 0 else 0.0

        prov_meta = provinces_by_code.get(prov_code)
        entry: Dict[str, Any] = {
            "cumun": cumun,
            "prov_code": prov_code,
            "municipality": name,
            "province": str(prov_meta["province"]) if prov_meta else f"Provincia {prov_code}",
            "ccaa": str(prov_meta["ccaa"]) if prov_meta else CCAA_BY_INFOELECTORAL_CODE.get(ccaa_code, "España"),
            "sections_count": mesas,
            "census": census,
            "valid_votes": valid_votes,
            "turnout_pct": turnout_pct,
            "votes": {},
            "ine": _empty_ine(),
        }
        if coords_by_cumun and cumun in coords_by_cumun:
            entry["lat"], entry["lng"] = coords_by_cumun[cumun]
        muni_map[cumun] = entry

    for line in lines06:
        if len(line) < 30:
            continue
        prov_code = line[9:11].strip()
        mun_code = line[11:14].strip()
        dist = line[14:16].strip()
        if dist != "99":
            continue
        cumun = f"{prov_code}{mun_code}"
        if cumun not in muni_map:
            continue
        cand_code = line[16:22].strip()
        votes_val = int(line[22:30].strip() or 0)
        party = party_by_code.get(cand_code, "OTROS")
        muni_map[cumun]["votes"][party] = muni_map[cumun]["votes"].get(party, 0) + votes_val

    out: List[Dict[str, Any]] = []
    for cumun in sorted(muni_map.keys()):
        entry = muni_map[cumun]
        ordered_votes = {p: int(entry["votes"][p]) for p in PARTY_ORDER if entry["votes"].get(p, 0) > 0}
        entry["votes"] = ordered_votes
        entry["winner"] = compute_winner(ordered_votes)
        out.append(entry)

    return out


def _parse_tabular_csv(handle: io.TextIOBase) -> List[Dict[str, Any]]:
    """Lee un CSV tabular de mesas/secciones y agrega por CUSEC."""
    reader = csv.DictReader(handle)
    sections_map: Dict[str, Dict[str, Any]] = {}

    for row in reader:
        if row.get("cusec"):
            cusec = normalize_cusec(row["cusec"])
        else:
            cusec = format_cusec(
                row["province"],
                row["municipality"],
                row["district"],
                row["section"],
            )
        cumun = cusec[:5]
        prov_code = cusec[:2]
        entry = sections_map.setdefault(
            cusec,
            {
                "cusec": cusec,
                "cumun": cumun,
                "prov_code": prov_code,
                "municipality": row.get("municipality_name") or row.get("municipality") or f"Municipio {cumun}",
                "province": row.get("province_name") or row.get("province") or f"Provincia {prov_code}",
                "ccaa": row.get("ccaa") or "España",
                "census": 0,
                "votes": {},
                "_mesas_seen": set(),
            },
        )
        mesa_id = row.get("mesa") or f"{cusec}-{len(entry['_mesas_seen'])}"
        if mesa_id not in entry["_mesas_seen"]:
            entry["_mesas_seen"].add(mesa_id)
            entry["census"] += int(float(row.get("census") or 0))

        party = normalize_party(row.get("party") or row.get("sigla"))
        votes = int(float(row.get("votes") or 0))
        entry["votes"][party] = entry["votes"].get(party, 0) + votes

    return _finalize_sections(sections_map)


def _parse_infoelectoral_sections(
    source: Path,
    muni_names: Optional[Mapping[str, Mapping[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Lee ficheros 03*, 09*, 10* (en ZIP o directorio) o CSV embebido."""
    if source.is_file() and source.suffix.lower() == ".zip":
        with zipfile.ZipFile(source, "r") as zf:
            csv_candidates = [n for n in zf.namelist() if n.lower().endswith(".csv")]
            if csv_candidates:
                with zf.open(csv_candidates[0], "r") as raw:
                    text = io.TextIOWrapper(raw, encoding="utf-8-sig", errors="replace")
                    return _parse_tabular_csv(text)

    lines03 = _open_dat_lines(source, "03")
    lines09 = _open_dat_lines(source, "09")
    lines10 = _open_dat_lines(source, "10")
    if not (lines03 and lines09 and lines10):
        raise ValueError(f"El origen {source} no contiene un CSV tabular ni el trío 03*/09*/10* de Infoelectoral.")

    party_by_code, _ = _parse_candidaturas(lines03)
    sections_map: Dict[str, Dict[str, Any]] = {}

    for line in lines09:
        if len(line) < 44:
            continue
        prov = line[11:13].strip()
        mun = line[13:16].strip()
        dist = line[16:18].strip()
        sec = line[18:22].strip()[:3]
        if not prov.isdigit() or prov == "99" or mun == "999":
            continue
        cusec = format_cusec(prov, mun, dist, sec)
        cumun = cusec[:5]
        meta = muni_names.get(cumun) if muni_names else None
        census_val = int(line[30:37].strip() or line[23:30].strip() or 0)
        entry = sections_map.setdefault(
            cusec,
            {
                "cusec": cusec,
                "cumun": cumun,
                "prov_code": prov,
                "municipality": str(meta["municipality"]) if meta else f"Municipio {cumun}",
                "province": str(meta["province"]) if meta else f"Provincia {prov}",
                "ccaa": str(meta["ccaa"]) if meta else "España",
                "census": 0,
                "votes": {},
            },
        )
        entry["census"] += census_val

    for line in lines10:
        if len(line) < 36:
            continue
        prov = line[11:13].strip()
        mun = line[13:16].strip()
        dist = line[16:18].strip()
        sec = line[18:22].strip()[:3]
        if not prov.isdigit() or prov == "99" or mun == "999":
            continue
        cusec = format_cusec(prov, mun, dist, sec)
        if cusec not in sections_map:
            continue
        cand_code = line[23:29].strip()
        votes_val = int(line[29:36].strip() or 0)
        party = party_by_code.get(cand_code, "OTROS")
        sections_map[cusec]["votes"][party] = sections_map[cusec]["votes"].get(party, 0) + votes_val

    return _finalize_sections(sections_map)


def _finalize_sections(sections_map: Mapping[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
    sections: List[Dict[str, Any]] = []
    for cusec in sorted(sections_map.keys()):
        raw = sections_map[cusec]
        ordered_votes = {p: int(raw["votes"][p]) for p in PARTY_ORDER if raw["votes"].get(p, 0) > 0}
        valid_votes = sum(ordered_votes.values())
        census = max(int(raw["census"]), valid_votes)
        turnout_pct = round((valid_votes / census) * 100.0, 2) if census > 0 else 0.0
        sections.append(
            {
                "cusec": cusec,
                "cumun": raw["cumun"],
                "prov_code": raw["prov_code"],
                "municipality": raw["municipality"],
                "province": raw["province"],
                "ccaa": raw["ccaa"],
                "census": census,
                "valid_votes": valid_votes,
                "turnout_pct": turnout_pct,
                "winner": compute_winner(ordered_votes),
                "votes": ordered_votes,
                "ine": _empty_ine(),
            }
        )
    return sections


def ingest_infoelectoral(
    input_path: Path,
    year: int,
    output_dir: Path,
    topo_path: Optional[Path] = None,
    write_sections: bool = True,
) -> Tuple[Path, Path]:
    """Ejecuta la ingesta oficial. Escribe `sections_{year}.json`, `municipal_{year}.json` y, si existen 07*/08*, `provinces_{year}.json`."""
    output_dir.mkdir(parents=True, exist_ok=True)
    mun_coords, prov_coords = load_topojson_centroids(topo_path)

    has_official_07 = (input_path.is_dir() or input_path.suffix.lower() == ".zip") and _open_dat_lines(input_path, "07") is not None
    has_official_05 = (input_path.is_dir() or input_path.suffix.lower() == ".zip") and _open_dat_lines(input_path, "05") is not None

    provinces_by_code: Dict[str, Dict[str, Any]] = {}
    if has_official_07:
        provinces = parse_official_provinces(input_path)
        for p in provinces:
            provinces_by_code[p["prov_code"]] = p
        prov_out = output_dir / f"provinces_{year}.json"
        prov_out.write_text(json.dumps(provinces, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        if prov_coords:
            geo_index = []
            for p in provinces:
                center = prov_coords.get(p["prov_code"], (40.4, -3.7))
                geo_index.append(
                    {
                        "prov_code": p["prov_code"],
                        "province": p["province"],
                        "ccaa": p["ccaa"],
                        "center": [center[0], center[1]],
                        "zoom": 9,
                        "geo_file": f"geo/{p['prov_code']}.geojson",
                        "sections_count": 0,
                    }
                )
            geo_dir = output_dir / "geo"
            geo_dir.mkdir(parents=True, exist_ok=True)
            (geo_dir / "index.json").write_text(json.dumps(geo_index, ensure_ascii=False, indent=2), encoding="utf-8")

    municipal_out = output_dir / f"municipal_{year}.json"
    sections_out = output_dir / f"sections_{year}.json"

    if has_official_05:
        municipal = parse_official_municipalities(input_path, provinces_by_code, coords_by_cumun=mun_coords)
        municipal_out.write_text(json.dumps(municipal, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        if write_sections and _open_dat_lines(input_path, "09") is not None:
            muni_by_cumun = {m["cumun"]: m for m in municipal}
            sections = _parse_infoelectoral_sections(input_path, muni_names=muni_by_cumun)
            sections_out.write_text(json.dumps(sections, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        return sections_out, municipal_out

    if input_path.suffix.lower() == ".zip" or input_path.is_dir():
        sections = _parse_infoelectoral_sections(input_path)
    else:
        with input_path.open("r", encoding="utf-8-sig") as f:
            sections = _parse_tabular_csv(f)

    municipal = aggregate_sections_to_municipal(sections, coords_by_cumun=mun_coords or None)
    sections_out.write_text(json.dumps(sections, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    municipal_out.write_text(json.dumps(municipal, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return sections_out, municipal_out


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingesta oficial de ficheros Infoelectoral a JSON por provincia, municipio y sección.")
    parser.add_argument("--input", required=True, type=Path, help="Directorio descomprimido, .zip o .csv de Infoelectoral.")
    parser.add_argument("--year", required=True, type=int, help="Año electoral (p. ej. 2023 o 2026).")
    parser.add_argument("--output-dir", default=Path("public/data"), type=Path, help="Directorio de salida.")
    parser.add_argument("--topo", default=None, type=Path, help="TopoJSON opcional de es-atlas para centroides municipales reales.")
    parser.add_argument("--skip-sections", action="store_true", help="Omitir escritura de sections_{year}.json.")
    args = parser.parse_args()

    sec_path, mun_path = ingest_infoelectoral(
        args.input,
        args.year,
        args.output_dir,
        topo_path=args.topo,
        write_sections=not args.skip_sections,
    )
    print(f"[OK] Ingesta completada en {args.output_dir} ({mun_path.name}, {sec_path.name if sec_path.exists() else 'sin secciones'})")


if __name__ == "__main__":
    main()
