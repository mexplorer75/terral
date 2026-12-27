"""Guarda parcelas de un servidor de Terral en marcha como ejemplos de la demo.

    python3 scripts/exportar_demo.py http://127.0.0.1:8100 1:1:"Finca de ejemplo"

Cada argumento es ``número en el servidor:número en la demo:nombre``. Los sensores no se copian: la demo empieza sin ellos.
Lo exportado se publica: no uses parcelas de nadie sin su permiso.
"""

import json
import sys
from pathlib import Path
from urllib.request import urlopen

OUT = Path(__file__).resolve().parent.parent / "web/src/demo/data"


def main(api: str, *wanted: str) -> None:
    def get(path: str) -> bytes:
        with urlopen(f"{api}/api/{path}") as r:
            return r.read()

    def write(name: str, value: object) -> None:
        text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        (OUT / name).write_text(text + "\n", encoding="utf-8")

    OUT.mkdir(parents=True, exist_ok=True)
    write("sensor-kinds.json", json.loads(get("sensor-kinds")))
    for item in wanted:
        source, new, name = item.split(":", 2)
        base = f"parcels/{source}"
        terrain = json.loads(get(f"{base}/terrain"))
        heights = get(f"{base}/terrain/{terrain['key']}")
        assert len(heights) == terrain["cols"] * terrain["rows"] * 4
        write(f"{new}-parcel.json", json.loads(get(base)) | {"id": int(new), "name": name})
        write(f"{new}-terrain.json", terrain)
        (OUT / f"{new}-heights.bin").write_bytes(heights)
        (OUT / f"{new}-ortho.jpg").write_bytes(get(f"{base}/ortho/{terrain['ortho']['key']}"))
        write(f"{new}-trees.json", json.loads(get(f"{base}/trees")) | {"edits": []})
        write(f"{new}-farm.json", json.loads(get(f"{base}/farm")))


if __name__ == "__main__":
    main(*sys.argv[1:])
