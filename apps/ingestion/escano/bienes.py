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
MESES = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
    "julio": 7, "agosto": 8, "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}
TIPOS = {0: "Declaración inicial", 1: "Modificación de la declaración", 2: "Declaración final"}
# «SERRANO MARTÍNEZ, Juan Francisco (GS) (núm. expte. 005/000237/0001) 1 ... 4»
RE_FILA = re.compile(
    r"^(?P<apellidos>[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ'’\- ]+?),\s*(?P<nombre>[A-Za-zÁÉÍÓÚÑáéíóúñ'’\- ]+?)"
    r"\s*\((?P<grupo>[A-Z]{1,5})\)\s*\(núm\.\s*expte\.\s*(?P<exp>005/[\d/]+)\)"
    r"\s*(?P<tipo>[012])\s*(?:\.\.\.\s*)?(?P<pagina>\d+)\s*$",
    re.M,
)
RE_CABECERA = re.compile(r"Serie D: GENERAL\s+(\d{1,2}) de (\w+) de (\d{4})\s+Núm\.\s*(\d+)", re.I)


def clave(nombre: str) -> str:
    """Clave de cruce con los nombres de la ficha: sin tildes, en minúsculas y con la coma limpia."""
    plano = "".join(c for c in unicodedata.normalize("NFD", nombre.lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", re.sub(r"\s*,\s*", ", ", plano)).strip()


def _nombre(apellidos: str, nombre: str) -> str:
    return f"{apellidos.title().strip()}, {nombre.strip()}"


def fecha_de(texto: str) -> str:
    m = RE_CABECERA.search(texto)
    if not m:
        return ""
    mes = MESES.get(m.group(2).lower())
    return f"{m.group(3)}-{mes:02d}-{int(m.group(1)):02d}" if mes else ""


def leer_indice(texto: str, url_pdf: str) -> list[dict]:
    """Las filas del índice de un número: una por declaración, con su enlace a la página del PDF."""
    fecha = fecha_de(texto)
    filas = []
    for m in RE_FILA.finditer(texto):
        pagina = int(m.group("pagina"))
        filas.append(
            {
                "nombre": _nombre(m.group("apellidos"), m.group("nombre")),
                "grupo": m.group("grupo"),
                "expediente": m.group("exp"),
                "tipo": TIPOS[int(m.group("tipo"))],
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
            check=True,
        ).stdout


def actualizar(legislatura: int = LEGISLATURA) -> dict[str, list[dict]]:
    """Descarga los números de la Serie D de la legislatura y se queda con los índices de bienes."""
    filas: list[dict] = []
    numero = 1
    while True:
        url = f"{BASE}/public_oficiales/L{legislatura}/CONG/BOCG/D/BOCG-{legislatura}-D-{numero}.PDF"
        datos = descargar(url)
        if datos is None:
            break
        texto = _pdf_a_texto(datos)
        if "Declaración de bienes" in texto:
            filas += leer_indice(texto, url)
        numero += 1
    datos_agrupados = agrupar(filas)
    FICHERO.parent.mkdir(parents=True, exist_ok=True)
    FICHERO.write_text(json.dumps(datos_agrupados, ensure_ascii=False, indent=1, sort_keys=True))
    return datos_agrupados


def leer() -> dict[str, list[dict]]:
    return json.loads(FICHERO.read_text()) if FICHERO.exists() else {}
