"""Utilidades comunes para el pipeline ETL del Observatorio Electoral 29N.

Incluye:
- Normalización estricta de códigos INE (CUSEC de 10 dígitos, CUMUN de 5 dígitos).
- Homologación extensible de siglas de partidos y coaliciones territoriales.
- Calibración por Raking / IPF (Iterative Proportional Fitting) para microdatos CIS.
- Utilidades de redondeo GeoJSON y parseo numérico español (INE).
"""

from __future__ import annotations

import math
import re
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

import numpy as np

PARTY_ORDER: List[str] = [
    "PP",
    "PSOE",
    "VOX",
    "SUMAR",
    "FA",
    "ERC",
    "JUNTS",
    "BILDU",
    "ADELANTE",
    "COMPROMIS",
    "PNV",
    "BNG",
    "CCA",
    "UPN",
    "OTROS",
]

CIS_PARTY_ORDER: List[str] = PARTY_ORDER + ["ABST"]

PARTY_ALIASES: Dict[str, str] = {
    # Partido Popular
    "PP": "PP",
    "PARTIDO POPULAR": "PP",
    "PP-FORO": "PP",
    "PP-PAR": "PP",
    # UPN / UPN-PP (Navarra)
    "UPN": "UPN",
    "U.P.N.": "UPN",
    "UPN-PP": "UPN",
    "UNIÓN DEL PUEBLO NAVARRO": "UPN",
    "UNION DEL PUEBLO NAVARRO": "UPN",
    # Coalición Canaria
    "CCA": "CCA",
    "CC": "CCA",
    "CCA-1ºCAN": "CCA",
    "1.ºCAN-CCA": "CCA",
    "COALICIÓN CANARIA": "CCA",
    "COALICION CANARIA": "CCA",
    # PSOE y federaciones territoriales
    "PSOE": "PSOE",
    "PSC": "PSOE",
    "PSC-PSOE": "PSOE",
    "PSOE-A": "PSOE",
    "PSDE-PSOE": "PSOE",
    "PSDEG-PSOE": "PSOE",
    "PSE-EE": "PSOE",
    "PSE-EE (PSOE)": "PSOE",
    "PSPV-PSOE": "PSOE",
    "PSIB-PSOE": "PSOE",
    "PSN-PSOE": "PSOE",
    # VOX
    "VOX": "VOX",
    # Sumar y confluencias
    "SUMAR": "SUMAR",
    "SUMAR-ECP": "SUMAR",
    "EN COMU PODEM": "SUMAR",
    "EN COMÚ PODEM": "SUMAR",
    "COMPROMIS-SUMAR": "SUMAR",
    "COMPROMÍS-SUMAR": "SUMAR",
    "SUMAR GALICIA": "SUMAR",
    "SUMAR ARAGON": "SUMAR",
    "SUMAR ARAGÓN": "SUMAR",
    "MAS PAIS": "SUMAR",
    "MÁS PAÍS": "SUMAR",
    "UNIDAS PODEMOS": "SUMAR",
    "PODEMOS": "SUMAR",
    # ERC
    "ERC": "ERC",
    "ERC-CATSI": "ERC",
    "ERC-CATSÍ": "ERC",
    "ESQUERRA REPUBLICANA": "ERC",
    "ESQUERRA REPUBLICANA DE CATALUNYA": "ERC",
    # Junts
    "JUNTS": "JUNTS",
    "JXCAT": "JUNTS",
    "JXCAT-JUNTS": "JUNTS",
    "JUNTS PER CATALUNYA": "JUNTS",
    # EH Bildu
    "BILDU": "BILDU",
    "EH BILDU": "BILDU",
    "EHBILDU": "BILDU",
    "EUSKAL HERRIA BILDU": "BILDU",
    # EAJ-PNV
    "PNV": "PNV",
    "EAJ-PNV": "PNV",
    "EAJ/PNV": "PNV",
    "PARTIDO NACIONALISTA VASCO": "PNV",
    # BNG
    "BNG": "BNG",
    "B.N.G.": "BNG",
    "BLOQUE NACIONALISTA GALEGO": "BNG",
    # Confluencias Sumar 23J
    "MÉS PER MALLORCA-MÉS PER MENORCA-SUMAR": "SUMAR",
    "SUMAR - ECP": "SUMAR",
    "SUMAR - COMPROMÍS": "SUMAR",
    "JXCAT - JUNTS": "JUNTS",
    # Abstención (solo CIS)
    "ABST": "ABST",
    "ABSTENCION": "ABST",
    "ABSTENCIÓN": "ABST",
    "NO VOTO": "ABST",
    "NO VOTÓ": "ABST",
}


