"""Parser CLI para indicadores socioeconómicos del INE (ADRH y Censo Anual).

Lee CSVs descargados del INE (separador `;` o `,`, decimales con coma española `,` y
valores censurados `.` o `..` tratados como `null`), extrae el código `CUSEC` de 10 dígitos
y realiza un *left join* sobre `sections_{year}.json`, recalculando opcionalmente el
agregado municipal en `municipal_{year}.json`.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
from typing import Any, Dict, Optional

try:
    from etl.common import aggregate_sections_to_municipal, normalize_cusec, parse_spanish_float
except ImportError:
    from common import aggregate_sections_to_municipal, normalize_cusec, parse_spanish_float  # type: ignore[no-redef]


INE_COLUMN_MAP: Dict[str, str] = {
    "renta neta media por persona": "net_income_person",
    "net_income_person": "net_income_person",
    "renta neta media por hogar": "net_income_household",
    "net_income_household": "net_income_household",
    "pct_age_18_29": "pct_age_18_29",
    "porcentaje poblacion 18-29": "pct_age_18_29",
    "pct_age_65_plus": "pct_age_65_plus",
    "porcentaje de poblacion de 65 y mas anos": "pct_age_65_plus",
    "pct_female": "pct_female",
    "porcentaje mujeres": "pct_female",
    "pct_higher_ed": "pct_higher_ed",
    "porcentaje estudios superiores": "pct_higher_ed",
    "pct_self_employed": "pct_self_employed",
    "porcentaje autonomos": "pct_self_employed",
    "pct_unemployed": "pct_unemployed",
    "tasa paro": "pct_unemployed",
}


def _detect_delimiter(sample: str) -> str:
    return ";" if sample.count(";") >= sample.count(",") else ","


def load_ine_csv(csv_path: Path) -> Dict[str, Dict[str, Optional[float]]]:
    """Carga un CSV del INE (formato ancho o formato largo Indicador/Total) indexado por CUSEC."""
    raw_text = csv_path.read_text(encoding="utf-8-sig", errors="replace")
    delimiter = _detect_delimiter(raw_text[:2048])
    reader = csv.DictReader(raw_text.splitlines(), delimiter=delimiter)
    headers = [h.strip() for h in (reader.fieldnames or [])]
    headers_lower = {h.lower(): h for h in headers}

    cusec_col = next(
        (
            headers_lower[k]
            for k in ("cusec", "secciones", "seccion", "sección", "unidad territorial", "codigo_seccion")
            if k in headers_lower
        ),
        headers[0] if headers else "",
    )

    is_long_format = any(k in headers_lower for k in ("indicadores de renta media", "indicador", "variable")) and (
        "total" in headers_lower or "valor" in headers_lower
    )

    data: Dict[str, Dict[str, Optional[float]]] = {}
    for row in reader:
        raw_cusec = row.get(cusec_col)
        if not raw_cusec:
            continue
        try:
            cusec = normalize_cusec(raw_cusec)
        except ValueError:
            continue

        target = data.setdefault(cusec, {})
        if is_long_format:
            ind_col = next(
                headers_lower[k]
                for k in ("indicadores de renta media", "indicador", "variable")
                if k in headers_lower
            )
            val_col = headers_lower.get("total") or headers_lower.get("valor")
            ind_name = (row.get(ind_col) or "").strip().lower()
            mapped = _match_ine_field(ind_name)
            if mapped and val_col:
                target[mapped] = parse_spanish_float(row.get(val_col))
        else:
            for col_lower, original_col in headers_lower.items():
                mapped = _match_ine_field(col_lower)
                if mapped:
                    target[mapped] = parse_spanish_float(row.get(original_col))

    return data


def _match_ine_field(name: str) -> Optional[str]:
    cleaned = (
        name.lower()
        .replace("á", "a")
        .replace("é", "e")
        .replace("í", "i")
        .replace("ó", "o")
        .replace("ú", "u")
        .replace("ñ", "n")
        .strip()
    )
    if cleaned in INE_COLUMN_MAP:
        return INE_COLUMN_MAP[cleaned]
    for pattern, field in INE_COLUMN_MAP.items():
        if pattern in cleaned:
            return field
    return None


def merge_ine_into_sections(
    sections_path: Path,
    adrh_path: Optional[Path] = None,
    census_path: Optional[Path] = None,
    output_path: Optional[Path] = None,
    municipal_output: Optional[Path] = None,
) -> int:
    """Realiza *left join* de ADRH y Censo Anual INE sobre `sections_{year}.json` por CUSEC."""
    sections = json.loads(sections_path.read_text(encoding="utf-8"))
    merged_ine: Dict[str, Dict[str, Optional[float]]] = {}

    for source in (adrh_path, census_path):
        if source is None:
            continue
        loaded = load_ine_csv(source)
        for cusec, values in loaded.items():
            merged_ine.setdefault(cusec, {}).update(values)

    matched = 0
    for sec in sections:
        cusec = normalize_cusec(sec["cusec"])
        ine_row = merged_ine.get(cusec)
        if ine_row:
            matched += 1
            sec.setdefault("ine", {})
            for field, val in ine_row.items():
                sec["ine"][field] = val

    out_path = output_path or sections_path
    out_path.write_text(json.dumps(sections, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    if municipal_output is not None:
        coords: Dict[str, Any] = {}
        if municipal_output.exists():
            existing_mun = json.loads(municipal_output.read_text(encoding="utf-8"))
            for item in existing_mun:
                if "lat" in item and "lng" in item:
                    coords[item["cumun"]] = (float(item["lat"]), float(item["lng"]))
        municipal = aggregate_sections_to_municipal(sections, coords_by_cumun=coords or None)
        municipal_output.write_text(json.dumps(municipal, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    return matched


def main() -> None:
    parser = argparse.ArgumentParser(description="Left join de CSVs del INE (ADRH y Censo) sobre sections_{year}.json.")
    parser.add_argument("--sections", required=True, type=Path, help="Ruta a sections_{year}.json.")
    parser.add_argument("--adrh", type=Path, default=None, help="CSV del Atlas de Distribución de Renta (ADRH).")
    parser.add_argument("--census", type=Path, default=None, help="CSV del Censo Anual por sección censal.")
    parser.add_argument("--output", type=Path, default=None, help="Ruta de salida (por defecto sobrescribe --sections).")
    parser.add_argument("--municipal", type=Path, default=None, help="Ruta opcional a municipal_{year}.json a recalcular.")
    args = parser.parse_args()

    matched = merge_ine_into_sections(
        sections_path=args.sections,
        adrh_path=args.adrh,
        census_path=args.census,
        output_path=args.output,
        municipal_output=args.municipal,
    )
    print(f"[OK] Cruzados indicadores INE en {matched} secciones censales.")


if __name__ == "__main__":
    main()
