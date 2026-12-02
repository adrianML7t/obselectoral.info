"""Pipeline oficial 100% real para Generales 23J 2023 (Infoelectoral + INE ADRH/Censo + Seccionado 2023).

Genera en `public/data/` exclusivamente datos oficiales verificables:
- `provinces_2023.json`: 52 provincias (350 escaños exactos, voto CERA, renta y paro INE 2023).
- `municipal_2023.json`: 8.131 municipios con votos oficiales, centroides IGN y renta/paro INE 2023.
- `sections/2023/{01..52}.json`: ~36.300 secciones censales particionadas por provincia con votos 09*/10* y renta/paro INE 2023.
- `geo/{01..52}.geojson`: polígonos reales del Seccionado INE 2023 proyectados de ETRS89 UTM 30N a WGS84 y simplificados.
- `geo/index.json` y `manifest.json` (`is_demo_data: false`).
"""

from __future__ import annotations

import argparse
import json
import math
import struct
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

try:
    from etl.ingest_infoelectoral import (
        _parse_infoelectoral_sections,
        load_topojson_centroids,
        parse_official_municipalities,
        parse_official_provinces,
    )
except ImportError:
    from ingest_infoelectoral import (  # type: ignore[no-redef]
        _parse_infoelectoral_sections,
        load_topojson_centroids,
        parse_official_municipalities,
        parse_official_provinces,
    )


def parse_ine_spanish_number(raw: Optional[str]) -> Optional[float]:
    """Parsea números de CSV del INE donde '.' es siempre separador de miles y ',' separador decimal."""
    if raw is None:
        return None
    text = raw.strip()
    if text in {"", ".", "..", "...", "-", "NA", "N/A", "null"}:
        return None
    normalized = text.replace(".", "").replace(",", ".")
    try:
        val = float(normalized)
        return None if (math.isnan(val) or math.isinf(val)) else val
    except ValueError:
        return None

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "raw_data"
DATA_DIR = ROOT / "public" / "data"

# Parámetros exactos GRS80 / ETRS89 UTM Huso 30N (EPSG:25830)
A = 6378137.0
F = 1.0 / 298.257222101
E2 = F * (2.0 - F)
EP2 = E2 / (1.0 - E2)
E1 = (1.0 - math.sqrt(1.0 - E2)) / (1.0 + math.sqrt(1.0 - E2))
K0 = 0.9996
LON0_RAD = math.radians(-3.0)
FALSE_EASTING = 500000.0


def utm30n_to_wgs84_array(xy: np.ndarray) -> np.ndarray:
    """Convierte vectorialmente un array Nx2 de ETRS89 UTM 30N (metros) a (lon, lat) WGS84."""
    dx = xy[:, 0] - FALSE_EASTING
    m = xy[:, 1] / K0
    mu = m / (A * (1.0 - E2 / 4.0 - 3.0 * E2 * E2 / 64.0 - 5.0 * (E2 ** 3) / 256.0))

    phi1 = (
        mu
        + (3.0 * E1 / 2.0 - 27.0 * (E1 ** 3) / 32.0) * np.sin(2.0 * mu)
        + (21.0 * (E1 ** 2) / 16.0 - 55.0 * (E1 ** 4) / 32.0) * np.sin(4.0 * mu)
        + (151.0 * (E1 ** 3) / 96.0) * np.sin(6.0 * mu)
        + (1097.0 * (E1 ** 4) / 512.0) * np.sin(8.0 * mu)
    )

    sin_phi1 = np.sin(phi1)
    cos_phi1 = np.cos(phi1)
    tan_phi1 = np.tan(phi1)
    denom = 1.0 - E2 * sin_phi1 * sin_phi1
    n1 = A / np.sqrt(denom)
    t1 = tan_phi1 * tan_phi1
    c1 = EP2 * cos_phi1 * cos_phi1
    r1 = A * (1.0 - E2) / (denom ** 1.5)
    d = dx / (n1 * K0)
    d2 = d * d
    d4 = d2 * d2

    lat = phi1 - (n1 * tan_phi1 / r1) * (
        d2 / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * EP2) * d4 / 24.0
        + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * EP2 - 3.0 * c1 * c1) * (d4 * d2) / 720.0
    )
    lon = LON0_RAD + (
        d
        - (1.0 + 2.0 * t1 + c1) * (d2 * d) / 6.0
        + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * EP2 + 24.0 * t1 * t1) * (d4 * d) / 120.0
    ) / cos_phi1

    out = np.empty_like(xy)
    out[:, 0] = np.round(np.degrees(lon), 4)
    out[:, 1] = np.round(np.degrees(lat), 4)
    return out


