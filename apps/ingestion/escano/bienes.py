"""Declaraciones de bienes y rentas de los diputados: solo el índice del BOCG, Serie D.

Cada número del Boletín Oficial de las Cortes Generales (Serie D) que publica declaraciones trae
en sus primeras páginas un índice de texto: nombre, grupo, expediente `005/…`, tipo y página de
cada declaración. Las declaraciones en sí son escaneos: aquí no se leen ni se transcriben cifras,
solo se enlaza al PDF oficial en la página de cada una.
"""
from __future__ import annotations

import json
import re
import subprocess
import tempfile
import unicodedata
from pathlib import Path

from .config import BASE, DATOS, LEGISLATURA
from .red import descargar

FICHERO = DATOS / "bienes.json"
ESTADO = DATOS / "bienes-estado.json"
MESES = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
    "julio": 7, "agosto": 8, "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}
TIPOS = {0: "Declaración inicial", 1: "Modificación de la declaración", 2: "Declaración final"}
MAYUS = "A-ZÁÉÍÓÚÜÑÀÈÌÒÙÏÇ"
MINUS = "a-záéíóúüñàèìòùïç"
# «SERRANO MARTÍNEZ, Juan Francisco (GS) (núm. expte. 005/000237/0001)¹........... 4»
# Sin anclas de línea: una fila puede partirse entre líneas. El grupo no se captura (los códigos
# reales —GSUMAR, GJxCAT, GMx, GEH Bildu, GV (EAJ-PNV)— no caben en una clase acotada y no se usa),
# el tipo puede venir como superíndice pegado a «)» y los puntos guía tienen longitud variable.
# Entre palabras de un nombre partido se admite un solo salto de línea (sin línea en blanco de por
# medio: eso separaría un título como «ÍNDICE» de la primera fila). Un carácter por vuelta: con
# `[ \t]+` dentro del grupo repetido, una racha larga de espacios cuesta tiempo exponencial.
SEP = r"(?:[ \t]|\n(?![ \t]*\n))"
RE_FILA = re.compile(
    rf"(?P<apellidos>[{MAYUS}](?:[{MAYUS}'’\-\u2010\u2011]|{SEP})+?),\s*(?P<nombre>[{MAYUS}{MINUS}](?:[{MAYUS}{MINUS}'’\-\u2010\u2011]|{SEP})+?)"
    rf"\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*\(núm\.\s*expte\.\s*(?P<exp>005/[\d/]+)\)\s*(?P<tipo>[012⁰¹²])\s*(?:\.[ \t.]*)?\s*(?P<pagina>\d+)(?=[ \t]*(?:\n|\Z))"
)
RE_TITULO_INDICE = re.compile(r"(?m)^[ \t]*ÍNDICE[ \t]*$")
# En la portada «Serie D:» y «GENERAL» pueden ir en líneas (o columnas) distintas, y en las páginas
# siguientes el orden es «Núm. … fecha»: se aceptan los tres órdenes, con `\s` saltando de línea.
RE_CABECERA = (
    re.compile(r"Serie\s+D:\s*GENERAL\s+(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})", re.I),
    re.compile(r"(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})\s+Núm\.\s*\d+", re.I),
    re.compile(r"Núm\.\s*\d+\s+(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})", re.I),
)
RE_FECHA = re.compile(r"(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})", re.I)


def clave(nombre: str) -> str:
    """Clave de cruce con los nombres de la ficha: sin tildes, en minúsculas y con la coma limpia."""
    plano = "".join(c for c in unicodedata.normalize("NFD", nombre.lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"\s*,\s*", ", ", plano)).strip()


def _nombre(apellidos: str, nombre: str) -> str:
    return f"{' '.join(apellidos.title().split())}, {' '.join(nombre.split())}"


def fecha_de(texto: str) -> str:
    m = None
    for patron in RE_CABECERA:
        if m := patron.search(texto):
            break
    m = m or RE_FECHA.search(texto[:2000])  # cabecera en columnas: la fecha no queda junto al rótulo
    if not m:
        return ""
    mes = MESES.get(m.group(2).lower())
    return f"{m.group(3)}-{mes:02d}-{int(m.group(1)):02d}" if mes else ""


def leer_indice(texto: str, url_pdf: str) -> list[dict]:
    """Las filas del índice de un número: una por declaración, con su enlace a la página del PDF."""
    fecha = fecha_de(texto)
    filas = []
    for m in RE_FILA.finditer(RE_TITULO_INDICE.sub("", texto)):
        pagina = int(m.group("pagina"))
        filas.append(
            {
                "nombre": _nombre(m.group("apellidos"), m.group("nombre")),
                "expediente": m.group("exp"),
                "tipo": TIPOS[int(m.group("tipo").translate(str.maketrans("⁰¹²", "012")))],
                "pagina": pagina,
                "fecha": fecha,
                "url": f"{url_pdf}#page={pagina}",
            }
        )
    return filas


def agrupar(filas: list[dict]) -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for fila in filas:
        out.setdefault(fila["nombre"], []).append(
            {k: fila[k] for k in ("tipo", "expediente", "pagina", "fecha", "url")}
        )
    return out


def _pdf_a_texto(datos: bytes, paginas: int = 4) -> str:
    """Solo las primeras páginas: el índice va al principio y las declaraciones son escaneos."""
    with tempfile.TemporaryDirectory() as d:
        ruta = Path(d) / "bocg.pdf"
        ruta.write_bytes(datos)
        return subprocess.run(
            ["pdftotext", "-layout", "-f", "1", "-l", str(paginas), str(ruta), "-"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=True,
        ).stdout


def actualizar(legislatura: int = LEGISLATURA) -> dict[str, list[dict]]:
    """Descarga los números nuevos de la Serie D y añade sus índices a los ya leídos."""
    # El estado solo vale si el volcado anterior sigue ahí y es de la misma legislatura: la
    # numeración de la Serie D empieza de nuevo en cada una, así que si no coincide se relee entera.
    estado = {"legislatura": legislatura, "hasta": 0}
    if ESTADO.exists() and FICHERO.exists():
        guardado = json.loads(ESTADO.read_text())
        if guardado.get("legislatura") == legislatura:
            estado = guardado
    datos = leer() if estado["hasta"] else {}
    filas: list[dict] = []
    # Como `diario.nuevos_diarios`: se toleran huecos y se para tras tres números seguidos sin publicar.
    huecos, numero = 0, estado["hasta"] + 1
    while huecos < 3:
        url = f"{BASE}/public_oficiales/L{legislatura}/CONG/BOCG/D/BOCG-{legislatura}-D-{numero}.PDF"
        pdf = descargar(url)
        if pdf is None:
            huecos += 1
        else:
            huecos, estado["hasta"] = 0, numero
            texto = _pdf_a_texto(pdf)
            if "Declaración de bienes" in texto:
                leidas = leer_indice(texto, url)
                if not leidas:  # sin aviso, un índice ilegible parecería que no hay declaraciones
                    print(f"  {url}: no se ha podido leer el índice de declaraciones de bienes")
                filas += leidas
        numero += 1
    for nombre, nuevas in agrupar(filas).items():
        datos.setdefault(nombre, []).extend(nuevas)
    FICHERO.parent.mkdir(parents=True, exist_ok=True)
    FICHERO.write_text(json.dumps(datos, ensure_ascii=False, indent=1, sort_keys=True))
    ESTADO.write_text(json.dumps(estado, indent=1))
    return datos


def leer() -> dict[str, list[dict]]:
    return json.loads(FICHERO.read_text()) if FICHERO.exists() else {}
