"""Generador determinista de datos de demostración para el Observatorio Electoral España 29N.

Genera en `public/data/` un dataset realista, compacto (< 5 MB) y listo para desplegar en Vercel:
- 8 provincias representativas, 40 municipios y 240 secciones censales (30 por provincia).
- Geometría GeoJSON particionada por provincia (`public/data/geo/{prov}.geojson`) + `geo/index.json`.
- Resultados electorales 23J 2023 y 29N 2026 con cruces socioeconómicos INE (ADRH + Censo)
  y correlaciones ecológicas realistas + vuelcos creíbles entre convocatorias.
- 10.000 microdatos sintéticos del CIS para 2023 y 10.000 para 2026 con pesos `w` y
  pesos calibrados `rw` calculados mediante el algoritmo real de Raking (IPF) de `etl/common.py`.
- `manifest.json` y `cis_meta.json`.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np

try:
    from etl.common import (
        CIS_PARTY_ORDER,
        PARTY_ORDER,
        aggregate_sections_to_municipal,
        compute_winner,
        format_cusec,
        rake_weights,
        round_geojson_coords,
    )
except ImportError:
    from common import (  # type: ignore[no-redef]
        CIS_PARTY_ORDER,
        PARTY_ORDER,
        aggregate_sections_to_municipal,
        compute_winner,
        format_cusec,
        rake_weights,
        round_geojson_coords,
    )


SEED = 20261129

PROVINCES_SPEC: List[Dict[str, Any]] = [
    {
        "prov_code": "28",
        "province": "Madrid",
        "ccaa": "Comunidad de Madrid",
        "ccaa_code": "MD",
        "center": [40.4168, -3.7038],
        "zoom": 10,
        "municipalities": [
            # (mun_code, name, lat, lng, sections_n, income_base, age65_base, urban_factor, bias_right)
            ("079", "Madrid", 40.4168, -3.7038, 12, 20800, 21.5, 1.0, 0.25),
            ("115", "Pozuelo de Alarcón", 40.4350, -3.8134, 4, 29400, 17.0, 0.9, 0.72),
            ("074", "Leganés", 40.3272, -3.7635, 5, 14600, 22.8, 0.85, -0.25),
            ("065", "Getafe", 40.3083, -3.7327, 5, 15100, 20.4, 0.85, -0.22),
            ("005", "Alcalá de Henares", 40.4818, -3.3643, 4, 15900, 19.2, 0.8, 0.05),
        ],
    },
    {
        "prov_code": "08",
        "province": "Barcelona",
        "ccaa": "Cataluña",
        "ccaa_code": "CT",
        "center": [41.3874, 2.1686],
        "zoom": 10,
        "municipalities": [
            ("019", "Barcelona", 41.3874, 2.1686, 12, 20200, 22.2, 1.0, -0.10),
            ("205", "Sant Cugat del Vallès", 41.4735, 2.0852, 4, 26800, 14.8, 0.85, 0.28),
            ("101", "L'Hospitalet de Llobregat", 41.3597, 2.1003, 5, 13400, 21.1, 0.95, -0.42),
            ("015", "Badalona", 41.4500, 2.2474, 5, 14200, 21.8, 0.9, -0.12),
            ("187", "Sabadell", 41.5463, 2.1086, 4, 15600, 20.5, 0.8, -0.18),
        ],
    },
    {
        "prov_code": "46",
        "province": "Valencia",
        "ccaa": "Comunitat Valenciana",
        "ccaa_code": "VC",
        "center": [39.4699, -0.3763],
        "zoom": 10,
        "municipalities": [
            ("250", "València", 39.4699, -0.3763, 12, 16900, 21.6, 0.95, 0.14),
            ("190", "Paterna", 39.5026, -0.4408, 4, 15300, 16.5, 0.8, 0.02),
            ("244", "Torrent", 39.4370, -0.4655, 5, 13800, 18.8, 0.8, -0.05),
            ("220", "Sagunto", 39.6795, -0.2784, 5, 14400, 21.0, 0.7, -0.18),
            ("131", "Gandia", 38.9673, -0.1805, 4, 13900, 23.2, 0.7, 0.08),
        ],
    },
    {
        "prov_code": "41",
        "province": "Sevilla",
        "ccaa": "Andalucía",
        "ccaa_code": "AN",
        "center": [37.3891, -5.9845],
        "zoom": 10,
        "municipalities": [
            ("091", "Sevilla", 37.3891, -5.9845, 12, 15400, 21.2, 0.95, 0.04),
            ("059", "Mairena del Aljarafe", 37.3444, -6.0653, 4, 18900, 13.8, 0.8, 0.22),
            ("038", "Dos Hermanas", 37.2829, -5.9209, 5, 12800, 15.6, 0.8, -0.34),
            ("004", "Alcalá de Guadaíra", 37.3401, -5.8424, 5, 12400, 16.4, 0.75, -0.26),
            ("095", "Utrera", 37.1856, -5.7810, 4, 11800, 19.6, 0.6, -0.15),
        ],
    },
    {
        "prov_code": "48",
        "province": "Vizcaya",
        "ccaa": "País Vasco",
        "ccaa_code": "PV",
        "center": [43.2630, -2.9350],
        "zoom": 10,
        "municipalities": [
            ("020", "Bilbao", 43.2630, -2.9350, 12, 19600, 24.6, 0.95, 0.05),
            ("044", "Getxo", 43.3569, -3.0115, 4, 26100, 25.4, 0.85, 0.45),
            ("013", "Barakaldo", 43.2973, -2.9896, 5, 16200, 23.8, 0.9, -0.28),
            ("078", "Portugalete", 43.3208, -3.0206, 5, 16800, 25.8, 0.9, -0.22),
            ("027", "Durango", 43.1712, -2.6317, 4, 18400, 22.0, 0.7, -0.12),
        ],
    },
    {
        "prov_code": "15",
        "province": "A Coruña",
        "ccaa": "Galicia",
        "ccaa_code": "GA",
        "center": [43.3623, -8.4115],
        "zoom": 9,
        "municipalities": [
            ("030", "A Coruña", 43.3623, -8.4115, 12, 17400, 25.2, 0.95, 0.16),
            ("058", "Oleiros", 43.3333, -8.3167, 4, 21800, 20.1, 0.8, 0.24),
            ("078", "Santiago de Compostela", 42.8782, -8.5448, 5, 17900, 22.8, 0.85, 0.02),
            ("036", "Ferrol", 43.4832, -8.2369, 5, 14900, 29.5, 0.75, -0.05),
            ("054", "Narón", 43.5015, -8.1912, 4, 14600, 22.6, 0.7, 0.08),
        ],
    },
    {
        "prov_code": "50",
        "province": "Zaragoza",
        "ccaa": "Aragón",
        "ccaa_code": "AR",
        "center": [41.6488, -0.8891],
        "zoom": 9,
        "municipalities": [
            ("297", "Zaragoza", 41.6488, -0.8891, 12, 17200, 22.6, 0.95, 0.12),
            ("272", "Utebo", 41.7145, -0.9964, 4, 16100, 15.2, 0.75, 0.04),
            ("067", "Calatayud", 41.3535, -1.6432, 5, 13900, 26.8, 0.55, 0.25),
            ("095", "Ejea de los Caballeros", 42.1268, -1.1380, 5, 14100, 25.1, 0.5, -0.14),
            ("251", "Tarazona", 41.9045, -1.7273, 4, 13600, 27.4, 0.5, 0.18),
        ],
    },
    {
        "prov_code": "29",
        "province": "Málaga",
        "ccaa": "Andalucía",
        "ccaa_code": "AN",
        "center": [36.7213, -4.4214],
        "zoom": 10,
        "municipalities": [
            ("067", "Málaga", 36.7213, -4.4214, 12, 14700, 19.8, 0.95, 0.20),
            ("069", "Marbella", 36.5099, -4.8862, 5, 16800, 18.4, 0.85, 0.42),
            ("070", "Mijas", 36.5959, -4.6373, 5, 14200, 19.2, 0.8, 0.28),
            ("054", "Fuengirola", 36.5396, -4.6247, 4, 13900, 21.4, 0.85, 0.32),
            ("094", "Vélez-Málaga", 36.7827, -4.1021, 4, 12100, 20.6, 0.65, 0.05),
        ],
    },
]

# Objetivos oficiales nacionales para calibración Raking (sobre censo total, incluyendo ABST)
OFFICIAL_TARGETS_2023: Dict[str, float] = {
    "PP": 0.228,
    "PSOE": 0.219,
    "VOX": 0.086,
    "SUMAR": 0.085,
    "ERC": 0.013,
    "JUNTS": 0.011,
    "BILDU": 0.010,
    "PNV": 0.008,
    "BNG": 0.005,
    "OTROS": 0.032,
    "ABST": 0.303,
}

OFFICIAL_TARGETS_2026: Dict[str, float] = {
    "PP": 0.242,
    "PSOE": 0.204,
    "VOX": 0.097,
    "SUMAR": 0.068,
    "ERC": 0.011,
    "JUNTS": 0.013,
    "BILDU": 0.012,
    "PNV": 0.008,
    "BNG": 0.007,
    "OTROS": 0.035,
    "ABST": 0.303,
}


def _hex_cluster_offsets(count: int) -> List[Tuple[int, int]]:
    """Genera coordenadas axiales (q, r) compactas en espiral hexagonal para `count` celdas."""
    coords: List[Tuple[int, int]] = [(0, 0)]
    if count <= 1:
        return coords[:count]
    directions = [(1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1)]
    ring = 1
    while len(coords) < count:
        q, r = -ring, ring
        for dq, dr in directions:
            for _ in range(ring):
                if len(coords) >= count:
                    break
                coords.append((q, r))
                q += dq
                r += dr
        ring += 1
    return coords[:count]


def _make_hex_polygon(
    center_lat: float,
    center_lng: float,
    q: int,
    r: int,
    radius_deg_lat: float,
) -> List[List[float]]:
    """Crea un polígono hexagonal cerrado (sin solapamiento) en [lng, lat] corregido por latitud."""
    cos_lat = max(0.25, math.cos(math.radians(center_lat)))
    # Disposición pointy-top
    dy = radius_deg_lat * 1.5 * r
    dx = (radius_deg_lat * math.sqrt(3.0) * (q + r / 2.0)) / cos_lat
    c_lat = center_lat + dy
    c_lng = center_lng + dx

    ring: List[List[float]] = []
    for i in range(6):
        angle = math.radians(60 * i + 30)
        v_lat = c_lat + radius_deg_lat * math.sin(angle)
        v_lng = c_lng + (radius_deg_lat * math.cos(angle)) / cos_lat
        ring.append([round(v_lng, 5), round(v_lat, 5)])
    ring.append(ring[0])
    return ring


def _softmax(scores: Dict[str, float]) -> Dict[str, float]:
    max_s = max(scores.values())
    exps = {k: math.exp(v - max_s) for k, v in scores.items()}
    total = sum(exps.values())
    return {k: v / total for k, v in exps.items()}


def _simulate_section_votes(
    rng: np.random.Generator,
    prov_code: str,
    ine: Dict[str, float],
    bias_right: float,
    census: int,
    year: int,
    section_noise: Dict[str, float],
) -> Tuple[int, float, Dict[str, int]]:
    """Simula votos por partido coherentes con indicadores INE y territorio."""
    inc_z = (ine["net_income_person"] - 16500.0) / 4500.0
    age65_z = (ine["pct_age_65_plus"] - 21.5) / 5.0
    young_z = (ine["pct_age_18_29"] - 13.5) / 3.0
    edu_z = (ine["pct_higher_ed"] - 36.0) / 13.0
    unemp_z = (ine["pct_unemployed"] - 10.5) / 4.5
    self_z = (ine["pct_self_employed"] - 12.0) / 3.5

    # Participación correlacionada positivamente con renta y estudios, negativamente con paro
    turnout_base = 70.2 + 3.1 * inc_z + 1.4 * edu_z - 2.1 * unemp_z + 0.8 * age65_z
    if year == 2026:
        # Ligeros cambios de movilización en 2026 (+0.8 pp en zonas urbanas/renta media-alta, -1.2 pp en barrios con más paro)
        turnout_base += 0.4 + 0.7 * inc_z - 0.8 * unemp_z + section_noise["turnout_26"]
    else:
        turnout_base += section_noise["turnout_23"]

    turnout_pct = float(np.clip(turnout_base, 51.0, 86.5))
    valid_votes = max(120, int(round(census * turnout_pct / 100.0)))
    turnout_pct = round((valid_votes / census) * 100.0, 2)

    # Puntuaciones log-lineales por partido
    scores: Dict[str, float] = {
        "PP": 0.92 + 0.58 * inc_z + 0.32 * age65_z + 0.25 * self_z - 0.28 * unemp_z + 0.55 * bias_right + section_noise["PP"],
        "PSOE": 0.88 - 0.36 * inc_z + 0.14 * age65_z + 0.22 * unemp_z - 0.15 * self_z - 0.48 * bias_right + section_noise["PSOE"],
        "VOX": -0.18 + 0.12 * self_z + 0.20 * young_z + 0.15 * unemp_z - 0.28 * edu_z + 0.38 * bias_right + section_noise["VOX"],
        "SUMAR": -0.22 + 0.10 * edu_z + 0.26 * young_z - 0.24 * age65_z - 0.18 * inc_z - 0.35 * bias_right + section_noise["SUMAR"],
        "OTROS": -1.35 + 0.08 * edu_z + section_noise["OTROS"],
    }

    # Partidos territoriales según provincia
    if prov_code == "08":
        scores["PP"] -= 0.72
        scores["VOX"] -= 0.55
        scores["PSOE"] += 0.28
        scores["SUMAR"] += 0.12
        scores["ERC"] = 0.05 + 0.20 * edu_z - 0.12 * inc_z + section_noise["ERC"]
        scores["JUNTS"] = -0.05 + 0.45 * inc_z + 0.25 * self_z + 0.18 * age65_z + section_noise["JUNTS"]
    elif prov_code == "48":
        scores["PP"] -= 0.85
        scores["VOX"] -= 1.25
        scores["PSOE"] -= 0.05
        scores["SUMAR"] -= 0.15
        scores["PNV"] = 0.85 + 0.38 * inc_z + 0.32 * age65_z + 0.22 * bias_right + section_noise["PNV"]
        scores["BILDU"] = 0.65 + 0.32 * young_z + 0.18 * edu_z - 0.24 * inc_z - 0.20 * bias_right + section_noise["BILDU"]
    elif prov_code == "15":
        scores["PP"] += 0.22
        scores["VOX"] -= 0.65
        scores["BNG"] = 0.08 + 0.28 * young_z + 0.22 * edu_z - 0.15 * bias_right + section_noise["BNG"]

    # Dinámica 23J 2023 -> 29N 2026 (crea swings creíbles y vuelcos reales en secciones disputadas)
    if year == 2026:
        scores["PP"] += 0.08 + 0.06 * inc_z + section_noise["swing_PP"]
        scores["PSOE"] -= 0.09 - 0.04 * age65_z + section_noise["swing_PSOE"]
        scores["VOX"] += 0.15 + 0.10 * young_z + section_noise["swing_VOX"]
        scores["SUMAR"] -= 0.22 + section_noise["swing_SUMAR"]
        if "ERC" in scores:
            scores["ERC"] -= 0.18 + section_noise["swing_REG"]
            scores["JUNTS"] += 0.14 - section_noise["swing_REG"] * 0.5
        if "BILDU" in scores:
            scores["BILDU"] += 0.16 + section_noise["swing_REG"] * 0.5
            scores["PNV"] -= 0.04
        if "BNG" in scores:
            scores["BNG"] += 0.26

    probs = _softmax(scores)
    parties = [p for p in PARTY_ORDER if p in probs]
    prob_vec = np.array([probs[p] for p in parties], dtype=np.float64)
    prob_vec /= prob_vec.sum()

    counts = rng.multinomial(valid_votes, prob_vec)
    votes = {p: int(c) for p, c in zip(parties, counts) if int(c) > 0}
    return valid_votes, turnout_pct, votes


def generate_territorial_data(
    rng: np.random.Generator,
    data_dir: Path,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Genera secciones, municipios, GeoJSON por provincia e índice geográfico."""
    geo_dir = data_dir / "geo"
    geo_dir.mkdir(parents=True, exist_ok=True)

    sections_2023: List[Dict[str, Any]] = []
    sections_2026: List[Dict[str, Any]] = []
    geo_index: List[Dict[str, Any]] = []
    coords_by_cumun: Dict[str, Tuple[float, float]] = {}

    for prov in PROVINCES_SPEC:
        prov_code = prov["prov_code"]
        prov_name = prov["province"]
        ccaa = prov["ccaa"]
        features: List[Dict[str, Any]] = []
        prov_section_count = 0

        for m_idx, (mun_code, mun_name, lat, lng, n_sec, inc_base, age65_base, urban, bias_right) in enumerate(
            prov["municipalities"], start=1
        ):
            cumun = f"{prov_code}{mun_code}"
            coords_by_cumun[cumun] = (lat, lng)
            offsets = _hex_cluster_offsets(n_sec)
            # Radio ligeramente más compacto en la capital que en municipios periféricos
            hex_radius = 0.0115 if m_idx == 1 else 0.0145

            for s_idx, (q, r) in enumerate(offsets, start=1):
                district = 1 + ((s_idx - 1) // 4)
                sec_num = ((s_idx - 1) % 4) + 1
                cusec = format_cusec(prov_code, mun_code, district, sec_num)

                # Gradiente socioeconómico intra-municipal (centro vs periferia + variación de barrio)
                radial_dist = math.hypot(q + r * 0.5, r * 0.866)
                income_shift = (1.1 - 0.35 * radial_dist) * 2200.0 + float(rng.normal(0, 2450))
                net_inc_person = int(np.clip(round(inc_base + income_shift), 8600, 34500))
                household_mult = float(np.clip(2.42 + rng.normal(0, 0.16) - 0.008 * (age65_base - 20.0), 2.05, 2.95))
                net_inc_household = int(round(net_inc_person * household_mult))

                pct_65 = round(float(np.clip(age65_base + rng.normal(0, 4.3) - 0.12 * (net_inc_person - 16500) / 1000.0, 9.5, 39.5)), 1)
                pct_18_29 = round(float(np.clip(16.8 - 0.24 * (pct_65 - 18.0) + rng.normal(0, 1.8), 7.8, 22.5)), 1)
                pct_female = round(float(np.clip(50.8 + 0.08 * (pct_65 - 18.0) + rng.normal(0, 1.1), 47.2, 55.8)), 1)
                pct_higher_ed = round(
                    float(np.clip(24.0 + 1.55 * (net_inc_person - 11500) / 1000.0 + 6.5 * urban + rng.normal(0, 5.0), 12.0, 74.5)),
                    1,
                )
                pct_self_emp = round(
                    float(np.clip(10.5 + 0.35 * (net_inc_person - 15000) / 1000.0 + (1.0 - urban) * 3.5 + rng.normal(0, 2.2), 5.5, 23.5)),
                    1,
                )
                pct_unemp = round(
                    float(np.clip(13.2 - 0.52 * (net_inc_person - 14000) / 1000.0 + rng.normal(0, 2.3), 3.1, 24.8)),
                    1,
                )

                ine = {
                    "net_income_person": net_inc_person,
                    "net_income_household": net_inc_household,
                    "pct_age_18_29": pct_18_29,
                    "pct_age_65_plus": pct_65,
                    "pct_female": pct_female,
                    "pct_higher_ed": pct_higher_ed,
                    "pct_self_employed": pct_self_emp,
                    "pct_unemployed": pct_unemp,
                }

                census_2023 = int(rng.integers(760, 2250))
                census_2026 = max(650, int(round(census_2023 * float(rng.uniform(0.97, 1.04)))))

                noise = {
                    "PP": float(rng.normal(0, 0.22)),
                    "PSOE": float(rng.normal(0, 0.22)),
                    "VOX": float(rng.normal(0, 0.20)),
                    "SUMAR": float(rng.normal(0, 0.20)),
                    "OTROS": float(rng.normal(0, 0.25)),
                    "ERC": float(rng.normal(0, 0.25)),
                    "JUNTS": float(rng.normal(0, 0.25)),
                    "PNV": float(rng.normal(0, 0.22)),
                    "BILDU": float(rng.normal(0, 0.22)),
                    "BNG": float(rng.normal(0, 0.22)),
                    "turnout_23": float(rng.normal(0, 2.6)),
                    "turnout_26": float(rng.normal(0, 2.7)),
                    "swing_PP": float(rng.normal(0, 0.14)),
                    "swing_PSOE": float(rng.normal(0, 0.14)),
                    "swing_VOX": float(rng.normal(0, 0.12)),
                    "swing_SUMAR": float(rng.normal(0, 0.14)),
                    "swing_REG": float(rng.normal(0, 0.15)),
                }

                valid_23, turnout_23, votes_23 = _simulate_section_votes(
                    rng, prov_code, ine, bias_right, census_2023, 2023, noise
                )
                valid_26, turnout_26, votes_26 = _simulate_section_votes(
                    rng, prov_code, ine, bias_right, census_2026, 2026, noise
                )

                base_meta = {
                    "cusec": cusec,
                    "cumun": cumun,
                    "prov_code": prov_code,
                    "municipality": mun_name,
                    "province": prov_name,
                    "ccaa": ccaa,
                    "ine": ine,
                }
                sections_2023.append(
                    {
                        **base_meta,
                        "census": census_2023,
                        "valid_votes": valid_23,
                        "turnout_pct": turnout_23,
                        "winner": compute_winner(votes_23),
                        "votes": votes_23,
                    }
                )
                sections_2026.append(
                    {
                        **base_meta,
                        "census": census_2026,
                        "valid_votes": valid_26,
                        "turnout_pct": turnout_26,
                        "winner": compute_winner(votes_26),
                        "votes": votes_26,
                    }
                )

                ring = _make_hex_polygon(lat, lng, q, r, hex_radius)
                features.append(
                    {
                        "type": "Feature",
                        "properties": {
                            "cusec": cusec,
                            "cumun": cumun,
                            "prov_code": prov_code,
                            "municipality": mun_name,
                            "province": prov_name,
                            "ccaa": ccaa,
                        },
                        "geometry": {
                            "type": "Polygon",
                            "coordinates": [ring],
                        },
                    }
                )
                prov_section_count += 1

        fc = round_geojson_coords({"type": "FeatureCollection", "features": features}, decimals=5)
        geo_file = geo_dir / f"{prov_code}.geojson"
        geo_file.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

        geo_index.append(
            {
                "prov_code": prov_code,
                "province": prov_name,
                "ccaa": ccaa,
                "center": prov["center"],
                "zoom": prov["zoom"],
                "geo_file": f"geo/{prov_code}.geojson",
                "sections_count": prov_section_count,
            }
        )

    municipal_2023 = aggregate_sections_to_municipal(sections_2023, coords_by_cumun=coords_by_cumun)
    municipal_2026 = aggregate_sections_to_municipal(sections_2026, coords_by_cumun=coords_by_cumun)

    (data_dir / "sections_2023.json").write_text(
        json.dumps(sections_2023, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (data_dir / "sections_2026.json").write_text(
        json.dumps(sections_2026, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (data_dir / "municipal_2023.json").write_text(
        json.dumps(municipal_2023, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (data_dir / "municipal_2026.json").write_text(
        json.dumps(municipal_2026, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (geo_dir / "index.json").write_text(
        json.dumps(geo_index, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    return sections_2023, sections_2026, municipal_2023, municipal_2026, geo_index


def generate_cis_dataset(
    rng: np.random.Generator,
    n: int,
    year: int,
    official_targets: Dict[str, float],
) -> List[Dict[str, Any]]:
    """Genera `n` microdatos sintéticos del CIS con sesgo realista y calibración Raking (`rw`)."""
    age_cats = ["18-24", "25-34", "35-44", "45-54", "55-64", "65+"]
    age_probs = [0.09, 0.14, 0.18, 0.19, 0.16, 0.24]

    ccaa_cats = ["MD", "CT", "VC", "AN", "PV", "GA", "AR", "OT"]
    ccaa_probs = [0.15, 0.16, 0.11, 0.18, 0.05, 0.06, 0.04, 0.25]

    sexes = rng.choice(["M", "F"], size=n, p=[0.485, 0.515])
    ages = rng.choice(age_cats, size=n, p=age_probs)
    ccaas = rng.choice(ccaa_cats, size=n, p=ccaa_probs)

    # Pesos originales CIS con varianza realista [0.5, 2.2]
    raw_w = np.clip(rng.lognormal(mean=-0.04, sigma=0.28, size=n), 0.5, 2.2)
    raw_w = raw_w * (n / raw_w.sum())

    # Matriz de transición base (pv -> v) para generar transferencias 23J -> 29N coherentes
    transfer_23_to_26: Dict[str, Dict[str, float]] = {
        "PP": {"PP": 0.77, "VOX": 0.09, "PSOE": 0.03, "ABST": 0.08, "OTROS": 0.03},
        "PSOE": {"PSOE": 0.72, "PP": 0.06, "SUMAR": 0.04, "ABST": 0.13, "VOX": 0.02, "OTROS": 0.03},
        "VOX": {"VOX": 0.74, "PP": 0.13, "ABST": 0.09, "OTROS": 0.04},
        "SUMAR": {"SUMAR": 0.59, "PSOE": 0.16, "ABST": 0.15, "OTROS": 0.06, "PP": 0.02, "VOX": 0.02},
        "ERC": {"ERC": 0.63, "JUNTS": 0.12, "PSOE": 0.09, "ABST": 0.13, "SUMAR": 0.03},
        "JUNTS": {"JUNTS": 0.78, "ERC": 0.05, "ABST": 0.11, "OTROS": 0.06},
        "BILDU": {"BILDU": 0.83, "PNV": 0.04, "SUMAR": 0.03, "ABST": 0.08, "PSOE": 0.02},
        "PNV": {"PNV": 0.75, "BILDU": 0.09, "PP": 0.04, "PSOE": 0.04, "ABST": 0.08},
        "BNG": {"BNG": 0.82, "PSOE": 0.05, "SUMAR": 0.03, "ABST": 0.08, "PP": 0.02},
        "OTROS": {"OTROS": 0.56, "PP": 0.11, "PSOE": 0.09, "VOX": 0.07, "ABST": 0.17},
        "ABST": {"ABST": 0.67, "PP": 0.10, "PSOE": 0.08, "VOX": 0.07, "SUMAR": 0.04, "OTROS": 0.04},
    }

    records: List[Dict[str, Any]] = []
    for i in range(n):
        sex = str(sexes[i])
        age = str(ages[i])
        ccaa = str(ccaas[i])

        # Nivel de estudios dependiente de la cohorte de edad
        if age == "65+":
            edu = str(rng.choice(["primaria", "secundaria", "superior"], p=[0.44, 0.34, 0.22]))
        elif age in {"55-64", "45-54"}:
            edu = str(rng.choice(["primaria", "secundaria", "superior"], p=[0.18, 0.45, 0.37]))
        elif age == "18-24":
            edu = str(rng.choice(["primaria", "secundaria", "superior"], p=[0.07, 0.58, 0.35]))
        else:
            edu = str(rng.choice(["primaria", "secundaria", "superior"], p=[0.10, 0.42, 0.48]))

        # Situación laboral dependiente de la edad y estudios
        if age == "65+":
            lab = str(rng.choice(["jubilado", "asalariado", "autonomo", "estudiante_otros"], p=[0.88, 0.04, 0.03, 0.05]))
        elif age == "18-24":
            lab = str(rng.choice(["estudiante_otros", "asalariado", "parado", "autonomo"], p=[0.48, 0.31, 0.16, 0.05]))
        elif age == "55-64":
            lab = str(rng.choice(["asalariado", "autonomo", "parado", "jubilado", "estudiante_otros"], p=[0.48, 0.16, 0.12, 0.18, 0.06]))
        else:
            p_unemp = 0.08 if edu == "superior" else (0.14 if edu == "secundaria" else 0.21)
            p_auto = 0.16 if edu != "primaria" else 0.12
            p_est = 0.05
            p_asal = max(0.2, 1.0 - p_unemp - p_auto - p_est)
            lab = str(rng.choice(["asalariado", "autonomo", "parado", "estudiante_otros"], p=[p_asal, p_auto, p_unemp, p_est]))

        # Clase social subjetiva correlacionada con estudios y situación laboral
        if edu == "superior" and lab in {"asalariado", "autonomo"}:
            cls = str(rng.choice(["alta", "media", "trabajadora"], p=[0.24, 0.59, 0.17]))
        elif lab == "parado" or edu == "primaria":
            cls = str(rng.choice(["alta", "media", "trabajadora"], p=[0.04, 0.34, 0.62]))
        else:
            cls = str(rng.choice(["alta", "media", "trabajadora"], p=[0.11, 0.52, 0.37]))

        # Logits para voto previo (pv = 23J si year==2026, o 10N si year==2023)
        # Nota: incorporamos sesgo realista de subdeclaración de abstención en encuesta CIS cruda
        scores: Dict[str, float] = {
            "PP": 0.90
            + (0.45 if cls == "alta" else (-0.30 if cls == "trabajadora" else 0.08))
            + (0.38 if age == "65+" else (-0.28 if age == "18-24" else 0.05))
            + (0.34 if lab == "autonomo" else (-0.25 if lab == "parado" else 0.0))
            + (0.18 if ccaa == "MD" else (-0.55 if ccaa in {"CT", "PV"} else 0.0)),
            "PSOE": 0.96
            + (0.28 if sex == "F" else -0.05)
            + (0.28 if age == "65+" else (-0.18 if age == "18-24" else 0.05))
            + (0.26 if cls == "trabajadora" else (-0.22 if cls == "alta" else 0.0))
            + (0.20 if lab in {"jubilado", "parado"} else 0.0)
            + (0.15 if ccaa in {"AN", "CT"} else 0.0),
            "VOX": -0.15
            + (0.48 if sex == "M" else -0.35)
            + (0.44 if age in {"18-24", "25-34"} else (-0.42 if age == "65+" else 0.05))
            + (0.38 if lab == "autonomo" else 0.0)
            + (-0.25 if edu == "superior" else 0.12)
            + (-0.65 if ccaa in {"PV", "CT", "GA"} else 0.05),
            "SUMAR": -0.08
            + (0.30 if sex == "F" else -0.12)
            + (0.45 if age in {"18-24", "25-34"} else (-0.55 if age == "65+" else 0.0))
            + (0.38 if edu == "superior" else -0.15)
            + (0.25 if lab == "estudiante_otros" else 0.0),
            "OTROS": -1.20 + (0.15 if edu == "superior" else 0.0),
            # Sesgo CIS: la abstención se declara menos (~18-20% crudo vs 30.3% real)
            "ABST": 0.42
            + (0.55 if age in {"18-24", "25-34"} else (-0.35 if age == "65+" else 0.0))
            + (0.32 if lab == "parado" else 0.0)
            + (0.18 if edu == "primaria" else -0.14),
        }

        if ccaa == "CT":
            scores["ERC"] = 0.05 + (0.18 if edu == "superior" else 0.0)
            scores["JUNTS"] = -0.02 + (0.42 if cls == "alta" else 0.0) + (0.22 if lab == "autonomo" else 0.0)
        if ccaa == "PV":
            scores["PNV"] = 0.68 + (0.32 if age == "65+" else 0.0) + (0.28 if cls == "alta" else 0.0)
            scores["BILDU"] = 0.58 + (0.42 if age in {"18-24", "25-34"} else -0.15)
        if ccaa == "GA":
            scores["BNG"] = 0.15 + (0.38 if age in {"18-24", "25-34"} else 0.0) + (0.22 if edu == "superior" else 0.0)

        probs_prev = _softmax(scores)
        keys_prev = list(probs_prev.keys())
        p_vec = np.array([probs_prev[k] for k in keys_prev], dtype=np.float64)
        p_vec /= p_vec.sum()
        pv = str(rng.choice(keys_prev, p=p_vec))

        # Transición pv -> v
        trans = dict(transfer_23_to_26.get(pv, transfer_23_to_26["OTROS"]))
        # Filtrar partidos territoriales fuera de su CCAA
        if ccaa != "CT":
            trans.pop("ERC", None)
            trans.pop("JUNTS", None)
        if ccaa != "PV":
            trans.pop("BILDU", None)
            trans.pop("PNV", None)
        if ccaa != "GA":
            trans.pop("BNG", None)

        # Modulación demográfica del cambio de voto en 2026
        if year == 2026:
            if sex == "M" and age in {"18-24", "25-34"} and "VOX" in trans:
                trans["VOX"] *= 1.45
            if age == "65+" and "PP" in trans:
                trans["PP"] *= 1.12
            if ccaa == "GA" and pv in {"PSOE", "SUMAR", "ABST"}:
                trans["BNG"] = trans.get("BNG", 0.0) + 0.07
            if ccaa == "PV" and pv in {"PNV", "SUMAR", "PSOE"}:
                trans["BILDU"] = trans.get("BILDU", 0.0) + 0.05
        else:
            # En 2023 algo menos de fuga hacia VOX/PP desde PSOE/SUMAR
            if "PSOE" in trans:
                trans["PSOE"] *= 1.15
            if "SUMAR" in trans:
                trans["SUMAR"] *= 1.25

        t_keys = [k for k in CIS_PARTY_ORDER if k in trans and trans[k] > 0]
        t_probs = np.array([trans[k] for k in t_keys], dtype=np.float64)
        t_probs /= t_probs.sum()
        v = str(rng.choice(t_keys, p=t_probs))

        records.append(
            {
                "w": round(float(raw_w[i]), 3),
                "rw": round(float(raw_w[i]), 3),
                "sex": sex,
                "age": age,
                "edu": edu,
                "lab": lab,
                "cls": cls,
                "ccaa": ccaa,
                "v": v,
                "pv": pv,
            }
        )

    # Calibración real por Raking (IPF) contra el escrutinio nacional oficial + abstención
    raked = rake_weights(
        records,
        targets={
            "v": official_targets,
            "sex": {"M": 0.485, "F": 0.515},
        },
        weight_key="w",
        vote_key="v",
        max_iter=50,
        tol=1e-6,
        min_w=0.2,
        max_w=5.0,
    )
    for rec, rw in zip(records, raked):
        rec["rw"] = round(float(rw), 3)

    return records


def generate_all(output_dir: Path = Path("public/data")) -> Dict[str, Any]:
    """Ejecuta la generación completa determinista en `output_dir`."""
    output_dir.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)

    sec_23, sec_26, mun_23, mun_26, geo_index = generate_territorial_data(rng, output_dir)
    cis_23 = generate_cis_dataset(rng, n=10000, year=2023, official_targets=OFFICIAL_TARGETS_2023)
    cis_26 = generate_cis_dataset(rng, n=10000, year=2026, official_targets=OFFICIAL_TARGETS_2026)

    (output_dir / "cis_2023.json").write_text(
        json.dumps(cis_23, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    (output_dir / "cis_2026.json").write_text(
        json.dumps(cis_26, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    cis_meta = {
        "studies": {
            "2023": {
                "study_id": "3420",
                "title": "Postelectoral Elecciones Generales 23J 2023 (Modelo CIS 3420)",
                "sample_size": len(cis_23),
                "previous_election_label": "Generales 10N 2019",
                "official_targets": OFFICIAL_TARGETS_2023,
            },
            "2026": {
                "study_id": "29N-POST",
                "title": "Postelectoral Elecciones Generales 29N 2026 (Dataset demo calibrado)",
                "sample_size": len(cis_26),
                "previous_election_label": "Generales 23J 2023",
                "official_targets": OFFICIAL_TARGETS_2026,
            },
        },
        "dimensions": {
            "sex": {
                "label": "Sexo",
                "options": [
                    {"value": "M", "label": "Hombre"},
                    {"value": "F", "label": "Mujer"},
                ],
            },
            "age": {
                "label": "Franja de edad",
                "options": [
                    {"value": "18-24", "label": "18–24 años"},
                    {"value": "25-34", "label": "25–34 años"},
                    {"value": "35-44", "label": "35–44 años"},
                    {"value": "45-54", "label": "45–54 años"},
                    {"value": "55-64", "label": "55–64 años"},
                    {"value": "65+", "label": "65+ años"},
                ],
            },
            "edu": {
                "label": "Nivel de estudios",
                "options": [
                    {"value": "primaria", "label": "Primaria o menos"},
                    {"value": "secundaria", "label": "Secundaria / FP / Bach."},
                    {"value": "superior", "label": "Estudios superiores"},
                ],
            },
            "lab": {
                "label": "Situación laboral",
                "options": [
                    {"value": "asalariado", "label": "Asalariado"},
                    {"value": "autonomo", "label": "Autónomo"},
                    {"value": "parado", "label": "Parado"},
                    {"value": "jubilado", "label": "Jubilado"},
                    {"value": "estudiante_otros", "label": "Estudiante / Otros"},
                ],
            },
            "cls": {
                "label": "Clase social subjetiva",
                "options": [
                    {"value": "alta", "label": "Alta / Media-alta"},
                    {"value": "media", "label": "Media"},
                    {"value": "trabajadora", "label": "Trabajadora / Obrera"},
                ],
            },
            "ccaa": {
                "label": "Comunidad Autónoma",
                "options": [
                    {"value": "MD", "label": "Comunidad de Madrid"},
                    {"value": "CT", "label": "Cataluña"},
                    {"value": "VC", "label": "Comunitat Valenciana"},
                    {"value": "AN", "label": "Andalucía"},
                    {"value": "PV", "label": "País Vasco"},
                    {"value": "GA", "label": "Galicia"},
                    {"value": "AR", "label": "Aragón"},
                    {"value": "OT", "label": "Resto de CCAA"},
                ],
            },
        },
    }
    (output_dir / "cis_meta.json").write_text(
        json.dumps(cis_meta, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    manifest = {
        "generated_at": "2026-11-29T23:30:00Z",
        "is_demo_data": True,
        "coverage": {
            "provinces": len(geo_index),
            "municipalities": len(mun_26),
            "sections": len(sec_26),
        },
        "elections": {
            "2023": {
                "label": "Generales 23J 2023",
                "municipal_ready": True,
                "sections_ready": True,
                "cis_ready": True,
                "cis_study_id": "3420",
                "cis_sample_size": len(cis_23),
                "municipalities_count": len(mun_23),
                "sections_count": len(sec_23),
            },
            "2026": {
                "label": "Generales 29N 2026",
                "municipal_ready": True,
                "sections_ready": True,
                "cis_ready": True,
                "cis_study_id": "29N-POST",
                "cis_sample_size": len(cis_26),
                "municipalities_count": len(mun_26),
                "sections_count": len(sec_26),
            },
        },
        "ine_reference": {
            "adrh_year": 2024,
            "census_year": 2025,
        },
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    total_bytes = sum(p.stat().st_size for p in output_dir.rglob("*") if p.is_file())
    return {
        "sections": len(sec_26),
        "municipalities": len(mun_26),
        "provinces": len(geo_index),
        "cis_2023": len(cis_23),
        "cis_2026": len(cis_26),
        "total_bytes": total_bytes,
    }


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    out = root / "public" / "data"
    summary = generate_all(out)
    mb = summary["total_bytes"] / (1024 * 1024)
    print(
        f"[OK] Dataset demo generado en {out}: "
        f"{summary['provinces']} provincias, {summary['municipalities']} municipios, "
        f"{summary['sections']} secciones, {summary['cis_2023']}+{summary['cis_2026']} microdatos CIS "
        f"({mb:.2f} MB totales)."
    )


if __name__ == "__main__":
    main()
