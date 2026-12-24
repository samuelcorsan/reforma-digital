"""Escrutinio provisional del 29N según la web oficial del Ministerio del Interior.

    https://resultados.29neleccionesgenerales.es/backend-difu/scope/data/getHome/2
    https://resultados.29neleccionesgenerales.es/backend-difu/nomenclator/getPartidosColorAgrup

El recuento de la noche cambia: no se cachea. Si Interior no responde o el JSON no encaja, no se
escribe nada (la web conserva la publicación anterior, con su hora, o sigue sin resultados).
"""
from __future__ import annotations

import json
import time
from datetime import UTC, date, datetime

import requests

from .config import DATOS
from .elecciones import CARPETA, VOTACION
from .historico import ORDEN, familia

# Interior rechaza el User-Agent del recolector del Congreso; el de un navegador es el de su propia web.
_sesion = requests.Session()
_sesion.headers["User-Agent"] = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

BASE = "https://resultados.29neleccionesgenerales.es"
URL_CONGRESO = f"{BASE}/backend-difu/scope/data/getHome/2"
URL_COLORES = f"{BASE}/backend-difu/nomenclator/getPartidosColorAgrup"
FUENTE = "Ministerio del Interior"
ID = "202611"
ELECCION_CONGRESO = 2
CONVOCATORIA = "11-26"
# Interior se quedó en la noche electoral. El voto CERA cambió un escaño en el escrutinio general: el último de
# A Coruña pasó del BNG al PSdeG (https://www.rtve.es/noticias/20261205/psoe-arrebata-escano-bng-117-congreso/17345968.html).
# Provincia -> {cabecera nacional: escaños definitivos}. Los votos siguen siendo los de Interior.
ESCANOS_DEFINITIVOS = {"15": {"PSOE": 3, "BNG": 1}}


def _pro(x):
    """El dato provisional (`pro`); si Interior lo da plano, ese valor. Sin default a cero."""
    if isinstance(x, dict):
        if "pro" not in x:
            raise ValueError("falta el dato provisional de Interior")
        return x["pro"]
    return x


def _hora(raw: str) -> str:
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _partidos_nombres(colores: dict) -> dict[str, dict]:
    for e in colores["elecciones"]:
        if e.get("eleccion") != ELECCION_CONGRESO:
            continue
        partidos = e["convocatoria"][CONVOCATORIA]["partidos"]
        # La familia sale de la cabecera nacional (`agrupacion`), como en el histórico: el PSC o el PSdeG son PSOE.
        cabecera = {cod: partidos.get(str(p.get("agrupacion")), p) for cod, p in partidos.items()}
        return {cod: {"siglas": p["siglas"], "nombre": p["nombre"], "cabecera": cabecera[cod]["siglas"],
                      "familia": familia(cabecera[cod]["siglas"], cabecera[cod]["nombre"])} for cod, p in partidos.items()}
    raise ValueError("Interior no trae los partidos del Congreso del 29N")


def _lista(partidos: list, nombres: dict[str, dict]) -> list[dict]:
    out = []
    for p in partidos:
        votos, escanos = _pro(p["votos"]), _pro(p["cargos"])
        if not votos and not escanos:
            continue
        cod = str(p["codigo"])
        meta = nombres.get(cod, {"siglas": cod, "nombre": cod, "cabecera": cod, "familia": "OTROS"})
        out.append({**meta, "votos": int(votos), "escanos": int(escanos)})
    return out


def _fam(lista: list[dict]) -> dict[str, list[int]]:
    out: dict[str, list[int]] = {}
    for x in lista:
        t = out.setdefault(x["familia"], [0, 0])
        t[0] += x["votos"]
        t[1] += x["escanos"]
    return {f: out[f] for f in ORDEN if f in out}


