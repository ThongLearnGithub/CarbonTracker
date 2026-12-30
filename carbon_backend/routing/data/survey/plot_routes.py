import json, sys
from pathlib import Path
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from shapely.geometry import shape
D = Path(__file__).resolve().parent
routes = json.loads((D / "routes.json").read_text(encoding="utf-8"))
lez = shape(json.loads((D.parent / "lez/lez_union.geojson").read_text(encoding="utf-8"))["features"][0]["geometry"])
fig, ax = plt.subplots(figsize=(10, 10), facecolor="#F6F4EE")
polys = [lez] if lez.geom_type == "Polygon" else list(lez.geoms)
for p in polys:
    x, y = p.exterior.xy; ax.fill(x, y, color="#E8EAE2", zorder=0); ax.plot(x, y, color="#8a9a93", lw=1)
col = {"primary": "#c0392b", "secondary": "#e67e22", "tertiary": "#e6b800", "residential": "#1E7B5A", "service": "#2a6fdb"}
for r in routes:
    xs, ys = zip(*r["coords"]); c = col[r["cap"]]
    ax.plot(xs, ys, color=c, lw=2.6, zorder=2)
    ax.scatter(*r["coords"][0], color=c, s=60, zorder=3); ax.annotate(r["id"], r["coords"][0], fontsize=11, fontweight="bold", color="#10241E", xytext=(5, 5), textcoords="offset points")
    ax.scatter(*r["coords"][-1], color="#10241E", s=40, marker="s", zorder=3)
ax.set_aspect(1 / 0.983); ax.axis("off")
ax.set_title("Tám tuyến khảo sát, mỗi tuyến một cấp đường trong LEZ (chấm = điểm đầu, ô vuông = điểm cuối)", loc="left", fontsize=13, fontweight="bold", color="#10241E")
fig.savefig(D / "routes_map.png", dpi=130, bbox_inches="tight")
