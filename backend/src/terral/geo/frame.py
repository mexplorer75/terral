"""Marco local de una parcela: de grados a metros de escena, y vuelta.

La posición que se guarda es siempre ``[lon, lat]`` (GeoJSON). La escena trabaja en metros alrededor
de un origen, con una Transversa de Mercator propia de cada parcela (escala 1 en su centro):

    este = +x        norte = -z        altura = +y      (convenio de three.js)

No se usa UTM para la escena: lejos del meridiano central deforma y gira (en Menorca, con el huso 30,
0,42 % y 4,6 grados). UTM queda solo para hablar con el IGN (``terral.ign``).

El navegador usa la misma definición (``web/src/geo/frame.ts``); ``contracts/frame-cases.json`` obliga a
que los dos den lo mismo.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import cached_property

import numpy as np
from numpy.typing import ArrayLike, NDArray
from pyproj import Transformer


@dataclass(frozen=True)
class LocalFrame:
    """Origen de la escena en grados."""

    lon0: float
    lat0: float

    @property
    def proj(self) -> str:
        return (
            f"+proj=tmerc +lat_0={self.lat0!r} +lon_0={self.lon0!r} +k=1 +x_0=0 +y_0=0 "
            "+ellps=GRS80 +units=m +no_defs"
        )

    @cached_property
    def _to_local(self) -> Transformer:
        return Transformer.from_crs("+proj=longlat +ellps=GRS80 +no_defs", self.proj, always_xy=True)

    def to_scene(self, lonlat: ArrayLike) -> NDArray[np.float64]:
        """``[[lon, lat], ...]`` a ``[[x, z], ...]`` en metros."""
        p = np.asarray(lonlat, np.float64).reshape(-1, 2)
        east, north = self._to_local.transform(p[:, 0], p[:, 1])
        return np.column_stack([east, -np.asarray(north)])

    def to_lonlat(self, xz: ArrayLike) -> NDArray[np.float64]:
        """``[[x, z], ...]`` de la escena a ``[[lon, lat], ...]``."""
        p = np.asarray(xz, np.float64).reshape(-1, 2)
        lon, lat = self._to_local.transform(p[:, 0], -p[:, 1], direction="INVERSE")
        return np.column_stack([lon, lat])
