"""Regenera contracts/frame-cases.json con pyproj: uv run --directory backend python ../scripts/generar_contrato.py"""

import json
from pathlib import Path

from terral.geo.frame import LocalFrame

SITES = {"motril": (-3.52, 36.75), "menorca": (4.2, 40.0), "tenerife": (-16.5, 28.3), "galicia": (-8.6, 42.9)}
cases = []
for name, (lon, lat) in SITES.items():
    f = LocalFrame(lon, lat)
    for i, (a, b) in enumerate([(0, 0), (0.0021, 0.0013), (-0.011, 0.009)]):
        p = [round(lon + a, 6), round(lat + b, 6)]
        cases.append({"name": f"{name}-{i}", "origin": [lon, lat], "lonlat": p,
                      "xz": [round(float(v), 6) + 0.0 for v in f.to_scene([p])[0]]})
out = Path(__file__).parents[1] / "contracts/frame-cases.json"
out.write_text(json.dumps(cases, indent=2) + "\n")
