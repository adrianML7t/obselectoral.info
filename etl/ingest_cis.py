"""Parser CLI para microdatos individuales postelectorales del CIS (.sav o .csv).

Lee ficheros SPSS (`.sav`, mediante `pyreadstat` si está instalado) o CSV, recodifica
valores perdidos (`98`, `99`, `NC`, `NS`), calibra los pesos `rw` aplicando Raking (IPF)
contra el escrutinio real y exporta `cis_{year}.json` en formato compacto (< 100 bytes/registro).
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional

import pandas as pd

try:
    from etl.common import normalize_party, rake_weights
except ImportError:
    from common import normalize_party, rake_weights  # type: ignore[no-redef]


MISSING_TOKENS = {"98", "99", "998", "999", "NC", "NS", "N.C.", "N.S.", "NA", "NAN", "", "NONE"}

SEX_MAP = {"1": "M", "H": "M", "M": "M", "HOMBRE": "M", "2": "F", "MUJER": "F", "F": "F"}

EDU_MAP = {
    "1": "primaria",
    "PRIMARIA": "primaria",
    "SIN ESTUDIOS": "primaria",
    "2": "secundaria",
    "SECUNDARIA": "secundaria",
    "FP": "secundaria",
    "BACHILLERATO": "secundaria",
    "3": "superior",
    "SUPERIOR": "superior",
    "UNIVERSITARIOS": "superior",
}

LAB_MAP = {
    "1": "asalariado",
    "ASALARIADO": "asalariado",
    "TRABAJA": "asalariado",
    "2": "autonomo",
    "AUTONOMO": "autonomo",
    "AUTÓNOMO": "autonomo",
    "3": "parado",
    "PARADO": "parado",
    "DESEMPLEADO": "parado",
    "4": "jubilado",
    "JUBILADO": "jubilado",
    "PENSIONISTA": "jubilado",
    "5": "estudiante_otros",
    "ESTUDIANTE": "estudiante_otros",
    "ESTUDIANTE_OTROS": "estudiante_otros",
    "OTROS": "estudiante_otros",
}

CLS_MAP = {
    "1": "alta",
    "ALTA": "alta",
    "MEDIA-ALTA": "alta",
    "2": "media",
    "MEDIA": "media",
    "3": "trabajadora",
    "TRABAJADORA": "trabajadora",
    "OBRERA": "trabajadora",
    "BAJA": "trabajadora",
}


def _clean_token(val: Any) -> Optional[str]:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return None
    token = str(val).strip().upper()
    if token.endswith(".0"):
        token = token[:-2]
    if token in MISSING_TOKENS:
        return None
    return token


def _age_to_bracket(val: Any) -> Optional[str]:
    token = _clean_token(val)
    if token is None:
        return None
    if token in {"18-24", "25-34", "35-44", "45-54", "55-64", "65+"}:
        return token
    try:
        age = int(float(token))
    except ValueError:
        return None
    if age < 18 or age > 110:
        return None
    if age <= 24:
        return "18-24"
    if age <= 34:
        return "25-34"
    if age <= 44:
        return "35-44"
    if age <= 54:
        return "45-54"
    if age <= 64:
        return "55-64"
    return "65+"


def read_cis_table(input_path: Path) -> pd.DataFrame:
    """Lee un fichero .sav (vía pyreadstat opcional) o .csv del CIS."""
    suffix = input_path.suffix.lower()
    if suffix == ".sav":
        try:
            import pyreadstat  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "Para leer ficheros SPSS (.sav) instala la dependencia opcional: pip install pyreadstat"
            ) from exc
        df, _ = pyreadstat.read_sav(str(input_path))
        return df
    return pd.read_csv(input_path, low_memory=False)


def transform_cis_dataframe(
    df: pd.DataFrame,
    targets: Optional[Mapping[str, float]] = None,
) -> List[Dict[str, Any]]:
    """Recodifica microdatos del CIS y aplica raking contra el escrutinio real."""
    cols = {c.lower(): c for c in df.columns}

    def pick(*names: str) -> Optional[str]:
        for name in names:
            if name in cols:
                return cols[name]
        return None

    col_w = pick("w", "peso", "pondera")
    col_sex = pick("sex", "sexo")
    col_age = pick("age", "edad", "tramo_edad")
    col_edu = pick("edu", "estudios", "nivel_estudios")
    col_lab = pick("lab", "situacion_laboral", "sitlab")
    col_cls = pick("cls", "clase", "clase_social")
    col_ccaa = pick("ccaa", "comunidad")
    col_v = pick("v", "voto", "recuerdo_voto", "voto_actual")
    col_pv = pick("pv", "voto_anterior", "recuerdo_anterior")

    records: List[Dict[str, Any]] = []
    for _, row in df.iterrows():
        v_raw = _clean_token(row[col_v]) if col_v else None
        if v_raw is None:
            continue
        sex_tok = _clean_token(row[col_sex]) if col_sex else None
        age_br = _age_to_bracket(row[col_age]) if col_age else None
        edu_tok = _clean_token(row[col_edu]) if col_edu else None
        lab_tok = _clean_token(row[col_lab]) if col_lab else None
        cls_tok = _clean_token(row[col_cls]) if col_cls else None
        ccaa_tok = _clean_token(row[col_ccaa]) if col_ccaa else None
        pv_raw = _clean_token(row[col_pv]) if col_pv else None

        if not (sex_tok and age_br):
            continue

        w_val = 1.0
        if col_w is not None and pd.notna(row[col_w]):
            try:
                w_val = max(0.2, min(5.0, float(row[col_w])))
            except ValueError:
                w_val = 1.0

        records.append(
            {
                "w": round(w_val, 3),
                "rw": round(w_val, 3),
                "sex": SEX_MAP.get(sex_tok, "F"),
                "age": age_br,
                "edu": EDU_MAP.get(edu_tok or "", "secundaria"),
                "lab": LAB_MAP.get(lab_tok or "", "asalariado"),
                "cls": CLS_MAP.get(cls_tok or "", "media"),
                "ccaa": (ccaa_tok or "MD")[:2],
                "v": normalize_party(v_raw, allow_abst=True),
                "pv": normalize_party(pv_raw, allow_abst=True) if pv_raw else "ABST",
            }
        )

    if targets and records:
        raked = rake_weights(records, targets, weight_key="w", vote_key="v")
        for rec, rw in zip(records, raked):
            rec["rw"] = round(float(rw), 3)

    return records


def ingest_cis(input_path: Path, output_path: Path, targets_path: Optional[Path] = None) -> int:
    df = read_cis_table(input_path)
    targets: Optional[Dict[str, float]] = None
    if targets_path is not None:
        targets = json.loads(targets_path.read_text(encoding="utf-8"))
    records = transform_cis_dataframe(df, targets=targets)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(records, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(records)


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingesta y calibración Raking de microdatos CIS (.sav o .csv).")
    parser.add_argument("--input", required=True, type=Path, help="Fichero .sav o .csv de microdatos del CIS.")
    parser.add_argument("--output", required=True, type=Path, help="Ruta JSON de salida (p. ej. public/data/cis_2026.json).")
    parser.add_argument(
        "--targets",
        type=Path,
        default=None,
        help="JSON opcional con porcentajes reales de voto+abstención para calibración Raking (IPF).",
    )
    args = parser.parse_args()

    count = ingest_cis(args.input, args.output, args.targets)
    print(f"[OK] Exportados {count} microdatos CIS calibrados en {args.output}")


if __name__ == "__main__":
    main()
