"""Resultados del 29N, según la web oficial del Ministerio del Interior y el escrutinio general.

    https://resultados.29neleccionesgenerales.es/backend-difu/scope/data/getHome/2
    https://resultados.29neleccionesgenerales.es/backend-difu/nomenclator/getPartidosColorAgrup

Ya no cambian y esa web rechaza a los servidores de GitHub (403), así que van guardados en `resultados-29n.json`:

    python -m escano resultados     # los vuelve a bajar y rehace el fichero; desde un ordenador, no desde Actions
    pnpm exec prettier --write apps/ingestion/escano/resultados-29n.json
"""
from __future__ import annotations

import json
import shutil
import time
from datetime import UTC, date, datetime
from pathlib import Path

import requests

from .elecciones import CARPETA, VOTACION, dhondt, votos_sin_escano
from .historico import ORDEN, dump, familia, metricas

# Interior rechaza el User-Agent del recolector del Congreso; el de un navegador es el de su propia web.
_sesion = requests.Session()
_sesion.headers["User-Agent"] = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

BASE = "https://resultados.29neleccionesgenerales.es"
URL_CONGRESO = f"{BASE}/backend-difu/scope/data/getHome/2"
URL_COLORES = f"{BASE}/backend-difu/nomenclator/getPartidosColorAgrup"
FICHERO = Path(__file__).with_name("resultados-29n.json")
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
    [anterior] = home["escrutinioAnt"]
    return {
        "id": ID, "fecha": VOTACION.isoformat(), "fuente": FUENTE, "url": BASE + "/",
        "provisional": True, "actualizado": _hora(_pro(esc["fecha"])),
        "escrutado": round(float(_pro(esc["porcCensoNocheEscrutado"])) / 100, 4),
        "mesas": round(float(_pro(esc["porcMesasEscrutadas"])) / 100, 4),
        "participacion": round(float(_pro(esc["participacion"])) / 100, 4),
        # La de 2023 en la noche electoral: la definitiva cuenta también a los residentes en el extranjero.
        "participacion_anterior": round(float(_pro(anterior["participacion"])) / 100, 4),
        "censo": censo, "votantes": votantes, "validos": validos, "blancos": blancos, "nulos": nulos,
        "escanos": escanos,
        # Desde el 0,25 % para que entre NC-BC: las encuestas la suman a Frente Amplio.
        "partidos": [[x["siglas"], x["nombre"], x["familia"], x["votos"], x["escanos"]] for x in partidos
                     if x["escanos"] or x["votos"] >= 0.0025 * validos],
        "fam": _fam(nacional),
        # Todas las candidaturas, también las que no llegan al 1 %: para los índices del histórico.
        "candidaturas": [[x["cabecera"], x["familia"], x["votos"], x["escanos"]] for x in partidos],
        "prov": dict(sorted(prov.items())),
    }


def _detalle(p: dict) -> dict:
    """Una provincia como en historico-AAAAMM.json. El último escaño, solo si los votos dan el reparto definitivo."""
    votos = {s: v for s, _, v, _ in p["c"]}
    escanos = {s: e for s, _, _, e in p["c"] if e}
    r = dhondt(votos, p["e"], p["validos"])
    u = r["ultimo"] if r["escanos"] == escanos else None
    return {"e": p["e"], "validos": p["validos"], "blancos": p["blancos"], "sin_escano": votos_sin_escano(votos, escanos),
            "c": sorted(p["c"], key=lambda x: -x[2]),
            **({"ultimo": {k: u[k] for k in ("gana", "segundo", "faltan")}} if u and u.get("segundo") else {})}


def al_historico(datos: dict, hoy: date | None = None) -> None:
    """Añade el 29N al histórico como una elección más: el resumen, el detalle y la ficha de cada provincia.

    Sirve hasta que Interior publique los ficheros definitivos (02202611_TOTA.zip), que son los que lee `historico`.
    """
    ruta = CARPETA / "historico.json"
    historico = json.loads(ruta.read_text())
    previas = [e for e in historico["elecciones"] if e["id"] != ID]
    previas[-1]["hasta"] = datos["fecha"]
    prov = {c: _detalle(p) for c, p in datos["prov"].items()}
    m, _ = metricas({f"{s}-{i}": {"familia": f, "votos": v, "escanos": e} for i, (s, f, v, e) in enumerate(datos["candidaturas"])},
                    datos["validos"], {f: v for f, (v, _) in previas[-1]["fam"].items()})
    m["sin_escano"] = sum(p["sin_escano"] for p in prov.values())
    previas.append({
        **{k: datos[k] for k in ("id", "fecha", "censo", "votantes", "validos", "blancos", "nulos", "fam", "partidos")},
        "prov": {c: {k: p[k] for k in ("e", "censo", "votantes", "validos", "fam")} for c, p in datos["prov"].items()},
        "metricas": m, "legislatura": "XVI", "presidentes": [], "hasta": (hoy or date.today()).isoformat(),
        "sin_cera": {"participacion_anterior": datos["participacion_anterior"]},
    })
    dump(ruta, {**historico, "elecciones": previas})
    dump(CARPETA / f"historico-{ID}.json", {"id": ID, "fecha": datos["fecha"], "prov": prov})
    for c, p in prov.items():
        ficha = CARPETA / "provincias" / f"{c}.json"
        dump(ficha, {**json.loads(ficha.read_text()), ID: {**p, "censo": datos["prov"][c]["censo"], "nulos": datos["prov"][c]["nulos"]}})


def _get(url: str) -> dict:
    for intento in range(3):
        try:
            r = _sesion.get(url, timeout=60)
            r.raise_for_status()
            return r.json()
        except (requests.RequestException, json.JSONDecodeError):
            if intento == 2:
                raise
            time.sleep(2 ** intento)
    raise RuntimeError(url)


def descargar() -> None:
    """Baja el escrutinio del Congreso y lo guarda en el repositorio. Se ejecuta a mano: el resultado ya no cambia."""
    datos = leer(_get(URL_CONGRESO), _get(URL_COLORES))
    FICHERO.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"· Resultados 29N: {datos['escanos']} escaños, escrutado {datos['escrutado']:.2%}, {FICHERO}")


def publicar() -> None:
    """Pone los resultados guardados y el 29N del histórico entre los datos de la web."""
    CARPETA.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(FICHERO, CARPETA / "resultados.json")
    if (CARPETA / "historico.json").exists():
        al_historico(json.loads(FICHERO.read_text()))
