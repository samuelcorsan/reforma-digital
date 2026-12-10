import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from escano.bienes import agrupar, clave, fecha_de, leer_indice

TEXTO = """CONGRESO DE LOS DIPUTADOS XV LEGISLATURA
Serie D: GENERAL 25 de septiembre de 2026 Núm. 591 Pág. 1
ÍNDICE
SERRANO MARTÍNEZ, Juan Francisco (GS) (núm. expte. 005/000237/0001) 1 ... 4
TABOADELA ÁLVAREZ, Obdulia (GS) (núm. expte. 005/000247/0003) 2 ... 9
TAIBO MONELOS, Diego (GS) (núm. expte. 005/000411/0000) 0 ... 14
0 Declaración inicial.
1 Modificación de la declaración.
2 Declaración final.
"""

URL = "https://www.congreso.es/public_oficiales/L15/CONG/BOCG/D/BOCG-15-D-591.PDF"


def test_lee_el_indice_con_tipo_pagina_y_enlace():
    filas = leer_indice(TEXTO, URL)
    assert [f["nombre"] for f in filas] == [
        "Serrano Martínez, Juan Francisco",
        "Taboadela Álvarez, Obdulia",
        "Taibo Monelos, Diego",
    ]
    assert filas[0] == {
        "nombre": "Serrano Martínez, Juan Francisco",
        "grupo": "GS",
        "expediente": "005/000237/0001",
        "tipo": "Modificación de la declaración",
        "pagina": 4,
        "fecha": "2026-09-25",
        "url": f"{URL}#page=4",
    }
    assert filas[2]["tipo"] == "Declaración inicial"


def test_agrupa_por_nombre_y_la_clave_pliega_tildes():
    filas = leer_indice(TEXTO, URL)
    agrupadas = agrupar(filas)
    assert set(agrupadas) == {f["nombre"] for f in filas}
    assert clave("SERRANO MARTÍNEZ, Juan Francisco") == clave(filas[0]["nombre"])
    assert fecha_de(TEXTO) == "2026-09-25"
    assert fecha_de("sin cabecera") == ""
