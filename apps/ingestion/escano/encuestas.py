"""Encuestas y proyección de las generales del 29N, cerradas en la víspera de la votación.

- `encuestas.json`: las encuestas publicadas desde las generales de 2023 (la tabla «Voting intention estimates» de
  Wikipedia, que recoge la estimación de voto y de escaños de cada encuestadora) y la media de todas ellas día a día.
- `proyeccion.json`: los escaños que salían de esa media (proyeccion.py): la proyección central, las simulaciones y
  la central semana a semana.
- `aciertos.json`: cuánto acertaron las encuestas en las generales de 2015 a 2026 (aciertos.py).
- `mercados.json`: lo que se apostaba en Polymarket. Se quedó en su última descarga antes de votar; ya no se actualiza.

    python -m escano.encuestas        # vuelve a leer Wikipedia y escribe data/encuestas/*.json
"""
from __future__ import annotations

import json
import math
import re
import shutil
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

import requests

from .config import DATOS, USER_AGENT

CARPETA = DATOS / "encuestas"
WIKIPEDIA = ("https://en.wikipedia.org/w/api.php?action=parse&page=Opinion_polling_for_the_2026_Spanish_general_election"
             "&prop=text&format=json&formatversion=2&redirects=1")
# Desde el 16-N, las encuestas de 2023 y 2024 (con el resultado de 2023) están en esta otra página.
WIKIPEDIA_2023_2024 = ("https://en.wikipedia.org/w/api.php?action=parse"
                       "&page=Nationwide_opinion_polling_for_the_2026_Spanish_general_election_(2023%E2%80%932024)"
                       "&prop=text&format=json&formatversion=2&redirects=1")
ELECCION = date(2026, 11, 29)
VISPERA = ELECCION - timedelta(days=1)   # la media y la proyección se quedan en el día antes de votar
VEDA = (date(2026, 11, 24), datetime(2026, 11, 29, 20, 0))   # del 24-N a las 20.00 del 29-N, hora peninsular

# Partidos de la tabla: el rótulo de su columna en Wikipedia → id, nombre y color (los de la web). Frente Amplio (FA)
# sucede a Sumar desde octubre de 2026: las dos columnas son la misma serie.
PARTIDOS = {
    "PP": ("PP", "PP", "#2C7BC4"),
    "PSOE": ("PSOE", "PSOE", "#D8342B"),
    "Vox": ("VOX", "Vox", "#5BA83A"),
    "FA": ("SUMAR", "Frente Amplio", "#F0522D"),
    "Sumar": ("SUMAR", "Frente Amplio", "#F0522D"),
    "Podemos": ("PODEMOS", "Podemos", "#7B4BA8"),
    "Se Acabó La Fiesta": ("SALF", "SALF", "#8A6D4E"),
    "ERC": ("ERC", "ERC", "#E0A410"),
    "Junts": ("JUNTS", "Junts", "#1FA8A0"),
    "EH Bildu": ("BILDU", "Bildu", "#86A832"),
    "PNV": ("PNV", "PNV", "#2F7A4A"),
    "BNG": ("BNG", "BNG", "#6FB2DE"),
    "CCa": ("CC", "CC", "#E8C21B"),
    "UPN": ("UPN", "UPN", "#1D4F91"),
    "Aliança.cat": ("ALIANCA", "Aliança", "#3E4C7A"),
    "Adelante Andalucía (2021)": ("AA", "Adelante Andalucía", "#3C9A5A"),
}
AGREGADORES = {"KeyData"}   # medias de encuestas que la tabla recoge como si fueran una más
MESES = {m: i for i, m in enumerate(("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"), 1)}


# ---------- la tabla de Wikipedia ----------

def _rejilla(tabla) -> list[list]:
    """Las filas de una tabla HTML como rejilla, repitiendo las celdas con rowspan/colspan donde caen."""
    filas, pendientes = [], {}   # pendientes: columna → (celda, filas que le quedan)
    for tr in tabla.find_all("tr"):
        fila, col = [], 0
        celdas = tr.find_all(["td", "th"], recursive=False)
        i = 0
        while i < len(celdas) or col in pendientes:
            if col in pendientes:
                celda, quedan = pendientes[col]
                fila.append(celda)
                if quedan > 1:
                    pendientes[col] = (celda, quedan - 1)
                else:
                    del pendientes[col]
                col += 1
                continue
            celda = celdas[i]; i += 1
            for _ in range(int(celda.get("colspan", 1) or 1)):
                fila.append(celda)
                if int(celda.get("rowspan", 1) or 1) > 1:
                    pendientes[col] = (celda, int(celda["rowspan"]) - 1)
                col += 1
        filas.append(fila)
    return filas


def _texto(celda) -> str:
    for sup in celda.find_all("sup"):
        sup.decompose()
    return celda.get_text(" ", strip=True)


