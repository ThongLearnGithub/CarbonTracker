"""Graph data and the edge weight model (speed -> time, speed -> CO2).

Shared by the offline pipeline (04_edge_weights.py) and the API.
"""
import csv
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent  # carbon_backend/routing
GRAPH = ROOT / "data" / "graph"
WEIGHTS = ROOT / "data" / "weights"
CONFIG = ROOT / "config" / "weights_model.json"


def _resolve_energy(energy, const):
    if "fuel" in energy:
        energy["co2_g_per_mj"] = const["fuel_co2_g_per_mj"][energy["fuel"]]["value"]
    if energy.get("uses_grid"):
        energy["grid_kg_co2_per_kwh"] = const["grid_kg_co2_per_kwh"]["value"]


def load_config(path=CONFIG):
    """Read the JSON config and copy the shared CO2 constants into the profiles that reference them."""
    cfg = json.loads(Path(path).read_text(encoding="utf-8"))
    const = cfg["constants"]
    for p in cfg["profiles"].values():
        if p["energy"] is None:
            continue
        _resolve_energy(p["energy"], const)
        for tech in p.get("fleet", []):
            _resolve_energy(tech["energy"], const)
    return cfg


def load_edges(with_geometry=False):
    """edges.csv -> dict of numpy arrays (plus string columns as lists)."""
    with open(GRAPH / "edges.csv", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    ints = ["edge_id", "u", "v", "n_signals", "motorcycle", "car", "bicycle", "foot",
            "lcc_motorcycle", "lcc_car", "lcc_bicycle", "lcc_foot"]
    cols = {c: np.array([int(r[c]) for r in rows], dtype=np.int64) for c in ints}
    cols["length_m"] = np.array([float(r["length_m"]) for r in rows])
    cols["maxspeed"] = np.array([_maxspeed(r["maxspeed"]) for r in rows])
    for c in ("highway", "name"):
        cols[c] = [r[c] for r in rows]
    if "slope_pct" in rows[0]:  # optional: mean slope of the edge in its direction of travel (%), from a DEM
        cols["slope_pct"] = np.array([float(r["slope_pct"] or 0) for r in rows])
    if with_geometry:
        cols["geometry_wkt"] = [r["geometry_wkt"] for r in rows]
    return cols


def load_nodes():
    with open(GRAPH / "nodes.csv", encoding="utf-8") as f:
        return {int(r["node_id"]): r for r in csv.DictReader(f)}


def _maxspeed(value):
    """OSM maxspeed -> km/h (nan if missing / not numeric). Values like '50;40' take the lowest."""
    try:
        return min(float(x) for x in value.replace(" ", "").split(";") if x)
    except ValueError:
        return np.nan


def slot_for_time(cfg, hhmm):
    """'17:30' -> 'peak' if inside one of cfg['peak_hours'], else 'offpeak'."""
    minutes = lambda s: int(s[:2]) * 60 + int(s[3:5])
    t = minutes(hhmm)
    return "peak" if any(minutes(a) <= t < minutes(b) for a, b in cfg["peak_hours"]) else "offpeak"


# ---------------------------------------------------------------------------------------------
# Weight model
# ---------------------------------------------------------------------------------------------
def speed_kmh(edges, cfg, speed_class, slot):
    """Running speed per edge (km/h) for one speed class and time slot, before signal delay."""
    table = cfg["speeds_kmh"][speed_class]
    base = np.array([table.get(hw, table["default"]) for hw in edges["highway"]], dtype=float)
    if speed_class in ("motorcycle", "car"):
        base = np.fmin(base, edges["maxspeed"])  # fmin ignores nan (no maxspeed tag)
    if slot == "peak":
        major = set(cfg["major_roads"])
        f = cfg["peak_factor"][speed_class]
        base *= np.array([f["major"] if hw in major else f["minor"] for hw in edges["highway"]])
    return base


def measured_speed_kmh(edges, cfg, speed_class, slot):
    """Field-measured average speed v_avg per edge (already includes signal waiting), or None if the
    config has no measurement table for this (speed_class, slot)."""
    table = cfg.get("measured_vtb_kmh", {}).get(speed_class, {}).get(slot)
    if not table:
        return None
    fallback = cfg["measured_fallback"]

    def lookup(hw):
        if hw not in table:
            hw = fallback.get(hw, fallback["default"])
        return table[hw]

    return np.array([lookup(hw) for hw in edges["highway"]], dtype=float)


def travel_time_s(edges, cfg, speed_class, slot):
    v = measured_speed_kmh(edges, cfg, speed_class, slot)
    if v is not None:
        return edges["length_m"] / (v / 3.6)  # v_avg includes waiting: no extra signal delay
    v = speed_kmh(edges, cfg, speed_class, slot)
    return edges["length_m"] / (v / 3.6) + edges["n_signals"] * cfg["signal_delay_s"][speed_class][slot]


def energy_g_per_mj(energy):
    """g CO2 per MJ of the energy carrier: fuel directly, electricity from the grid factor (1 kWh = 3.6 MJ)."""
    return energy["co2_g_per_mj"] if "co2_g_per_mj" in energy else energy["grid_kg_co2_per_kwh"] * 1000 / 3.6


def co2_g_per_km(energy, v_kmh):
    """CO2 per km at average speed v. COPERT form: EC = (a v^2 + b v + g + d/v) / (e v^2 + z v + h) * (1 - RF), MJ/km."""
    if energy is None:
        return np.zeros_like(np.asarray(v_kmh, dtype=float))
    if energy["type"] == "electric":
        return np.full_like(np.asarray(v_kmh, dtype=float), energy["wh_per_km"] * energy["grid_kg_co2_per_kwh"])
    v = np.clip(np.asarray(v_kmh, dtype=float), energy["v_min"], energy["v_max"])
    ec = ((energy["alpha"] * v**2 + energy["beta"] * v + energy["gamma"] + energy["delta"] / v)
          / (energy["epsilon"] * v**2 + energy["zita"] * v + energy["hta"]) * (1 - energy["reduction_factor"]))
    return ec * energy_g_per_mj(energy)


def profile_g_per_km(profile, v_kmh):
    """EF(v) of a profile. Without `fleet` this is its single `energy`; with `fleet` it is the weighted mean
    EF_fleet(v) = sum_k w_k EF_k(v) over technologies (e.g. Euro classes)."""
    fleet = profile.get("fleet")
    if not fleet:
        return co2_g_per_km(profile["energy"], v_kmh)
    total = sum(f["weight"] for f in fleet)
    return sum(f["weight"] * co2_g_per_km(f["energy"], v_kmh) for f in fleet) / total


def corrections(cfg, profile):
    """Correction parameters of a profile: corrections.default overridden by corrections.profile_overrides[profile]."""
    c = cfg["corrections"]
    return {**c["default"], **c.get("profile_overrides", {}).get(profile, {})}


def edge_weights(edges, cfg, profile, slot):
    """(t seconds, CO2 grams) per edge.

    CO2_i = L_i * EF_fleet(v_i) * K_slope_i * K_load + AC_i, with v_i the edge's average speed including
    signal waiting. K_slope, K_load and AC are neutral (1, 1, 0) when their parameters in the config are 0."""
    p = cfg["profiles"][profile]
    t = travel_time_s(edges, cfg, p["speed_class"], slot)
    v_avg = edges["length_m"] / t * 3.6
    c = profile_g_per_km(p, v_avg) * edges["length_m"] / 1000
    if p["energy"] is None:
        return t, c
    k = corrections(cfg, profile)
    if "slope_pct" in edges:
        s = edges["slope_pct"]
        c = c * (1 + k["gradient_k_up_per_pct"] * np.maximum(s, 0) + k["gradient_k_down_per_pct"] * np.minimum(s, 0))
    c = c * (1 + k["load_k"] * k["load_payload_ratio"])
    if k["ac_power_kw"]:
        c = c + ac_g(p["energy"], k, t)
    return t, c


def ac_g(energy, k, t_s):
    """Air conditioning: P_AC [kW] * t [s] / 3600 = kWh; x 3.6 = MJ; fuel needs / engine efficiency, a battery does not."""
    eta = 1.0 if energy["type"] == "electric" or energy.get("uses_grid") else k["ac_engine_efficiency"]
    return k["ac_power_kw"] * np.asarray(t_s, dtype=float) / 1000 / eta * energy_g_per_mj(energy)


def cold_start_g(cfg, profile, length_m, time_s):
    """Cold-start excess CO2 of one trip: beta * L_trip * EF(v_trip) * (r_cold - 1). Zero when beta = 0 or r_cold = 1."""
    p = cfg["profiles"][profile]
    k = corrections(cfg, profile)
    if p["energy"] is None or not k["cold_start_beta"] or k["cold_start_ratio"] == 1:
        return 0.0
    v_trip = length_m / time_s * 3.6
    return float(k["cold_start_beta"] * length_m / 1000 * profile_g_per_km(p, v_trip) * (k["cold_start_ratio"] - 1))


def route_mean_speed_co2_g(cfg, profile, length_m, time_s):
    """Link-aggregated CO2 of a whole route: (sum L) * EF(sum L / sum t), instead of the sum over single edges.
    Avoids the COPERT v_min clip on short signal-heavy edges; excludes the K / AC corrections."""
    p = cfg["profiles"][profile]
    if p["energy"] is None:
        return 0.0
    return float(profile_g_per_km(p, length_m / time_s * 3.6) * length_m / 1000)
