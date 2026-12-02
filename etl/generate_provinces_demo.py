"""Genera GeoJSON simplificado de las 52 provincias y dataset provincial demo (23J 2023 y 29N 2026)."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "data"
GEO_DIR = DATA_DIR / "geo"

SEED = 2026112952
SECTIONS_AVAILABLE_PROVS = {"08", "15", "28", "29", "41", "46", "48", "50"}

# (prov_code, name, ccaa, seats_loreg, census_est, income_est, pct65_est, profile_2023)
# profile_2023: dict con pesos relativos realistas por partido sobre voto valido
PROVINCES_META: List[Tuple[str, str, str, int, int, int, float, Dict[str, float]]] = [
    ("01", "Araba/Álava", "País Vasco", 4, 252000, 21900, 22.8, {"PSOE": 27.6, "BILDU": 19.6, "PNV": 16.6, "PP": 17.8, "SUMAR": 12.7, "VOX": 3.9, "OTROS": 1.8}),
    ("02", "Albacete", "Castilla-La Mancha", 4, 308000, 14600, 21.8, {"PP": 39.9, "PSOE": 34.4, "VOX": 16.6, "SUMAR": 7.2, "OTROS": 1.9}),
    ("03", "Alicante", "Comunitat Valenciana", 12, 1309000, 14200, 20.4, {"PP": 36.7, "PSOE": 32.0, "VOX": 16.3, "SUMAR": 12.9, "OTROS": 2.1}),
    ("04", "Almería", "Andalucía", 6, 513000, 12900, 16.1, {"PP": 41.0, "PSOE": 29.0, "VOX": 21.3, "SUMAR": 6.7, "OTROS": 2.0}),
    ("05", "Ávila", "Castilla y León", 3, 136000, 15100, 27.9, {"PP": 43.3, "PSOE": 27.4, "VOX": 15.4, "SUMAR": 5.1, "OTROS": 8.8}),
    ("06", "Badajoz", "Extremadura", 5, 554000, 12700, 21.4, {"PSOE": 39.2, "PP": 37.8, "VOX": 13.7, "SUMAR": 6.8, "OTROS": 2.5}),
    ("07", "Illes Balears", "Illes Balears", 8, 828000, 17300, 16.8, {"PP": 35.6, "PSOE": 30.2, "SUMAR": 16.6, "VOX": 15.2, "OTROS": 2.4}),
    ("08", "Barcelona", "Cataluña", 32, 4196000, 19400, 20.1, {"PSOE": 35.7, "SUMAR": 15.2, "PP": 13.8, "ERC": 12.3, "JUNTS": 9.7, "VOX": 7.6, "OTROS": 5.7}),
    ("09", "Burgos", "Castilla y León", 4, 297000, 18100, 25.4, {"PP": 40.6, "PSOE": 34.4, "VOX": 12.8, "SUMAR": 8.5, "OTROS": 3.7}),
    ("10", "Cáceres", "Extremadura", 4, 336000, 13400, 24.7, {"PSOE": 38.9, "PP": 38.0, "VOX": 13.6, "SUMAR": 6.9, "OTROS": 2.6}),
    ("11", "Cádiz", "Andalucía", 9, 1005000, 13600, 18.2, {"PP": 34.8, "PSOE": 33.2, "VOX": 15.2, "SUMAR": 12.9, "OTROS": 3.9}),
    ("12", "Castellón", "Comunitat Valenciana", 5, 429000, 15200, 20.3, {"PP": 35.2, "PSOE": 32.7, "VOX": 15.9, "SUMAR": 14.3, "OTROS": 1.9}),
    ("13", "Ciudad Real", "Castilla-La Mancha", 5, 392000, 14000, 22.1, {"PP": 40.5, "PSOE": 35.4, "VOX": 16.3, "SUMAR": 6.2, "OTROS": 1.6}),
    ("14", "Córdoba", "Andalucía", 6, 646000, 13300, 21.1, {"PP": 37.9, "PSOE": 32.1, "VOX": 13.9, "SUMAR": 13.7, "OTROS": 2.4}),
    ("15", "A Coruña", "Galicia", 8, 922000, 16900, 25.8, {"PP": 43.1, "PSOE": 28.2, "SUMAR": 12.2, "BNG": 10.0, "VOX": 5.1, "OTROS": 1.4}),
    ("16", "Cuenca", "Castilla-La Mancha", 3, 153000, 14200, 25.1, {"PP": 39.8, "PSOE": 37.4, "VOX": 15.6, "SUMAR": 5.5, "OTROS": 1.7}),
    ("17", "Girona", "Cataluña", 6, 539000, 17100, 19.3, {"PSOE": 28.9, "JUNTS": 19.6, "ERC": 14.7, "SUMAR": 11.1, "PP": 9.7, "VOX": 7.0, "OTROS": 9.0}),
    ("18", "Granada", "Andalucía", 7, 761000, 13800, 19.7, {"PP": 37.0, "PSOE": 33.0, "VOX": 16.1, "SUMAR": 11.6, "OTROS": 2.3}),
    ("19", "Guadalajara", "Castilla-La Mancha", 3, 196000, 16400, 16.5, {"PP": 36.3, "PSOE": 33.0, "VOX": 19.2, "SUMAR": 9.3, "OTROS": 2.2}),
    ("20", "Gipuzkoa/Guipúzcoa", "País Vasco", 6, 557000, 22400, 23.6, {"BILDU": 30.6, "PSOE": 23.4, "PNV": 22.7, "SUMAR": 10.6, "PP": 8.7, "VOX": 2.2, "OTROS": 1.8}),
    ("21", "Huelva", "Andalucía", 5, 405000, 13100, 18.0, {"PSOE": 36.0, "PP": 36.4, "VOX": 14.6, "SUMAR": 10.4, "OTROS": 2.6}),
    ("22", "Huesca", "Aragón", 3, 173000, 16900, 22.9, {"PP": 38.2, "PSOE": 33.6, "VOX": 12.6, "SUMAR": 11.4, "OTROS": 4.2}),
    ("23", "Jaén", "Andalucía", 5, 521000, 12500, 21.8, {"PP": 37.3, "PSOE": 36.3, "VOX": 14.8, "SUMAR": 8.0, "OTROS": 3.6}),
    ("24", "León", "Castilla y León", 4, 424000, 15900, 28.4, {"PP": 36.9, "PSOE": 33.6, "VOX": 12.9, "SUMAR": 6.7, "OTROS": 9.9}),
    ("25", "Lleida", "Cataluña", 4, 304000, 16700, 20.6, {"PSOE": 29.5, "ERC": 18.7, "JUNTS": 18.0, "PP": 12.9, "SUMAR": 7.9, "VOX": 6.9, "OTROS": 6.1}),
    ("26", "La Rioja", "La Rioja", 4, 236000, 16800, 22.3, {"PP": 45.6, "PSOE": 35.7, "VOX": 9.8, "SUMAR": 6.6, "OTROS": 2.3}),
    ("27", "Lugo", "Galicia", 4, 275000, 15400, 29.9, {"PP": 50.3, "PSOE": 30.3, "BNG": 8.7, "SUMAR": 5.2, "VOX": 4.4, "OTROS": 1.1}),
    ("28", "Madrid", "Comunidad de Madrid", 37, 4930000, 20600, 18.9, {"PP": 40.5, "PSOE": 27.9, "SUMAR": 15.5, "VOX": 14.0, "OTROS": 2.1}),
    ("29", "Málaga", "Andalucía", 11, 1244000, 14400, 18.4, {"PP": 38.3, "PSOE": 30.3, "VOX": 16.5, "SUMAR": 12.2, "OTROS": 2.7}),
    ("30", "Murcia", "Región de Murcia", 10, 1070000, 13800, 16.6, {"PP": 41.2, "PSOE": 25.3, "VOX": 21.8, "SUMAR": 9.5, "OTROS": 2.2}),
    ("31", "Navarra", "Comunidad Foral de Navarra", 5, 491000, 19800, 20.7, {"PSOE": 27.4, "BILDU": 17.3, "PP": 16.7, "SUMAR": 12.8, "VOX": 5.7, "OTROS": 20.1}),
    ("32", "Ourense", "Galicia", 4, 257000, 15100, 32.1, {"PP": 50.0, "PSOE": 30.0, "BNG": 8.2, "SUMAR": 5.5, "VOX": 4.9, "OTROS": 1.4}),
    ("33", "Asturias", "Principado de Asturias", 7, 845000, 17300, 27.7, {"PP": 35.6, "PSOE": 34.3, "SUMAR": 14.9, "VOX": 12.5, "OTROS": 2.7}),
    ("34", "Palencia", "Castilla y León", 3, 136000, 16500, 27.6, {"PP": 42.0, "PSOE": 34.7, "VOX": 12.9, "SUMAR": 6.1, "OTROS": 4.3}),
    ("35", "Las Palmas", "Canarias", 8, 868000, 13900, 17.3, {"PSOE": 33.2, "PP": 25.8, "SUMAR": 10.3, "VOX": 7.9, "OTROS": 22.8}),
    ("36", "Pontevedra", "Galicia", 7, 772000, 15900, 24.4, {"PP": 39.6, "PSOE": 31.3, "SUMAR": 13.2, "BNG": 9.4, "VOX": 4.8, "OTROS": 1.7}),
    ("37", "Salamanca", "Castilla y León", 4, 274000, 16000, 28.0, {"PP": 46.9, "PSOE": 30.5, "VOX": 14.7, "SUMAR": 5.5, "OTROS": 2.4}),
    ("38", "Santa Cruz de Tenerife", "Canarias", 7, 767000, 13700, 17.8, {"PSOE": 33.5, "PP": 35.3, "VOX": 7.3, "SUMAR": 10.8, "OTROS": 13.1}),
    ("39", "Cantabria", "Cantabria", 5, 466000, 16700, 24.0, {"PP": 42.1, "PSOE": 33.3, "VOX": 14.1, "SUMAR": 8.5, "OTROS": 2.0}),
    ("40", "Segovia", "Castilla y León", 3, 120000, 16600, 23.4, {"PP": 45.0, "PSOE": 30.6, "VOX": 14.1, "SUMAR": 8.0, "OTROS": 2.3}),
    ("41", "Sevilla", "Andalucía", 12, 1551000, 14100, 17.9, {"PSOE": 36.6, "PP": 33.4, "SUMAR": 14.0, "VOX": 13.3, "OTROS": 2.7}),
    ("42", "Soria", "Castilla y León", 2, 75000, 16900, 27.1, {"PP": 37.2, "PSOE": 29.5, "VOX": 9.8, "SUMAR": 3.2, "OTROS": 20.3}),
    ("43", "Tarragona", "Cataluña", 6, 581000, 16300, 19.6, {"PSOE": 32.9, "ERC": 15.1, "PP": 13.9, "SUMAR": 11.4, "JUNTS": 11.1, "VOX": 10.3, "OTROS": 5.3}),
    ("44", "Teruel", "Aragón", 3, 105000, 16100, 24.6, {"PP": 35.0, "PSOE": 29.3, "VOX": 13.1, "SUMAR": 5.4, "OTROS": 17.2}),
    ("45", "Toledo", "Castilla-La Mancha", 6, 537000, 14100, 18.5, {"PP": 37.8, "PSOE": 32.9, "VOX": 19.6, "SUMAR": 8.0, "OTROS": 1.7}),
    ("46", "Valencia", "Comunitat Valenciana", 16, 1988000, 16000, 20.4, {"PP": 33.6, "PSOE": 32.1, "SUMAR": 16.9, "VOX": 15.2, "OTROS": 2.2}),
    ("47", "Valladolid", "Castilla y León", 5, 429000, 17600, 24.7, {"PP": 40.8, "PSOE": 32.8, "VOX": 15.1, "SUMAR": 8.8, "OTROS": 2.5}),
    ("48", "Bizkaia/Vizcaya", "País Vasco", 8, 902000, 21100, 24.1, {"PNV": 27.0, "PSOE": 25.8, "BILDU": 20.6, "PP": 11.5, "SUMAR": 10.9, "VOX": 2.5, "OTROS": 1.7}),
    ("49", "Zamora", "Castilla y León", 3, 146000, 14900, 31.8, {"PP": 44.8, "PSOE": 32.5, "VOX": 13.3, "SUMAR": 5.4, "OTROS": 4.0}),
    ("50", "Zaragoza", "Aragón", 7, 738000, 17400, 22.1, {"PP": 36.0, "PSOE": 30.8, "VOX": 15.2, "SUMAR": 13.5, "OTROS": 4.5}),
    ("51", "Ceuta", "Ceuta", 1, 61000, 14800, 12.9, {"PP": 38.8, "PSOE": 34.0, "VOX": 23.3, "SUMAR": 2.4, "OTROS": 1.5}),
    ("52", "Melilla", "Melilla", 1, 56000, 14300, 11.9, {"PP": 49.2, "PSOE": 25.4, "VOX": 16.0, "SUMAR": 3.0, "OTROS": 6.4}),
]

assert len(PROVINCES_META) == 52
assert sum(p[3] for p in PROVINCES_META) == 350


def perp_distance(pt: Tuple[float, float], a: Tuple[float, float], b: Tuple[float, float]) -> float:
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    if dx == 0 and dy == 0:
        return math.hypot(pt[0] - a[0], pt[1] - a[1])
    t = max(0.0, min(1.0, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    proj_x = a[0] + t * dx
    proj_y = a[1] + t * dy
    return math.hypot(pt[0] - proj_x, pt[1] - proj_y)


def rdp(points: List[List[float]], eps: float) -> List[List[float]]:
    if len(points) < 4:
        return points
    a = (points[0][0], points[0][1])
    b = (points[-1][0], points[-1][1])
    max_d = -1.0
    idx = 0
    for i in range(1, len(points) - 1):
        d = perp_distance((points[i][0], points[i][1]), a, b)
        if d > max_d:
            max_d = d
            idx = i
    if max_d > eps:
        left = rdp(points[: idx + 1], eps)
        right = rdp(points[idx:], eps)
        return left[:-1] + right
    return [points[0], points[-1]]


def ring_area(ring: List[List[float]]) -> float:
    area = 0.0
    for i in range(len(ring) - 1):
        area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
    return abs(area) * 0.5


def simplify_ring(ring: List[List[float]], eps: float) -> List[List[float]]:
    simplified = rdp(ring, eps)
    if len(simplified) < 4:
        simplified = ring[:3] + [ring[0]] if len(ring) >= 3 else ring
    if simplified[0] != simplified[-1]:
        simplified.append(simplified[0])
    return [[round(p[0], 3), round(p[1], 3)] for p in simplified]


def build_simplified_geojson() -> None:
    raw_path = GEO_DIR / "spain_provinces_raw.geojson"
    out_path = GEO_DIR / "spain_provinces.geojson"
    with raw_path.open("r", encoding="utf-8") as fh:
        raw = json.load(fh)

    meta_by_code = {m[0]: m for m in PROVINCES_META}
    features: List[Dict[str, Any]] = []

    for feat in raw["features"]:
        code = str(feat["properties"]["cod_prov"]).zfill(2)
        meta = meta_by_code[code]
        is_tiny = code in {"51", "52"}
        eps = 0.002 if is_tiny else 0.018
        min_poly_area = 0.0 if is_tiny else 0.004

        geom = feat["geometry"]
        polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]

        kept_polys: List[List[List[List[float]]]] = []
        for poly in polys:
            outer = poly[0]
            if ring_area(outer) < min_poly_area:
                continue
            s_outer = simplify_ring(outer, eps)
            if len(s_outer) >= 4:
                kept_polys.append([s_outer])

        if not kept_polys and polys:
            largest = max(polys, key=lambda p: ring_area(p[0]))
            kept_polys.append([simplify_ring(largest[0], 0.002)])

        features.append(
            {
                "type": "Feature",
                "properties": {
                    "prov_code": code,
                    "name": meta[1],
                    "ccaa": meta[2],
                    "is_canary": code in {"35", "38"},
                },
                "geometry": {
                    "type": "MultiPolygon",
                    "coordinates": kept_polys,
                },
            }
        )

    features.sort(key=lambda f: f["properties"]["prov_code"])
    out_obj = {"type": "FeatureCollection", "features": features}
    out_path.write_text(json.dumps(out_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    raw_path.unlink(missing_ok=True)
    print(f"Wrote {out_path} ({out_path.stat().st_size:,} bytes, {len(features)} features)")


def build_provincial_datasets() -> None:
    rng = np.random.default_rng(SEED)

    rows_2023: List[Dict[str, Any]] = []
    rows_2026: List[Dict[str, Any]] = []

    for code, name, ccaa, seats, census, income, pct65, shares23 in PROVINCES_META:
        turnout23 = float(np.clip(70.5 + (income - 16000) / 1400.0 + rng.normal(0, 2.2), 55.5, 79.8))
        valid23 = int(round(census * (turnout23 / 100.0)))

        total_w23 = sum(shares23.values())
        votes23: Dict[str, int] = {}
        assigned23 = 0
        ordered_parties = list(shares23.keys())
        for idx, party in enumerate(ordered_parties):
            if idx == len(ordered_parties) - 1:
                votes23[party] = max(0, valid23 - assigned23)
            else:
                v = int(round(valid23 * (shares23[party] / total_w23)))
                votes23[party] = v
                assigned23 += v

        winner23 = max(votes23.items(), key=lambda kv: kv[1])[0]

        # Escenario 29N 2026 determinista (ligero desplazamiento derecha/VOX, desgaste SUMAR y variacion regional)
        turnout26 = float(np.clip(turnout23 + rng.normal(-0.8, 1.4), 54.0, 80.5))
        census26 = int(round(census * (1.0 + rng.uniform(-0.008, 0.015))))
        valid26 = int(round(census26 * (turnout26 / 100.0)))

        shares26: Dict[str, float] = {}
        for party, base_pct in shares23.items():
            shift = 0.0
            if party == "PP":
                shift = 2.1 + rng.normal(0, 1.1)
            elif party == "PSOE":
                shift = -1.7 + rng.normal(0, 1.2)
            elif party == "VOX":
                shift = 1.4 + rng.normal(0, 0.9)
            elif party == "SUMAR":
                shift = -2.2 + rng.normal(0, 0.7)
            elif party == "JUNTS":
                shift = 1.2 + rng.normal(0, 0.6)
            elif party == "ERC":
                shift = -1.4 + rng.normal(0, 0.6)
            elif party == "BILDU":
                shift = 1.5 + rng.normal(0, 0.6)
            elif party == "PNV":
                shift = -0.7 + rng.normal(0, 0.5)
            elif party == "BNG":
                shift = 1.6 + rng.normal(0, 0.6)
            else:
                shift = rng.normal(0.2, 0.5)
            shares26[party] = max(0.6, base_pct + shift)

        total_w26 = sum(shares26.values())
        votes26: Dict[str, int] = {}
        assigned26 = 0
        for idx, party in enumerate(ordered_parties):
            if idx == len(ordered_parties) - 1:
                votes26[party] = max(0, valid26 - assigned26)
            else:
                v = int(round(valid26 * (shares26[party] / total_w26)))
                votes26[party] = v
                assigned26 += v

        winner26 = max(votes26.items(), key=lambda kv: kv[1])[0]

        common_ine = {
            "net_income_person": income,
            "pct_age_65_plus": pct65,
        }

        rows_2023.append(
            {
                "prov_code": code,
                "province": name,
                "ccaa": ccaa,
                "seats": seats,
                "census": census,
                "valid_votes": valid23,
                "turnout_pct": round(turnout23, 2),
                "winner": winner23,
                "votes": votes23,
                "has_sections_layer": code in SECTIONS_AVAILABLE_PROVS,
                "ine": common_ine,
            }
        )
        rows_2026.append(
            {
                "prov_code": code,
                "province": name,
                "ccaa": ccaa,
                "seats": seats,
                "census": census26,
                "valid_votes": valid26,
                "turnout_pct": round(turnout26, 2),
                "winner": winner26,
                "votes": votes26,
                "has_sections_layer": code in SECTIONS_AVAILABLE_PROVS,
                "ine": common_ine,
            }
        )

    p23 = DATA_DIR / "provinces_2023.json"
    p26 = DATA_DIR / "provinces_2026.json"
    p23.write_text(json.dumps(rows_2023, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    p26.write_text(json.dumps(rows_2026, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    flips = sum(1 for a, b in zip(rows_2023, rows_2026) if a["winner"] != b["winner"])
    print(f"Wrote {p23.name} ({p23.stat().st_size:,} B) & {p26.name} ({p26.stat().st_size:,} B), flips={flips}")


if __name__ == "__main__":
    build_simplified_geojson()
    build_provincial_datasets()
