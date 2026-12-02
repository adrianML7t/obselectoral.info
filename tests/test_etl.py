"""Tests automatizados para el pipeline ETL, códigos INE, raking y esquemas JSON generados."""

from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np
import pytest

from etl.common import (
    PARTY_ORDER,
    format_cumun,
    format_cusec,
    normalize_cumun,
    normalize_cusec,
    normalize_party,
    parse_spanish_float,
    rake_weights,
    round_geojson_coords,
)
from etl.generate_demo_data import OFFICIAL_TARGETS_2026, generate_all
from etl.ingest_ine import load_ine_csv


ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"


def test_ine_codes_formatting_and_validation() -> None:
    assert format_cumun(28, 79) == "28079"
    assert format_cumun("8", "19") == "08019"
    assert format_cusec(28, 79, 1, 1) == "2807901001"
    assert format_cusec("8", "19", "2", "14") == "0801902014"
    assert normalize_cumun("8019") == "08019"
    assert normalize_cusec("2807901001 Madrid distrito 01 sección 001") == "2807901001"

    with pytest.raises(ValueError):
        format_cumun(99, 1)
    with pytest.raises(ValueError):
        normalize_cusec("sin-codigo")


def test_party_normalization_handles_regional_aliases() -> None:
    assert normalize_party("PSC-PSOE") == "PSOE"
    assert normalize_party("PSE-EE (PSOE)") == "PSOE"
    assert normalize_party("PSPV-PSOE") == "PSOE"
    assert normalize_party("Compromís-Sumar") == "SUMAR"
    assert normalize_party("JXCAT-JUNTS") == "JUNTS"
    assert normalize_party("EAJ-PNV") == "PNV"
    assert normalize_party("EH Bildu") == "BILDU"
    assert normalize_party("BNG") == "BNG"
    assert normalize_party("Partido Desconocido XYZ") == "OTROS"
    assert normalize_party("Abstención", allow_abst=True) == "ABST"
    assert normalize_party("Abstención", allow_abst=False) == "OTROS"


def test_spanish_float_parsing_and_censored_values() -> None:
    assert parse_spanish_float("21.450,75") == pytest.approx(21450.75)
    assert parse_spanish_float("14,2") == pytest.approx(14.2)
    assert parse_spanish_float(".") is None
    assert parse_spanish_float("..") is None
    assert parse_spanish_float("") is None


def test_raking_ipf_converges_and_clips_extreme_weights() -> None:
    rng = np.random.default_rng(42)
    n = 4000
    votes = rng.choice(["PP", "PSOE", "VOX", "ABST"], size=n, p=[0.30, 0.30, 0.20, 0.20])
    sexes = rng.choice(["M", "F"], size=n, p=[0.50, 0.50])
    records = [{"w": float(rng.uniform(0.6, 1.8)), "v": str(v), "sex": str(s)} for v, s in zip(votes, sexes)]

    targets = {
        "v": {"PP": 0.25, "PSOE": 0.22, "VOX": 0.13, "ABST": 0.40},
        "sex": {"M": 0.48, "F": 0.52},
    }
    rw = rake_weights(records, targets, min_w=0.2, max_w=5.0)

    assert len(rw) == n
    assert float(rw.min()) >= 0.2 - 1e-6
    assert float(rw.max()) <= 5.0 + 1e-6

    total_w = float(rw.sum())
    for party, target_share in targets["v"].items():
        actual_share = float(rw[votes == party].sum()) / total_w
        assert actual_share == pytest.approx(target_share, abs=1e-3)

    for sex, target_share in targets["sex"].items():
        actual_share = float(rw[sexes == sex].sum()) / total_w
        assert actual_share == pytest.approx(target_share, abs=1e-3)


def test_round_geojson_coords_to_five_decimals() -> None:
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[[-3.7037901234, 40.4167754321], [-3.7000019, 40.4199999]]],
                },
            }
        ],
    }
    rounded = round_geojson_coords(fc, decimals=5)
    coords = rounded["features"][0]["geometry"]["coordinates"][0]
    assert coords[0] == [-3.70379, 40.41678]
    assert coords[1] == [-3.7, 40.42]


def test_load_ine_csv_with_spanish_decimals_and_censorship(tmp_path: Path) -> None:
    csv_file = tmp_path / "adrh_sample.csv"
    csv_file.write_text(
        "Secciones;Renta neta media por persona;Porcentaje estudios superiores;Tasa paro\n"
        "2807901001 Madrid sección 01001;21.450,5;48,5;6,8\n"
        "0801901001 Barcelona sección 01001;19.200;..;.\n",
        encoding="utf-8",
    )
    parsed = load_ine_csv(csv_file)
    assert parsed["2807901001"]["net_income_person"] == pytest.approx(21450.5)
    assert parsed["2807901001"]["pct_higher_ed"] == pytest.approx(48.5)
    assert parsed["0801901001"]["pct_higher_ed"] is None
    assert parsed["0801901001"]["pct_unemployed"] is None