def thin_utm_ring(xy: np.ndarray, min_step_m: float) -> np.ndarray:
    """Adelgaza un anillo UTM en O(N) descartando vértices consecutivos a menos de `min_step_m` metros."""
    n = xy.shape[0]
    if n <= 6:
        return xy
    step_sq = min_step_m * min_step_m
    keep_idx = [0]
    lx = float(xy[0, 0])
    ly = float(xy[0, 1])
    for i in range(1, n - 1):
        px = float(xy[i, 0])
        py = float(xy[i, 1])
        dx = px - lx
        dy = py - ly
        if dx * dx + dy * dy >= step_sq:
            keep_idx.append(i)
            lx = px
            ly = py
    keep_idx.append(n - 1)
    if len(keep_idx) < 4:
        return xy
    return xy[keep_idx]


def parse_ine_adrh_2023(csv_path: Path) -> Tuple[Dict[str, Dict[str, float]], Dict[str, Dict[str, float]]]:
    """Extrae renta neta media por persona y por hogar (año 2023) para municipios (CUMUN) y secciones (CUSEC)."""
    muni_ine: Dict[str, Dict[str, float]] = {}
    sec_ine: Dict[str, Dict[str, float]] = {}

    if not csv_path.exists():
        return muni_ine, sec_ine

    with csv_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
        fh.readline()
        for line in fh:
            if ";2023;" not in line:
                continue
            parts = line.rstrip("\r\n").split(";")
            if len(parts) < 6 or parts[4] != "2023":
                continue
            ind = parts[3]
            if ind == "Renta neta media por persona":
                field = "net_income_person"
            elif ind == "Renta neta media por hogar":
                field = "net_income_household"
            else:
                continue

            val = parse_ine_spanish_number(parts[5])
            if val is None:
                continue

            sec_col = parts[2].strip()
            dist_col = parts[1].strip()
            mun_col = parts[0].strip()

            if sec_col:
                code = sec_col.split(" ", 1)[0]
                if len(code) == 10 and code.isdigit():
                    sec_ine.setdefault(code, {})[field] = int(round(val))
            elif not dist_col and mun_col:
                code = mun_col.split(" ", 1)[0]
                if len(code) == 5 and code.isdigit():
                    muni_ine.setdefault(code, {})[field] = int(round(val))

    return muni_ine, sec_ine


