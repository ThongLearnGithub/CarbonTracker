def test_meta_lists_vehicles_and_algorithms(client):
    response = client.get("/routing/meta")

    assert response.status_code == 200
    assert "motorcycle_petrol" in response.json()["vehicles"]
    assert "pareto" in response.json()["algorithms"]


def test_route_between_two_points_in_the_lez(client):
    body = {"origin": {"lat": 10.772, "lon": 106.698}, "destination": {"lat": 10.7797, "lon": 106.6990}, "algorithm": "fastest"}
    response = client.post("/routing/routes", json=body)

    assert response.status_code == 200
    assert response.json()["routes"][0]["distance_km"] > 0


def test_point_outside_the_graph_is_a_400(client):
    body = {"origin": {"lat": 21.03, "lon": 105.85}, "destination": {"lat": 10.7797, "lon": 106.6990}}
    response = client.post("/routing/routes", json=body)

    assert response.status_code == 400
    assert "nearest road" in response.json()["detail"]


def test_health_endpoints(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/routing/health").json()["status"] == "ok"


def test_survey_routes_geojson(client):
    response = client.get("/routing/survey/routes")
    if response.status_code == 404:  # survey routes are an optional, locally built artefact
        return
    body = response.json()
    assert body["type"] == "FeatureCollection"
    assert any(f["geometry"]["type"] == "LineString" for f in body["features"])
    assert client.get("/routing/survey/map").status_code == 200


# ---- CO2 correction terms (routing/model.py): neutral by default, effective when parameters are set ----
def _weights(cfg, profile="motorcycle_petrol", slot="peak"):
    import numpy as np
    from routing.model import edge_weights
    edges = {"highway": ["primary", "service"], "length_m": np.array([500.0, 300.0]),
             "maxspeed": np.array([np.nan, np.nan]), "n_signals": np.array([2, 0]),
             "slope_pct": np.array([2.0, -1.0])}
    return edge_weights(edges, cfg, profile, slot)


def test_corrections_are_neutral_by_default():
    import numpy as np
    from routing.model import co2_g_per_km, load_config
    cfg = load_config()
    t, c = _weights(cfg)
    v = np.array([500.0, 300.0]) / t * 3.6
    expected = co2_g_per_km(cfg["profiles"]["motorcycle_petrol"]["energy"], v) * np.array([0.5, 0.3])
    assert np.allclose(c, expected)


def test_corrections_change_co2_not_time():
    import copy
    import numpy as np
    from routing.model import cold_start_g, load_config
    base = load_config()
    t0, c0 = _weights(base)
    cfg = copy.deepcopy(base)
    cfg["corrections"]["default"].update(gradient_k_up_per_pct=0.1, load_k=0.4, load_payload_ratio=0.5, ac_power_kw=1.0,
                                         cold_start_beta=0.5, cold_start_ratio=1.5)
    t1, c1 = _weights(cfg)
    assert np.allclose(t0, t1) and (c1 > c0).all()
    assert cold_start_g(base, "motorcycle_petrol", 5000, 600) == 0
    assert cold_start_g(cfg, "motorcycle_petrol", 5000, 600) > 0
    assert cold_start_g(cfg, "bicycle", 5000, 600) == 0


def test_fleet_mix_is_the_weighted_mean():
    import copy
    from routing.model import load_config, profile_g_per_km
    cfg = load_config()
    p = copy.deepcopy(cfg["profiles"]["motorcycle_petrol"])
    clean = copy.deepcopy(p["energy"]); clean["reduction_factor"] = 0.5
    p["fleet"] = [{"weight": 1, "energy": p["energy"]}, {"weight": 1, "energy": clean}]
    base = profile_g_per_km({"energy": cfg["profiles"]["motorcycle_petrol"]["energy"]}, 30.0)
    assert abs(profile_g_per_km(p, 30.0) - 0.75 * base) < 1e-9
