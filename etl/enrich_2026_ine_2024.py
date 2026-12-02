"""Enriquece `provinces_2026.json` y `municipal_2026.json` con el último año oficial publicado por el INE (2024).

Lee directamente el periodo 2024 de los CSV oficiales ya descargados en `raw_data/`:
- ADRH tabla 30824 (`Med-Mediana30824.csv`): renta neta media por persona y por hogar (2024, publ. oct 2026).
- Censo Anual tabla 66595: tasa de paro por provincia y municipio (2024).
- Censo Anual tabla 70006: % trabajadores autónomos por provincia y municipio (2024).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, Optional, Tuple

try:
    from etl.build_official_2023 import parse_ine_spanish_number
except ImportError:
    from build_official_2023 import parse_ine_spanish_number  # type: ignore[no-redef]

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "raw_data"
DATA_DIR = ROOT / "public" / "data"


def parse_adrh_year(csv_path: Path, year: str) -> Dict[str, Dict[str, int]]:
    muni: Dict[str, Dict[str, int]] = {}
    token = f";{year};"
    with csv_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
        fh.readline()
        for line in fh:
            if token not in line:
                continue
            parts = line.rstrip("\r\n").split(";")
            if len(parts) < 6 or parts[4] != year:
                continue
            ind = parts[3]
            if ind == "Renta neta media por persona":
                field = "net_income_person"
            elif ind == "Renta neta media por hogar":
                field = "net_income_household"
            else:
                continue
            if parts[2].strip() or parts[1].strip():
                continue
            mun_col = parts[0].strip()
            if not mun_col:
                continue
            code = mun_col.split(" ", 1)[0]
            if len(code) != 5 or not code.isdigit():
                continue
            val = parse_ine_spanish_number(parts[5])
            if val is not None:
                muni.setdefault(code, {})[field] = int(round(val))
    return muni


def parse_activity_year(csv_path: Optional[Path], year: str) -> Tuple[Dict[str, float], Dict[str, float]]:
    if csv_path is None or not csv_path.exists():
        return {}, {}
    prov_acc: Dict[str, Dict[str, float]] = {}
    muni_acc: Dict[str, Dict[str, float]] = {}
    token = f";{year};"
    with csv_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
        fh.readline()
        for line in fh:
            if ";Total;" not in line or token not in line:
                continue
            parts = line.rstrip("\r\n").split(";")
            if len(parts) < 8 or parts[4] != "Total" or parts[6] != year:
                continue
            rel = parts[5]
            if rel not in ("Ocupado/a", "Parado/a"):
                continue
            if parts[3].strip():
                continue
            val = parse_ine_spanish_number(parts[7])
            if val is None:
                continue
            key = "occ" if rel == "Ocupado/a" else "unemp"
            mun_col = parts[2].strip()
            prov_col = parts[1].strip()
            if mun_col:
                code = mun_col.split(" ", 1)[0]
                if len(code) == 5 and code.isdigit():
                    muni_acc.setdefault(code, {})[key] = val
            elif prov_col:
                code = prov_col.split(" ", 1)[0]
                if len(code) == 2 and code.isdigit():
                    prov_acc.setdefault(code, {})[key] = val

    def to_rate(acc: Dict[str, Dict[str, float]]) -> Dict[str, float]:
        out: Dict[str, float] = {}
        for c, d in acc.items():
            active = d.get("occ", 0.0) + d.get("unemp", 0.0)
            if active > 0:
                out[c] = round((d.get("unemp", 0.0) / active) * 100.0, 1)
        return out

    return to_rate(prov_acc), to_rate(muni_acc)


def parse_self_employed_year(csv_path: Optional[Path], year: str) -> Tuple[Dict[str, float], Dict[str, float]]:
    if csv_path is None or not csv_path.exists():
        return {}, {}
    prov_acc: Dict[str, Dict[str, float]] = {}
    muni_acc: Dict[str, Dict[str, float]] = {}
    token = f";{year};"
    with csv_path.open("r", encoding="utf-8-sig", errors="replace") as fh:
        fh.readline()
        for line in fh:
            if ";Total;" not in line or token not in line:
                continue
            parts = line.rstrip("\r\n").split(";")
            if len(parts) < 8 or parts[4] != "Total" or parts[6] != year:
                continue
            if parts[3].strip():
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
            mun_col = parts[2].strip()
            prov_col = parts[1].strip()
            if mun_col:
                code = mun_col.split(" ", 1)[0]
                if len(code) == 5 and code.isdigit():
                    muni_acc.setdefault(code, {})[key] = val
            elif prov_col:
                code = prov_col.split(" ", 1)[0]
                if len(code) == 2 and code.isdigit():
                    prov_acc.setdefault(code, {})[key] = val

    def to_rate(acc: Dict[str, Dict[str, float]]) -> Dict[str, float]:
        out: Dict[str, float] = {}
        for c, d in acc.items():
            tot = d.get("tot", 0.0)
            if tot > 0:
                out[c] = round((d.get("self", 0.0) / tot) * 100.0, 1)
        return out

    return to_rate(prov_acc), to_rate(muni_acc)


def main() -> None:
    adrh_path = RAW_DIR / "INE" / "Med-Mediana30824.csv"
    act_path = next(iter((RAW_DIR / "INE").glob("*66595.csv")), None)
    self_path = next(iter(RAW_DIR.glob("*70006.csv")), None) or next(iter((RAW_DIR / "INE").glob("*70006.csv")), None)

    muni_adrh = parse_adrh_year(adrh_path, "2024")
    prov_unemp, muni_unemp = parse_activity_year(act_path, "2024")
    prov_self, muni_self = parse_self_employed_year(self_path, "2024")
    print(f"INE 2024 -> ADRH: {len(muni_adrh)} mun. | Paro: {len(prov_unemp)} prov., {len(muni_unemp)} mun. | Autónomos: {len(prov_self)} prov., {len(muni_self)} mun.")

    muni_26_path = DATA_DIR / "municipal_2026.json"
    prov_26_path = DATA_DIR / "provinces_2026.json"
    municipal_26 = json.loads(muni_26_path.read_text(encoding="utf-8"))
    provinces_26 = json.loads(prov_26_path.read_text(encoding="utf-8"))

    inc_by_prov: Dict[str, Tuple[float, float]] = {}
    matched_adrh = 0
    matched_unemp = 0
    matched_self = 0

    for m in municipal_26:
        cumun = m["cumun"]
        adrh = muni_adrh.get(cumun)
        if adrh:
            m["ine"]["net_income_person"] = adrh.get("net_income_person")
            m["ine"]["net_income_household"] = adrh.get("net_income_household")
            if m["ine"]["net_income_person"] is not None:
                matched_adrh += 1
                num, den = inc_by_prov.get(m["prov_code"], (0.0, 0.0))
                w = float(m["census"])
                inc_by_prov[m["prov_code"]] = (num + m["ine"]["net_income_person"] * w, den + w)
        if cumun in muni_unemp:
            m["ine"]["pct_unemployed"] = muni_unemp[cumun]
            matched_unemp += 1
        if cumun in muni_self:
            m["ine"]["pct_self_employed"] = muni_self[cumun]
            matched_self += 1

    for p in provinces_26:
        code = p["prov_code"]
        num, den = inc_by_prov.get(code, (0.0, 0.0))
        if den > 0:
            p["ine"]["net_income_person"] = int(round(num / den))
        if code in prov_unemp:
            p["ine"]["pct_unemployed"] = prov_unemp[code]
        if code in prov_self:
            p["ine"]["pct_self_employed"] = prov_self[code]

    muni_26_path.write_text(json.dumps(municipal_26, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    prov_26_path.write_text(json.dumps(provinces_26, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    manifest_path = DATA_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest["generated_at"] = "2026-12-01T01:30:00Z"
    manifest["ine_reference"] = {"adrh_year": 2024, "census_year": 2024}
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[OK] municipal_2026 actualizado con INE 2024: renta={matched_adrh}, paro={matched_unemp}, autónomos={matched_self}")
    mad = next(m for m in municipal_26 if m["cumun"] == "28079")
    print("Spot-check Madrid 2026 (INE 2024):", mad["ine"])


if __name__ == "__main__":
    main()