def _fechas(txt: str, anio: int) -> tuple[str | None, str | None]:
    """«7–8 Oct», «29 Dec–5 Jan», «31 Dec»: inicio y fin del trabajo de campo (el año es el de la tabla, el del fin)."""
    partes = [p.strip() for p in re.split(r"[–-]", txt) if p.strip()]
    if not partes:
        return None, None
    def leer(p, mes_def=None):
        m = re.match(r"(\d{1,2})\s*([A-Z][a-z]{2})?", p)
        if not m:
            return None, None
        return int(m.group(1)), (MESES.get(m.group(2)) if m.group(2) else mes_def)
    d2, m2 = leer(partes[-1])
    if not m2:
        return None, None
    fin = date(anio, m2, d2)
    if len(partes) > 1 and partes[0] == "?":  # «?–17 Nov»: la empresa no publica el inicio del trabajo de campo
        return None, fin.isoformat()
    d1, m1 = leer(partes[0], m2) if len(partes) > 1 else (d2, m2)
    ini = date(anio - (1 if m1 > m2 else 0), m1, d1)
    return ini.isoformat(), fin.isoformat()


def _numero(txt: str) -> float | None:
    txt = txt.replace(",", "")
    return float(txt) if re.fullmatch(r"\d+(\.\d+)?", txt) else None


def _celda_partido(txt: str) -> tuple[float | None, list[int] | None]:
    """«31.9 123/140» → (31.9, [123, 140]); «? 8» → (None, [8, 8]); «–» → (None, None)."""
    trozos = txt.split()
    pct = _numero(trozos[0]) if trozos else None
    esc = None
    if len(trozos) > 1 and re.fullmatch(r"\d+(/\d+)?", trozos[1]):
        a, _, b = trozos[1].partition("/")
        esc = [int(a), int(b or a)]
    return pct, esc


def leer_wikipedia(html: str) -> tuple[list[dict], dict | None]:
    """Las encuestas de las tablas «Voting intention estimates» (una por año, de la más reciente a 2023)."""
    from bs4 import BeautifulSoup   # aquí y no arriba: el build de Vercel solo copia los JSON y no instala bs4
    soup = BeautifulSoup(html, "html.parser")
    tablas = [t for t in soup.select("table.wikitable")
              if (h := t.find_previous(["h2", "h3", "h4"])) and "Voting intention" in h.get_text()
              or (h := t.find_previous("h2")) and h.get_text(strip=True) == "Polling"]  # la página de 2023–2024
    encuestas, resultado = [], None
    for k, tabla in enumerate(tablas):
        rej = _rejilla(tabla)
        if len(rej) < 3:
            continue
        cab = []
        for celda in rej[0]:
            a, img = celda.find("a"), celda.find("img")
            cab.append((a.get("title") if a else None) or (img.get("alt") if img else None) or celda.get_text(strip=True))
        # Las fechas de cada fila no llevan año: es el del título de su tabla («2025», «2026 (with Broad Front)»; un año
        # puede tener más de una). Sin él, las tablas van de la más nueva hacia atrás, una por año.
        titulo = tabla.find_previous(["h3", "h5"])
        anio = int(m.group(1)) if titulo and (m := re.search(r"\b(20\d\d)\b", titulo.get_text())) else ELECCION.year - k
        for fila in rej[2:]:
            if len(fila) < 6 or any(c.get("colspan") and int(c.get("colspan")) > 3 for c in fila[:2]):
                continue
            textos = [_texto(c) for c in fila]
            firma = textos[0]
            if not firma or not cab:
                continue
            ini, fin = _fechas(textos[1], anio)
            if "general election" in firma.lower():
                resultado = {"fecha": fin, "v": {}, "e": {}}
            reg = {"empresa": firma, "ini": ini, "fin": fin, "n": _numero(textos[2]) if len(textos) > 2 else None,
                   "part": _numero(textos[3]) if len(textos) > 3 else None, "v": {}, "e": {}}
            for col, nombre in enumerate(cab):
                if nombre not in PARTIDOS or col >= len(textos):
                    continue
                pid = PARTIDOS[nombre][0]
                pct, esc = _celda_partido(textos[col])
                if pct is not None:
                    reg["v"][pid] = pct
                if esc:
                    reg["e"][pid] = esc
            if "general election" in firma.lower():
                resultado.update(v=reg["v"], e=reg["e"], part=reg["part"])
                continue
            if not fin or not reg["v"]:
                continue
            empresa, _, medio = firma.partition("/")
            reg["empresa"], reg["medio"] = empresa.strip(), medio.strip()
            reg["cis"] = empresa.strip().upper().startswith("CIS")
            if empresa.strip() in AGREGADORES:
                reg["agregador"] = True   # una media de encuestas, no una encuesta: fuera de la media para no contar dos veces
            encuestas.append(reg)
    encuestas.sort(key=lambda e: (e["fin"], e["empresa"]), reverse=True)
    return encuestas, resultado


