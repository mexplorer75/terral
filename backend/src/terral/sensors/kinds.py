"""Qué se puede medir, en qué unidad y entre qué límites.

Los límites son físicos, con margen: fuera de ellos no hay una medida rara, hay un cable suelto o un aparato mal
configurado. Tipos, unidades y límites vienen de Demeter (ver ``CREDITOS.md``).
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Kind:
    label: str
    unit: str
    low: float
    high: float


KINDS: dict[str, Kind] = {
    "temperatura": Kind("Temperatura del aire", "°C", -50, 100),
    "humedad_ambiente": Kind("Humedad del aire", "%", 0, 100),
    "humedad_suelo": Kind("Humedad del suelo", "%", 0, 100),
    "luminosidad": Kind("Luz", "klx", 0, 200),
    "ph": Kind("Acidez del suelo", "pH", 0, 14),
    "nivel_deposito": Kind("Nivel del depósito", "%", 0, 100),
}


def problem(kind: str, value: float) -> str | None:
    k = KINDS[kind]
    if k.low <= value <= k.high:
        return None
    return f"{value:g} no es posible en «{k.label}»: va de {k.low:g} a {k.high:g} {k.unit}"