def format_cumun(province: str | int, municipality: str | int) -> str:
    """Construye un código CUMUN de 5 dígitos (PP + MMM)."""
    prov = re.sub(r"\D", "", str(province))
    mun = re.sub(r"\D", "", str(municipality))
    if not prov or not mun:
        raise ValueError(f"Código provincia/municipio inválido: {province!r}, {municipality!r}")
    prov_int = int(prov)
    mun_int = int(mun)
    if not (1 <= prov_int <= 52):
        raise ValueError(f"Código de provincia INE fuera de rango (01-52): {prov_int}")
    if not (0 <= mun_int <= 999):
        raise ValueError(f"Código de municipio INE fuera de rango (000-999): {mun_int}")
    return f"{prov_int:02d}{mun_int:03d}"


def normalize_cumun(raw: str | int) -> str:
    """Normaliza una cadena o entero a código CUMUN estricto de 5 dígitos."""
    digits = re.sub(r"\D", "", str(raw).strip())
    if not (4 <= len(digits) <= 5):
        raise ValueError(f"CUMUN inválido (se esperan 5 dígitos): {raw!r}")
    padded = digits.zfill(5)
    prov_int = int(padded[:2])
    if not (1 <= prov_int <= 52):
        raise ValueError(f"Provincia INE inválida en CUMUN: {padded}")
    return padded


def format_cusec(
    province: str | int,
    municipality: str | int,
    district: str | int,
    section: str | int,
) -> str:
    """Construye un código CUSEC de 10 dígitos (PP + MMM + DD + SSS)."""
    cumun = format_cumun(province, municipality)
    dist_digits = re.sub(r"\D", "", str(district))
    sec_digits = re.sub(r"\D", "", str(section))
    if not dist_digits or not sec_digits:
        raise ValueError(f"Distrito/sección inválido: {district!r}, {section!r}")
    dist_int = int(dist_digits)
    sec_int = int(sec_digits)
    if not (0 <= dist_int <= 99):
        raise ValueError(f"Distrito fuera de rango (00-99): {dist_int}")
    if not (0 <= sec_int <= 999):
        raise ValueError(f"Sección fuera de rango (000-999): {sec_int}")
    return f"{cumun}{dist_int:02d}{sec_int:03d}"


def normalize_cusec(raw: str | int) -> str:
    """Normaliza una cadena o entero a código CUSEC estricto de 10 dígitos."""
    text = str(raw).strip()
    match = re.search(r"(\d{9,10})", text)
    if not match:
        raise ValueError(f"No se encontró código CUSEC válido de 10 dígitos en: {raw!r}")
    padded = match.group(1).zfill(10)
    prov_int = int(padded[:2])
    if not (1 <= prov_int <= 52):
        raise ValueError(f"Provincia INE inválida en CUSEC: {padded}")
    return padded


def normalize_party(raw: Optional[str], allow_abst: bool = False) -> str:
    """Homologa siglas territoriales o nombres completos al código canónico."""
    if raw is None:
        return "OTROS"
    cleaned = re.sub(r"\s+", " ", str(raw).strip().upper())
    if not cleaned:
        return "OTROS"
    if cleaned in PARTY_ALIASES:
        code = PARTY_ALIASES[cleaned]
        if code == "ABST" and not allow_abst:
            return "OTROS"
        return code
    if "SUMAR" in cleaned:
        return "SUMAR"
    # Coincidencias por prefijo frecuente en coaliciones autonómicas
    for prefix, canonical in (
        ("PSOE", "PSOE"),
        ("PSC", "PSOE"),
        ("PSE-EE", "PSOE"),
        ("PSPV", "PSOE"),
        ("SUMAR", "SUMAR"),
        ("COMPROMIS", "SUMAR"),
        ("COMPROMÍS", "SUMAR"),
        ("ERC", "ERC"),
        ("JUNTS", "JUNTS"),
        ("JXCAT", "JUNTS"),
        ("BILDU", "BILDU"),
        ("EAJ", "PNV"),
        ("PNV", "PNV"),
        ("BNG", "BNG"),
        ("VOX", "VOX"),
        ("PP", "PP"),
    ):
        if cleaned.startswith(prefix):
            return canonical
    return "OTROS"