# ---------- la media ----------

def media(encuestas: list[dict], hasta: date, desde: date = date(2023, 8, 1), tau: float = 21, ventana: int = 45) -> dict:
    """La media de las encuestas cada día: de cada empresa, solo su última encuesta en los `ventana` días anteriores,
    con un peso que se apaga con la antigüedad (exponencial, `tau` días) y crece (poco) con la muestra. Sin el CIS,
    cuya estimación se aparta sistemáticamente del resto, ni las medias de otros (KeyData). Devuelve, por partido, la media y la dispersión (desviación
    típica ponderada de las encuestas), un punto por día."""
    validas = [e for e in encuestas if not e.get("cis") and not e.get("agregador") and e.get("fin")]
    partidos = sorted({p for e in validas for p in e["v"]})
    dias, series = [], {p: {"m": [], "s": []} for p in partidos}
    d = desde
    while d <= hasta:
        tope = d - timedelta(days=ventana)
        ultimas = {}
        for e in validas:
            f = date.fromisoformat(e["fin"])
            if tope < f <= d and (e["empresa"] not in ultimas or e["fin"] > ultimas[e["empresa"]]["fin"]):
                ultimas[e["empresa"]] = e
        dias.append(d.isoformat())
        for p in partidos:
            pares = [(e["v"][p], math.exp(-(d - date.fromisoformat(e["fin"])).days / tau) * math.sqrt(min(e.get("n") or 1000, 3000) / 1000))
                     for e in ultimas.values() if p in e["v"]]
            w = sum(x for _, x in pares)
            if w <= 0 or len(pares) < 2:
                series[p]["m"].append(None); series[p]["s"].append(None)
                continue
            m = sum(v * x for v, x in pares) / w
            s = math.sqrt(sum(x * (v - m) ** 2 for v, x in pares) / w)
            series[p]["m"].append(round(m, 2)); series[p]["s"].append(round(s, 2))
        d += timedelta(days=1)
    return {"dias": dias, "partidos": series}


# ---------- escribir ----------

def _bajar(url: str) -> str:
    r = requests.get(url, headers={"User-Agent": f"{USER_AGENT} (https://github.com/jorgegarcelan/escano-abierto)"}, timeout=60)
    r.raise_for_status()
    return r.text


def construir_datos() -> dict:
    html = "".join(json.loads(_bajar(url))["parse"]["text"] for url in (WIKIPEDIA, WIKIPEDIA_2023_2024))
    encuestas, resultado = leer_wikipedia(html)
    return {
        "actualizado": VISPERA.isoformat(), "eleccion": ELECCION.isoformat(), "veda": [VEDA[0].isoformat(), VEDA[1].isoformat(timespec="minutes")],
        "fuente": "https://en.wikipedia.org/wiki/Opinion_polling_for_the_2026_Spanish_general_election",
        "partidos": [{"id": pid, "nombre": nom, "color": col} for pid, nom, col in dict.fromkeys(PARTIDOS.values())],
        "resultado2023": resultado, "encuestas": encuestas,
        "media": media(encuestas, VISPERA),
    }


def escribir_datos() -> dict:
    datos = construir_datos()
    CARPETA.mkdir(parents=True, exist_ok=True)
    (CARPETA / "encuestas.json").write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")))
    from . import aciertos, proyeccion
    (CARPETA / "aciertos.json").write_text(json.dumps(aciertos.analizar(), ensure_ascii=False, separators=(",", ":")))
    proy = proyeccion.construir(datos["media"], [p["id"] for p in datos["partidos"]], datos["actualizado"])
    (CARPETA / "proyeccion.json").write_text(json.dumps(proy, ensure_ascii=False, separators=(",", ":")))
    return datos


def escribir(carpeta: Path) -> None:
    """Copia a la web lo que haya en data/encuestas (lo descarga `python -m escano.encuestas`)."""
    if not CARPETA.exists():
        return
    carpeta.mkdir(parents=True, exist_ok=True)
    for f in sorted(CARPETA.glob("*.json")):
        shutil.copyfile(f, carpeta / f.name)


if __name__ == "__main__":
    from .config import SITIO
    d = escribir_datos()
    escribir(SITIO / "datos" / "encuestas")   # y a la web, sin esperar a reconstruir todo
    print(f"{len(d['encuestas'])} encuestas, de {d['encuestas'][-1]['fin']} a {d['encuestas'][0]['fin']}")
    ult = {p: s["m"][-1] for p, s in d["media"]["partidos"].items() if s["m"] and s["m"][-1] is not None}
    print("media de hoy:", ", ".join(f"{p} {v:.1f}" for p, v in sorted(ult.items(), key=lambda t: -t[1])))
    sys.exit(0)