def leer(home: dict, colores: dict) -> dict:
    """Convierte el JSON de Interior en el conjunto que publica la web. No rellena escaños."""
    esc = home["escrutinio"]
    nombres = _partidos_nombres(colores)
    nacional = _lista(esc["partidos"], nombres)
    validos, blancos, nulos = int(_pro(esc["votosValidos"])), int(_pro(esc["votosBlancos"])), int(_pro(esc["votosNulos"]))
    votantes, censo = int(_pro(esc["votosTotales"])), int(home["censoNoche"])
    escanos = sum(x["escanos"] for x in nacional)
    if int(esc["cargos"]) != escanos:
        raise ValueError("los escaños de las candidaturas no suman el total de Interior")
    prov = {}
    for p in home["mapa"]:
        if p.get("nivel") != 30:
            continue
        pe = p["escrutinio"]
        lista = _lista(pe["partidos"], nombres)
        definitivos = ESCANOS_DEFINITIVOS.get(p["codigo"], {})
        for x in lista:
            cambio = definitivos.get(x["cabecera"], x["escanos"]) - x["escanos"]
            if cambio:
                x["escanos"] += cambio
                next(n for n in nacional if n["cabecera"] == x["cabecera"])["escanos"] += cambio
        validos_p = int(_pro(pe["votosValidos"]))
        prov[p["codigo"]] = {
            "e": int(pe["cargos"]), "censo": int(p["censoNoche"]),
            "votantes": int(_pro(pe["votosTotales"])), "validos": validos_p,
            "blancos": int(_pro(pe["votosBlancos"])), "nulos": int(_pro(pe["votosNulos"])),
            "fam": _fam(lista),
            "c": [[x["siglas"], x["familia"], x["votos"], x["escanos"]] for x in lista if x["votos"] or x["escanos"]],
        }
    partidos = sorted(nacional, key=lambda x: (-x["escanos"], -x["votos"]))
    return {
        "id": ID, "fecha": VOTACION.isoformat(), "fuente": FUENTE, "url": BASE + "/",
        "provisional": True, "actualizado": _hora(_pro(esc["fecha"])),
        "escrutado": round(float(_pro(esc["porcCensoNocheEscrutado"])) / 100, 4),
        "mesas": round(float(_pro(esc["porcMesasEscrutadas"])) / 100, 4),
        "participacion": round(float(_pro(esc["participacion"])) / 100, 4),
        "censo": censo, "votantes": votantes, "validos": validos, "blancos": blancos, "nulos": nulos,
        "escanos": escanos,
        "partidos": [[x["siglas"], x["nombre"], x["familia"], x["votos"], x["escanos"]] for x in partidos
                     if x["escanos"] or x["votos"] >= 0.01 * validos],
        "fam": _fam(nacional),
        "prov": dict(sorted(prov.items())),
    }


def _get(url: str) -> dict:
    """JSON de Interior, sin caché: el escrutinio de la noche cambia."""
    for intento in range(3):
        try:
            r = _sesion.get(url, timeout=60)
            if r.status_code == 404:
                raise FileNotFoundError(url)
            r.raise_for_status()
            return r.json()
        except (requests.RequestException, json.JSONDecodeError):
            if intento == 2:
                raise
            time.sleep(2 ** intento)
    raise RuntimeError(url)


def actualizar(hoy: date | None = None) -> dict | None:
    """Descarga el escrutinio del Congreso y lo escribe en data/elecciones/resultados.json."""
    if (hoy or date.today()) < VOTACION:
        return None
    try:
        home, colores = _get(URL_CONGRESO), _get(URL_COLORES)
    except FileNotFoundError:
        print("· Resultados 29N: Interior no ha publicado el escrutinio")
        return None
    datos = leer(home, colores)
    CARPETA.mkdir(parents=True, exist_ok=True)
    ruta = CARPETA / "resultados.json"
    ruta.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")))
    print(f"· Resultados 29N: {datos['escanos']} escaños, escrutado {datos['escrutado']:.2%}, {ruta}")
    return datos


if __name__ == "__main__":
    actualizar()
    print((DATOS / "elecciones" / "resultados.json").read_text()[:200] if (DATOS / "elecciones" / "resultados.json").exists() else "sin fichero")
