import json
from pathlib import Path

import numpy as np
import pytest
from pyproj import Geod

from terral.geo.frame import LocalFrame

CASES = json.loads((Path(__file__).parents[2] / "contracts/frame-cases.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_contrato_con_el_navegador(case):
    f = LocalFrame(*case["origin"])
    np.testing.assert_allclose(f.to_scene([case["lonlat"]])[0], case["xz"], atol=1e-3)
    np.testing.assert_allclose(f.to_lonlat([case["xz"]])[0], case["lonlat"], atol=1e-8)


@pytest.mark.parametrize("lon,lat", [(-3.52, 36.75), (4.2, 40.0), (-16.5, 28.3)])
def test_las_distancias_son_las_del_terreno(lon, lat):
    """En toda España, a 1 km del centro, menos de 1 mm de error frente a la geodésica."""
    geod = Geod(ellps="GRS80")
    f = LocalFrame(lon, lat)
    for az in (0, 45, 90, 200):
        lo, la, _ = geod.fwd(lon, lat, az, 1000)
        assert np.hypot(*f.to_scene([[lo, la]])[0]) == pytest.approx(1000, abs=1e-3)


def test_ejes_de_la_escena():
    f = LocalFrame(-3.52, 36.75)
    (x_e, z_e), (x_n, z_n) = f.to_scene([[-3.51, 36.75], [-3.52, 36.76]])
    assert x_e > 0 and abs(z_e) < 0.1
    assert z_n < 0 and abs(x_n) < 1e-6