def parse_spanish_float(value: Any) -> Optional[float]:
    """Convierte valores numéricos españoles (coma decimal) y gestiona censura INE ('.', '..')."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        if math.isnan(value) or math.isinf(value):
            return None
        return float(value)
    text = str(value).strip()
    if text in {"", ".", "..", "...", "-", "—", "NA", "N/A", "null", "None", "nan", "NaN"}:
        return None
    # Formato español: 21.450,75 o 14,2
    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "," in text:
        text = text.replace(",", ".")
    elif text.count(".") > 1:
        text = text.replace(".", "")
    text = text.replace("%", "").replace("€", "").strip()
    try:
        parsed = float(text)
        return None if (math.isnan(parsed) or math.isinf(parsed)) else parsed
    except ValueError:
        return None


def rake_weights(
    records: Sequence[Mapping[str, Any]],
    targets: Mapping[str, Mapping[str, float]] | Mapping[str, float],
    weight_key: str = "w",
    vote_key: str = "v",
    max_iter: int = 50,
    tol: float = 1e-6,
    min_w: float = 0.2,
    max_w: float = 5.0,
) -> np.ndarray:
    """Calibra pesos muestrales mediante Raking / IPF (Iterative Proportional Fitting).

    Admite:
    - `targets` como dict simple `{partido: proporcion}` (se aplica sobre `vote_key`), o
    - `targets` como dict multi-marginal `{columna: {categoria: proporcion}}`.

    Garantiza recorte de pesos extremos en `[min_w, max_w]`, media de pesos unitaria (~1.0)
    y parada por tolerancia `tol` o `max_iter` iteraciones.
    """
    n = len(records)
    if n == 0:
        return np.array([], dtype=np.float64)

    # Normalizar formato de targets a dict de marginales
    if targets and all(isinstance(v, (int, float)) for v in targets.values()):
        marginals: Dict[str, Dict[str, float]] = {
            vote_key: {str(k): float(v) for k, v in targets.items()}  # type: ignore[arg-type]
        }
    else:
        marginals = {
            str(col): {str(k): float(v) for k, v in dist.items()}  # type: ignore[union-attr]
            for col, dist in targets.items()
        }

    # Normalizar cada marginal para que sume 1.0 sobre las categorías presentes en la muestra
    weights = np.array([float(r.get(weight_key, 1.0)) for r in records], dtype=np.float64)
    weights = np.clip(weights, min_w, max_w)
    weights = weights * (n / weights.sum())

    # Precalcular máscaras por columna y categoría
    col_masks: List[Tuple[str, Dict[str, np.ndarray], Dict[str, float]]] = []
    for col, raw_dist in marginals.items():
        values = np.array([str(r.get(col, "")) for r in records])
        present_targets: Dict[str, float] = {}
        masks: Dict[str, np.ndarray] = {}
        for cat, target_share in raw_dist.items():
            if target_share <= 0:
                continue
            mask = values == cat
            if np.any(mask):
                masks[cat] = mask
                present_targets[cat] = target_share
        total_t = sum(present_targets.values())
        if total_t > 0:
            present_targets = {k: v / total_t for k, v in present_targets.items()}
            col_masks.append((col, masks, present_targets))

    if not col_masks:
        return np.round(weights, 4)

    for _ in range(max_iter):
        max_diff = 0.0
        for _, masks, norm_targets in col_masks:
            total_w = float(weights.sum())
            if total_w <= 0:
                break
            for cat, target_share in norm_targets.items():
                mask = masks[cat]
                current_w = float(weights[mask].sum())
                if current_w <= 0:
                    continue
                current_share = current_w / total_w
                diff = abs(current_share - target_share)
                if diff > max_diff:
                    max_diff = diff
                factor = target_share / current_share
                weights[mask] *= factor

            # Re-normalizar para mantener media = 1.0 y recortar pesos extremos
            weights = weights * (n / weights.sum())
            weights = np.clip(weights, min_w, max_w)
            weights = weights * (n / weights.sum())
            # Asegurar que el reescalado no saca valores del rango [min_w, max_w]
            weights = np.clip(weights, min_w, max_w)

        if max_diff < tol:
            break

    return np.round(weights, 4)


def round_geojson_coords(obj: Any, decimals: int = 5) -> Any:
    """Redondea recursivamente todas las coordenadas numéricas de un objeto GeoJSON."""
    if isinstance(obj, dict):
        result: Dict[str, Any] = {}
        for k, v in obj.items():
            if k == "coordinates":
                result[k] = _round_coords_recursive(v, decimals)
            else:
                result[k] = round_geojson_coords(v, decimals)
        return result
    if isinstance(obj, list):
        return [round_geojson_coords(item, decimals) for item in obj]
    return obj


def _round_coords_recursive(coords: Any, decimals: int) -> Any:
    if isinstance(coords, (int, float)):
        return round(float(coords), decimals)
    if isinstance(coords, list):
        return [_round_coords_recursive(item, decimals) for item in coords]
    return coords


def compute_winner(votes: Mapping[str, int]) -> str:
    """Devuelve el partido ganador entre candidaturas identificadas (el cajón agregado OTROS no compite como partido único)."""
    if not votes:
        return "OTROS"
    named = {k: v for k, v in votes.items() if k != "OTROS" and v > 0}
    pool = named if named else votes
    return max(pool.items(), key=lambda item: (item[1], -PARTY_ORDER.index(item[0]) if item[0] in PARTY_ORDER else -99))[0]


def aggregate_sections_to_municipal(
    sections: Iterable[Mapping[str, Any]],
    coords_by_cumun: Optional[Mapping[str, Tuple[float, float]]] = None,
) -> List[Dict[str, Any]]:
    """Agrega registros de sección censal (CUSEC) a nivel municipal (CUMUN)."""
    grouped: Dict[str, List[Mapping[str, Any]]] = {}
    for sec in sections:
        cumun = str(sec["cumun"])
        grouped.setdefault(cumun, []).append(sec)

    municipal: List[Dict[str, Any]] = []
    ine_fields = [
        "net_income_person",
        "net_income_household",
        "pct_age_18_29",
        "pct_age_65_plus",
        "pct_female",
        "pct_higher_ed",
        "pct_self_employed",
        "pct_unemployed",
    ]

    for cumun in sorted(grouped.keys()):
        rows = grouped[cumun]
        first = rows[0]
        census = sum(int(r["census"]) for r in rows)
        valid_votes = sum(int(r["valid_votes"]) for r in rows)
        votes: Dict[str, int] = {}
        for r in rows:
            for party, count in r["votes"].items():
                votes[party] = votes.get(party, 0) + int(count)
        ordered_votes = {p: votes[p] for p in PARTY_ORDER if votes.get(p, 0) > 0}
        turnout_pct = round((valid_votes / census) * 100.0, 2) if census > 0 else 0.0

        ine_agg: Dict[str, Optional[float]] = {}
        for field in ine_fields:
            weighted_sum = 0.0
            weight_total = 0.0
            for r in rows:
                val = (r.get("ine") or {}).get(field)
                if val is not None:
                    w = float(r["census"])
                    weighted_sum += float(val) * w
                    weight_total += w
            if weight_total > 0:
                decimals = 0 if "income" in field else 1
                avg = weighted_sum / weight_total
                ine_agg[field] = int(round(avg)) if decimals == 0 else round(avg, decimals)
            else:
                ine_agg[field] = None

        item: Dict[str, Any] = {
            "cumun": cumun,
            "prov_code": str(first["prov_code"]),
            "municipality": str(first["municipality"]),
            "province": str(first["province"]),
            "ccaa": str(first["ccaa"]),
            "sections_count": len(rows),
            "census": census,
            "valid_votes": valid_votes,
            "turnout_pct": turnout_pct,
            "winner": compute_winner(ordered_votes),
            "votes": ordered_votes,
            "ine": ine_agg,
        }
        if coords_by_cumun and cumun in coords_by_cumun:
            lat, lng = coords_by_cumun[cumun]
            item["lat"] = round(lat, 5)
            item["lng"] = round(lng, 5)
        municipal.append(item)

    return municipal