def parse_ine_activity_2023(
    csv_path: Optional[Path],
) -> Tuple[Dict[str, float], Dict[str, float], Dict[str, float]]:
    """Extrae tasa de paro real 2023 = Parado / (Ocupado + Parado) * 100 por provincia, municipio y sección."""
    if csv_path is None or not csv_path.exists():
        return {}, {}, {}

    prov_acc: Dict[str, Dict[str, float]] = {}
    muni_acc: Dict[str, Dict[str, float]] = {}
    sec_acc: Dict[str, Dict[str, float]] = {}

    with csv_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
        fh.readline()
        for line in fh:
            if ";Total;" not in line or ";2023;" not in line:
                continue
            parts = line.rstrip("\r\n").split(";")
            if len(parts) < 8 or parts[4] != "Total" or parts[6] != "2023":
                continue
            rel = parts[5]
            if rel not in ("Ocupado/a", "Parado/a"):
                continue
            val = parse_ine_spanish_number(parts[7])
            if val is None:
                continue

            key = "occ" if rel == "Ocupado/a" else "unemp"
            prov_col = parts[1].strip()
            mun_col = parts[2].strip()
            sec_col = parts[3].strip()

            if sec_col:
                code = sec_col.split(" ", 1)[0]
                if len(code) == 10 and code.isdigit():
                    sec_acc.setdefault(code, {})[key] = val
            elif mun_col:
                code = mun_col.split(" ", 1)[0]
                if len(code) == 5 and code.isdigit():
                    muni_acc.setdefault(code, {})[key] = val
            elif prov_col:
                code = prov_col.split(" ", 1)[0]
                if len(code) == 2 and code.isdigit():
                    prov_acc.setdefault(code, {})[key] = val

    def to_rate(acc: Dict[str, Dict[str, float]]) -> Dict[str, float]:
        out: Dict[str, float] = {}
        for code, d in acc.items():
            occ = d.get("occ", 0.0)
            unemp = d.get("unemp", 0.0)
            active = occ + unemp
            if active > 0:
                out[code] = round((unemp / active) * 100.0, 1)
        return out

    return to_rate(prov_acc), to_rate(muni_acc), to_rate(sec_acc)


def parse_ine_self_employed_2023(
    csv_path: Optional[Path],
) -> Tuple[Dict[str, float], Dict[str, float], Dict[str, float]]:
    """Extrae % de trabajadores por cuenta propia (autónomos) 2023 sobre total ocupados por provincia, municipio y sección."""
    if csv_path is None or not csv_path.exists():
        return {}, {}, {}

    prov_acc: Dict[str, Dict[str, float]] = {}
    muni_acc: Dict[str, Dict[str, float]] = {}
    sec_acc: Dict[str, Dict[str, float]] = {}

    with csv_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
        fh.readline()
        for line in fh:
            if ";Total;" not in line or ";2023;" not in line:
                continue
            parts = line.rstrip("\r\n").split(";")
            if len(parts) < 8 or parts[4] != "Total" or parts[6] != "2023":
                continue
            sit = parts[5].strip()
            if sit == "Total":
                key = "tot"
            elif sit == "Trabajador por cuenta propia":
                key = "self"
            else:
                continue

            val = parse_ine_spanish_number(parts[7])
            if val is None:
                continue

            prov_col = parts[1].strip()
            mun_col = parts[2].strip()
            sec_col = parts[3].strip()

            if sec_col:
                code = sec_col.split(" ", 1)[0]
                if len(code) == 10 and code.isdigit():
                    sec_acc.setdefault(code, {})[key] = val
            elif mun_col:
                code = mun_col.split(" ", 1)[0]
                if len(code) == 5 and code.isdigit():
                    muni_acc.setdefault(code, {})[key] = val
            elif prov_col:
                code = prov_col.split(" ", 1)[0]
                if len(code) == 2 and code.isdigit():
                    prov_acc.setdefault(code, {})[key] = val

    def to_rate(acc: Dict[str, Dict[str, float]]) -> Dict[str, float]:
        out: Dict[str, float] = {}
        for code, d in acc.items():
            tot = d.get("tot", 0.0)
            self_emp = d.get("self", 0.0)
            if tot > 0:
                out[code] = round((self_emp / tot) * 100.0, 1)
        return out

    return to_rate(prov_acc), to_rate(muni_acc), to_rate(sec_acc)