def test_generated_demo_datasets_meet_contract_and_size_limits(tmp_path: Path) -> None:
    demo_dir = tmp_path / "demo_data"
    generate_all(demo_dir)

    manifest = json.loads((demo_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["is_demo_data"] is True
    assert manifest["elections"]["2023"]["cis_sample_size"] == 10000
    assert manifest["elections"]["2026"]["cis_sample_size"] == 10000

    geo_index = json.loads((demo_dir / "geo" / "index.json").read_text(encoding="utf-8"))
    assert len(geo_index) == 8
    total_geo_features = 0
    for item in geo_index:
        geo_path = demo_dir / item["geo_file"]
        assert geo_path.exists()
        fc = json.loads(geo_path.read_text(encoding="utf-8"))
        assert fc["type"] == "FeatureCollection"
        assert len(fc["features"]) == 30
        total_geo_features += len(fc["features"])
    assert total_geo_features == 240

    sections_26 = json.loads((demo_dir / "sections_2026.json").read_text(encoding="utf-8"))
    municipal_26 = json.loads((demo_dir / "municipal_2026.json").read_text(encoding="utf-8"))
    assert len(sections_26) == 240
    assert len(municipal_26) == 40

    cusec_re = re.compile(r"^\d{10}$")
    cumun_re = re.compile(r"^\d{5}$")
    for sec in sections_26:
        assert cusec_re.match(sec["cusec"])
        assert cumun_re.match(sec["cumun"])
        assert sec["winner"] in PARTY_ORDER
        assert sec["valid_votes"] == sum(sec["votes"].values())
        assert sec["ine"]["net_income_person"] > 0

    cis_26 = json.loads((demo_dir / "cis_2026.json").read_text(encoding="utf-8"))
    assert len(cis_26) == 10000
    total_rw = sum(r["rw"] for r in cis_26)
    abst_rw_share = sum(r["rw"] for r in cis_26 if r["v"] == "ABST") / total_rw
    assert abst_rw_share == pytest.approx(OFFICIAL_TARGETS_2026["ABST"], abs=0.015)

    total_bytes = sum(p.stat().st_size for p in demo_dir.rglob("*") if p.is_file())
    assert total_bytes < 5 * 1024 * 1024


def test_official_23j_and_29n_datasets_in_public_data() -> None:
    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["is_demo_data"] is False
    assert manifest["elections"]["2023"]["municipal_ready"] is True
    assert manifest["elections"]["2026"]["municipal_ready"] is True
    assert manifest["elections"]["2026"]["sections_ready"] is False

    provinces_26 = json.loads((DATA_DIR / "provinces_2026.json").read_text(encoding="utf-8"))
    assert len(provinces_26) == 52
    assert sum(p["seats"] for p in provinces_26) == 350
    assert sum(p["valid_votes"] for p in provinces_26) == 28_290_539
    seats_26: dict[str, int] = {}
    for p in provinces_26:
        for party, s in p["official_seats_by_party"].items():
            seats_26[party] = seats_26.get(party, 0) + s
    assert seats_26 == {
        "PP": 132,
        "PSOE": 116,
        "VOX": 52,
        "ERC": 11,
        "FA": 10,
        "BILDU": 7,
        "JUNTS": 5,
        "ADELANTE": 4,
        "COMPROMIS": 3,
        "BNG": 3,
        "PNV": 3,
        "CCA": 2,
        "UPN": 2,
    }
    assert all(p["winner"] != "OTROS" for p in provinces_26)
    navarra_26 = next(p for p in provinces_26 if p["prov_code"] == "31")
    assert navarra_26["winner"] == "PSOE"
    assert navarra_26["official_seats_by_party"] == {"PSOE": 2, "UPN": 2, "BILDU": 1}
    municipal_26 = json.loads((DATA_DIR / "municipal_2026.json").read_text(encoding="utf-8"))
    assert len(municipal_26) == 8132
    assert sum(m["valid_votes"] for m in municipal_26) == 28_290_539
    assert all(m["winner"] != "OTROS" for m in municipal_26 if m["valid_votes"] > 0)

    provinces = json.loads((DATA_DIR / "provinces_2023.json").read_text(encoding="utf-8"))
    assert len(provinces) == 52
    assert sum(p["seats"] for p in provinces) == 350

    seats_by_party: dict[str, int] = {}
    for p in provinces:
        for party, s in p["official_seats_by_party"].items():
            seats_by_party[party] = seats_by_party.get(party, 0) + s
    assert seats_by_party["PP"] == 137
    assert seats_by_party["PSOE"] == 121
    assert seats_by_party["VOX"] == 33
    assert seats_by_party["SUMAR"] == 31
    assert sum(seats_by_party.values()) == 350

    municipal = json.loads((DATA_DIR / "municipal_2023.json").read_text(encoding="utf-8"))
    assert len(municipal) == 8131
    assert all("lat" in m and "lng" in m for m in municipal)
    assert any(m["ine"]["net_income_person"] is not None for m in municipal)
    assert any(m["ine"]["pct_unemployed"] is not None for m in municipal)

    assert manifest["elections"]["2023"]["sections_ready"] is True
    assert manifest["elections"]["2023"]["sections_partitioned"] is True
    mad_sections = json.loads((DATA_DIR / "sections" / "2023" / "28.json").read_text(encoding="utf-8"))
    mad_geo = json.loads((DATA_DIR / "geo" / "28.geojson").read_text(encoding="utf-8"))
    assert len(mad_sections) > 4000
    assert len(mad_geo["features"]) > 4000
    incomes = [s["ine"]["net_income_person"] for s in mad_sections if s["ine"]["net_income_person"] is not None]
    assert len(incomes) > 4000
    assert min(incomes) > 5000 and max(incomes) > 30000
