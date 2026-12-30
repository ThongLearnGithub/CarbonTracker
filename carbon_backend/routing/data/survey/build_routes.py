"""Survey routes (residential/service exclude Thu Thiem, lon > 106.707: wide new-town streets, not typical alleys)

Survey routes, one road class per route (motorcycle, inside LEZ). Output: routes.json, routes.gpx"""
import csv, json, math, random, sys
from collections import defaultdict
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT.parent))
from routing.model import load_edges
from routing.algorithms import dijkstra

random.seed(11)
E = load_edges(with_geometry=True)
nodes = {}
for r in csv.DictReader(open(ROOT / "data/graph/nodes.csv", encoding="utf-8")):
    nodes[int(r["node_id"])] = (float(r["lon"]), float(r["lat"]), r["in_lez"] == "1")
inl = lambda n: nodes[n][2]
keep = [i for i in np.flatnonzero((E["motorcycle"] == 1) & (E["lcc_motorcycle"] == 1)).tolist()
        if inl(E["u"][i]) and inl(E["v"][i])]
xy = lambda n: ((nodes[n][0] - 106.69) * 108000, (nodes[n][1] - 10.77) * 110574)
CLASSES = ["primary", "secondary", "tertiary", "residential", "service"]
TARGET = (3000, 5000)
PLAN = [("primary", 1, TARGET), ("secondary", 1, TARGET), ("tertiary", 1, TARGET), ("residential", 2, (1000, 2000)), ("service", 3, (800, 1500))]

def best_for(cls, target, used, tries=400):
    adj = defaultdict(list)
    for i in keep:
        if E["highway"][i] == cls and i not in used and (cls in ("primary", "secondary", "tertiary") or nodes[int(E["u"][i])][0] < 106.707):
            adj[int(E["u"][i])].append((int(E["v"][i]), i))
    srcs = list(adj)
    w = [float(x) for x in E["length_m"]]
    best = None
    for _ in range(tries):
        s = random.choice(srcs)
        dist, prev = dijkstra(adj, s, w)
        for t, d in dist.items():
            if d < target[0] or d > target[1] * 1.5: continue
            path, x = [], t
            while x != s:
                e = prev[x]; path.append(e); x = int(E["u"][e])
            path = path[::-1]
            L = sum(w[e] for e in path)
            sig = sum(int(E["n_signals"][e]) for e in path)
            turns = len(path)
            score = (min(L, target[1]), -turns)   # long enough first, then few edges (straighter)
            if best is None or score > best[0]:
                best = (score, s, t, path, L, sig)
    return best
res = []
gpx = ['<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="survey" xmlns="http://www.topografix.com/GPX/1/1">']
used = set()
for c, n, target in PLAN:
  for k in range(1, n + 1):
    b = best_for(c, target, used)
    if b is None:
        print(c, "NONE"); continue
    _, s, t, path, L, sig = b
    used |= set(path)
    rid = c if n == 1 else f"{c}{k}"
    names, last = [], None
    for e in path:
        nm = E["name"][e] or "(không tên)"
        if nm != last: names.append(nm); last = nm
    coords = []
    for e in path:
        pts = [tuple(map(float, p.split())) for p in E["geometry_wkt"][e][len("LINESTRING ("):-1].split(", ")]
        coords += pts if not coords else pts[1:]
    res.append({"id": rid, "cap": c, "dai_m": round(L), "den": sig, "so_canh": len(path), "start": {"lon": nodes[s][0], "lat": nodes[s][1]},
                "end": {"lon": nodes[t][0], "lat": nodes[t][1]}, "duong": names, "coords": coords})
    gpx.append(f'<trk><name>{rid}</name><trkseg>' + "".join(f'<trkpt lat="{y}" lon="{x}"/>' for x, y in coords) + '</trkseg></trk>')
    print(rid, round(L), "m", sig, "den", len(path), "canh |", " > ".join(names[:8]))
gpx.append("</gpx>")
OUT = ROOT / "data/survey"
(OUT / "routes.gpx").write_text("".join(gpx), encoding="utf-8")
(OUT / "routes.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")

gm = lambda p: f"https://www.google.com/maps/search/?api=1&query={p['lat']:.6f},{p['lon']:.6f}"
NL = "\n"
md = ["# Tuyến khảo sát xe máy trong LEZ: mỗi tuyến một cấp đường" + NL,
      "Mỗi tuyến chỉ đi trên một cấp đường OSM, một chiều A→B. Điểm đầu/cuối là nút của đồ thị (thường là giao lộ hoặc đầu hẻm), nên địa chỉ Google hiện ra chỉ gần đúng." + NL,
      "| Tuyến | Cấp | Dài (m) | Số đèn | Điểm A (đầu) | Điểm B (cuối) |", "|---|---|---|---|---|---|"]
for r in res:
    s_, e_ = r["start"], r["end"]
    md.append(f"| {r['id']} | {r['cap']} | {r['dai_m']} | {r['den']} | [{s_['lat']:.5f}, {s_['lon']:.5f}]({gm(s_)}) | [{e_['lat']:.5f}, {e_['lon']:.5f}]({gm(e_)}) |")
md.append(NL + "## Thứ tự đường đi" + NL)
for r in res:
    md.append(f"**{r['id']}**: " + " → ".join(r["duong"]) + NL)
md.append("Ghi chú: residential và service chỉ lấy ở khu cũ (tây sông Sài Gòn), bỏ Thủ Thiêm. Chỉ primary, secondary, tertiary có tuyến dài 3 đến 5 km; hẻm không có đoạn đơn cấp dài hơn khoảng 1,3 km (residential) và 1 km (service)." + NL)
(OUT / "routes.md").write_text(NL.join(md), encoding="utf-8")