def convert_shapefile_to_provincial_geojsons(
    shp_path: Path,
    geo_dir: Path,
    tol_meters: float = 40.0,
) -> Dict[str, Dict[str, Any]]:
    """Convierte el Shapefile oficial del INE 2023 en 52 GeoJSON provinciales simplificados en WGS84."""
    dbf_path = shp_path.with_suffix(".dbf")
    geo_dir.mkdir(parents=True, exist_ok=True)

    features_by_prov: Dict[str, List[Dict[str, Any]]] = {}
    bounds_by_prov: Dict[str, List[float]] = {}

    with dbf_path.open("rb") as df, shp_path.open("rb") as sf:
        hdr = df.read(32)
        num_rec, hdr_len, rec_len = struct.unpack("<IHH", hdr[4:12])
        fields: List[Tuple[str, int, int]] = []
        offset = 1
        while True:
            b = df.read(32)
            if not b or b[0] == 0x0D:
                break
            name = b[:11].split(b"\x00")[0].decode("latin-1")
            flen = b[16]
            fields.append((name, offset, flen))
            offset += flen
        field_pos = {name: (off, flen) for name, off, flen in fields}

        df.seek(hdr_len)
        sf.seek(100)

        for _ in range(num_rec):
            drec = df.read(rec_len)
            rhdr = sf.read(8)
            if len(rhdr) < 8:
                break
            _, rlen = struct.unpack(">II", rhdr)
            body = sf.read(rlen * 2)

            def get_field(fname: str) -> str:
                off, flen = field_pos[fname]
                return drec[off : off + flen].decode("latin-1", errors="replace").strip()

            cusec = get_field("CUSEC")
            cumun = get_field("CUMUN")
            cpro = get_field("CPRO").zfill(2)
            npro = get_field("NPRO")
            nca = get_field("NCA")
            nmun = get_field("NMUN")

            stype = struct.unpack("<I", body[:4])[0]
            if stype != 5:  # Polygon
                continue

            num_parts, num_points = struct.unpack("<II", body[36:44])
            parts = list(struct.unpack(f"<{num_parts}I", body[44 : 44 + 4 * num_parts]))
            pts_offset = 44 + 4 * num_parts
            pts_arr = np.frombuffer(body, dtype="<f8", count=num_points * 2, offset=pts_offset).reshape((num_points, 2))

            rings_wgs: List[List[List[float]]] = []
            for p_idx in range(num_parts):
                start = parts[p_idx]
                end = parts[p_idx + 1] if p_idx + 1 < num_parts else num_points
                if end - start < 4:
                    continue
                thinned = thin_utm_ring(pts_arr[start:end], tol_meters)
                wgs = utm30n_to_wgs84_array(thinned)
                ring_wgs = wgs.tolist()
                if ring_wgs[0] != ring_wgs[-1]:
                    ring_wgs.append(ring_wgs[0])
                if len(ring_wgs) >= 4:
                    rings_wgs.append(ring_wgs)

            if not rings_wgs:
                continue

            # Actualizar bbox provincial para centrar el mapa al elegir provincia
            b_prov = bounds_by_prov.setdefault(cpro, [180.0, 90.0, -180.0, -90.0])
            for lon, lat in rings_wgs[0]:
                if lon < b_prov[0]:
                    b_prov[0] = lon
                if lat < b_prov[1]:
                    b_prov[1] = lat
                if lon > b_prov[2]:
                    b_prov[2] = lon
                if lat > b_prov[3]:
                    b_prov[3] = lat

            geometry: Dict[str, Any] = (
                {"type": "Polygon", "coordinates": rings_wgs}
                if len(rings_wgs) == 1
                else {"type": "MultiPolygon", "coordinates": [[r] for r in rings_wgs]}
            )

            features_by_prov.setdefault(cpro, []).append(
                {
                    "type": "Feature",
                    "properties": {
                        "cusec": cusec,
                        "cumun": cumun,
                        "prov_code": cpro,
                        "municipality": nmun,
                        "province": npro,
                        "ccaa": nca,
                    },
                    "geometry": geometry,
                }
            )

    summary: Dict[str, Dict[str, Any]] = {}
    total_size = 0
    for cpro in sorted(features_by_prov.keys()):
        feats = features_by_prov[cpro]
        out_path = geo_dir / f"{cpro}.geojson"
        fc = {"type": "FeatureCollection", "features": feats}
        out_path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        total_size += out_path.stat().st_size
        b = bounds_by_prov[cpro]
        center_lat = round((b[1] + b[3]) / 2.0, 4)
        center_lng = round((b[0] + b[2]) / 2.0, 4)
        span = max(b[2] - b[0], b[3] - b[1])
        zoom = 12 if span < 0.2 else 10 if span < 1.2 else 9
        summary[cpro] = {
            "sections_count": len(feats),
            "center": [center_lat, center_lng],
            "zoom": zoom,
            "bytes": out_path.stat().st_size,
        }

    print(f"[OK] Generados {len(summary)} GeoJSON provinciales ({total_size / (1024 * 1024):.2f} MB total)")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-geo", action="store_true", help="Reutiliza los GeoJSON provinciales ya generados.")
    args = parser.parse_args()

    mesa_dir = RAW_DIR / "02202307_MESA"
    topo_path = RAW_DIR / "es_atlas_municipalities.topo.json"
    adrh_path = RAW_DIR / "INE" / "Med-Mediana30824.csv"
    act_path = next(iter((RAW_DIR / "INE").glob("*66595.csv")), None)
    self_emp_path = next(iter(RAW_DIR.glob("*70006.csv")), None) or next(iter((RAW_DIR / "INE").glob("*70006.csv")), None)
    shp_path = RAW_DIR / "seccionado_2023" / "España_Seccionado2023_ETRS89H30" / "SECC_CE_20230101.shp"

    print("1/5 Parseando INE ADRH 2023 (renta por municipio y sección)...")
    muni_adrh, sec_adrh = parse_ine_adrh_2023(adrh_path)
    print(f"    ADRH 2023 -> {len(muni_adrh)} municipios, {len(sec_adrh)} secciones")

    print("2/5 Parseando INE Censo 2023 (tasa de paro real por provincia, municipio y sección)...")
    prov_unemp, muni_unemp, sec_unemp = parse_ine_activity_2023(act_path)
    print(f"    Actividad 2023 -> {len(prov_unemp)} prov., {len(muni_unemp)} mun., {len(sec_unemp)} secciones")

    print("3/5 Parseando INE Censo 2023 (% trabajadores autónomos por provincia, municipio y sección)...")
    prov_self, muni_self, sec_self = parse_ine_self_employed_2023(self_emp_path)
    print(f"    Autónomos 2023 -> {len(prov_self)} prov., {len(muni_self)} mun., {len(sec_self)} secciones")

    if args.skip_geo and (DATA_DIR / "geo" / "index.json").exists():
        print("4/5 Reutilizando los 52 GeoJSON provinciales existentes...")
        existing_idx = json.loads((DATA_DIR / "geo" / "index.json").read_text(encoding="utf-8"))
        geo_summary = {
            item["prov_code"]: {
                "sections_count": item["sections_count"],
                "center": item["center"],
                "zoom": item["zoom"],
            }
            for item in existing_idx
        }
    else:
        print("4/5 Convirtiendo Shapefile oficial 2023 (36.462 secciones) a 52 GeoJSON provinciales...")
        geo_summary = convert_shapefile_to_provincial_geojsons(shp_path, DATA_DIR / "geo", tol_meters=40.0)

    print("5/5 Parseando Infoelectoral 23J 2023 (provincias, municipios y secciones) + cruce INE...")
    mun_coords, _ = load_topojson_centroids(topo_path)
    provinces = parse_official_provinces(mesa_dir)
    provinces_by_code = {p["prov_code"]: p for p in provinces}

    municipal = parse_official_municipalities(mesa_dir, provinces_by_code, coords_by_cumun=mun_coords)
    for m in municipal:
        cumun = m["cumun"]
        if cumun in muni_adrh:
            m["ine"]["net_income_person"] = muni_adrh[cumun].get("net_income_person")
            m["ine"]["net_income_household"] = muni_adrh[cumun].get("net_income_household")
        if cumun in muni_unemp:
            m["ine"]["pct_unemployed"] = muni_unemp[cumun]
        if cumun in muni_self:
            m["ine"]["pct_self_employed"] = muni_self[cumun]

    muni_by_cumun = {m["cumun"]: m for m in municipal}
    sections = _parse_infoelectoral_sections(mesa_dir, muni_names=muni_by_cumun)

    sections_by_prov: Dict[str, List[Dict[str, Any]]] = {}
    income_weighted_by_prov: Dict[str, Tuple[float, float]] = {}
    matched_income = 0
    matched_unemp = 0
    matched_self = 0

    for s in sections:
        cusec = s["cusec"]
        if cusec in sec_adrh:
            s["ine"]["net_income_person"] = sec_adrh[cusec].get("net_income_person")
            s["ine"]["net_income_household"] = sec_adrh[cusec].get("net_income_household")
            if s["ine"]["net_income_person"] is not None:
                matched_income += 1
                num, den = income_weighted_by_prov.get(s["prov_code"], (0.0, 0.0))
                w = float(s["census"])
                income_weighted_by_prov[s["prov_code"]] = (num + s["ine"]["net_income_person"] * w, den + w)
        if cusec in sec_unemp:
            s["ine"]["pct_unemployed"] = sec_unemp[cusec]
            matched_unemp += 1
        if cusec in sec_self:
            s["ine"]["pct_self_employed"] = sec_self[cusec]
            matched_self += 1
        sections_by_prov.setdefault(s["prov_code"], []).append(s)

    sec_dir = DATA_DIR / "sections" / "2023"
    sec_dir.mkdir(parents=True, exist_ok=True)
    for prov_code, prov_secs in sorted(sections_by_prov.items()):
        (sec_dir / f"{prov_code}.json").write_text(
            json.dumps(prov_secs, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    for p in provinces:
        code = p["prov_code"]
        p["has_sections_layer"] = code in geo_summary and code in sections_by_prov
        num, den = income_weighted_by_prov.get(code, (0.0, 0.0))
        if den > 0:
            p["ine"]["net_income_person"] = int(round(num / den))
        if code in prov_unemp:
            p["ine"]["pct_unemployed"] = prov_unemp[code]
        if code in prov_self:
            p["ine"]["pct_self_employed"] = prov_self[code]

    (DATA_DIR / "provinces_2023.json").write_text(
        json.dumps(provinces, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (DATA_DIR / "municipal_2023.json").write_text(
        json.dumps(municipal, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    geo_index = []
    for p in provinces:
        code = p["prov_code"]
        ginfo = geo_summary.get(code, {"sections_count": 0, "center": [40.4, -3.7], "zoom": 9})
        geo_index.append(
            {
                "prov_code": code,
                "province": p["province"],
                "ccaa": p["ccaa"],
                "center": ginfo["center"],
                "zoom": ginfo["zoom"],
                "geo_file": f"geo/{code}.geojson",
                "sections_count": len(sections_by_prov.get(code, [])),
            }
        )
    (DATA_DIR / "geo" / "index.json").write_text(
        json.dumps(geo_index, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    manifest = {
        "generated_at": "2026-11-29T03:15:00Z",
        "is_demo_data": False,
        "coverage": {
            "provinces": len(provinces),
            "municipalities": len(municipal),
            "sections": len(sections),
        },
        "elections": {
            "2023": {
                "label": "Generales 23J 2023 (Oficial Infoelectoral + INE)",
                "municipal_ready": True,
                "sections_ready": True,
                "sections_partitioned": True,
                "cis_ready": False,
                "cis_study_id": "3420",
                "cis_sample_size": 0,
                "municipalities_count": len(municipal),
                "sections_count": len(sections),
            },
            "2026": {
                "label": "Generales 29N 2026 (Pendiente)",
                "municipal_ready": False,
                "sections_ready": False,
                "cis_ready": False,
                "cis_study_id": "29N-POST",
                "cis_sample_size": 0,
                "municipalities_count": 0,
                "sections_count": 0,
            },
        },
        "ine_reference": {
            "adrh_year": 2023,
            "census_year": 2023,
        },
    }
    (DATA_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(
        f"[LISTO] {len(provinces)} provincias, {len(municipal)} municipios, {len(sections)} secciones "
        f"(renta INE en {matched_income} sec., paro INE en {matched_unemp} sec., autónomos INE en {matched_self} sec.)"
    )


if __name__ == "__main__":
    main()
