import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from escano import bienes
from escano.bienes import agrupar, clave, fecha_de, leer_indice

# Filas extraídas del PDF real del BOCG-15-D-591 (índice en la página 3): los puntos guía cambian
# de longitud según la página. En la portada, «Serie D:» y «GENERAL» van en dos líneas.
TEXTO = """CONGRESO DE LOS DIPUTADOS XV LEGISLATURA
Serie D:
GENERAL
25 de septiembre de 2026 Núm. 591 Pág. 1
ÍNDICE
SERRANO MARTÍNEZ, Juan Francisco (GS) (núm. expte. 005/000237/0001) 1............  4
TABOADELA ÁLVAREZ, Obdulia (GS) (núm. expte. 005/000247/0003) 2.......................  9
TAIBO MONELOS, Diego (GS) (núm. expte. 005/000411/0000) 0..................................  14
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
        "expediente": "005/000237/0001",
        "tipo": "Modificación de la declaración",
        "pagina": 4,
        "fecha": "2026-09-25",
        "url": f"{URL}#page=4",
    }
    assert filas[2]["tipo"] == "Declaración inicial"


def test_grupos_largos_una_fila_partida_y_caracteres():
    # Caso sintético: grupos que no caben en [A-Z]{1,5} (incluido uno con paréntesis anidados),
    # una fila partida en dos líneas, el tipo como superíndice pegado y apellidos con À/Ü/Ç.
    texto = (
        "VALLÈS\nGÜEMES, Çèlia (GV (EAJ-PNV))\n"
        "(núm. expte. 005/000501/0001) 1..... 7\n"
        "SANZ IBÀÑEZ, Jorge\nLuis (GSUMAR) (núm. expte. 005/000502/0000)⁰.. 3\n"
        "PÉREZ SOLER, Ana (GEH\nBildu) (núm. expte. 005/000503/0002) 2... 9\n"
    )
    filas = leer_indice(texto, URL)
    assert [f["nombre"] for f in filas] == [
        "Vallès Güemes, Çèlia", "Sanz Ibàñez, Jorge Luis", "Pérez Soler, Ana"]
    assert filas[0]["tipo"] == "Modificación de la declaración"
    assert filas[0]["pagina"] == 7
    assert filas[1]["tipo"] == "Declaración inicial"
    assert filas[2]["tipo"] == "Declaración final" and filas[2]["pagina"] == 9


def test_una_fila_que_no_encaja_no_se_come_la_siguiente():
    # Si `pdftotext` sube el superíndice a la línea anterior, la fila de Serrano ya no encaja: no
    # debe estirarse hasta el expediente y la página de Taboadela.
    texto = (
        "SERRANO MARTÍNEZ, Juan Francisco (GS) 1\n"
        "(núm. expte. 005/000237/0001)............ 4\n"
        "TABOADELA ÁLVAREZ, Obdulia (GS) (núm. expte. 005/000247/0003) 2....................... 9\n"
    )
    filas = leer_indice(texto, URL)
    assert [f["nombre"] for f in filas] == ["Taboadela Álvarez, Obdulia"]
    assert filas[0]["expediente"] == "005/000247/0003" and filas[0]["pagina"] == 9


def test_una_racha_larga_de_espacios_no_cuelga_el_regex():
    # Con `[ \t]+` dentro del grupo repetido, esta racha cuesta tiempo exponencial y la ingesta
    # se queda colgada; con un carácter por vuelta es lineal.
    texto = (
        "GENERAL" + " " * 200 + "\n\n"
        "TAIBO MONELOS, Diego (GS) (núm. expte. 005/000411/0000) 0..................................  14\n"
    )
    filas = leer_indice(texto, URL)
    assert [(f["nombre"], f["pagina"]) for f in filas] == [("Taibo Monelos, Diego", 14)]


def test_reanuda_desde_el_ultimo_numero_y_conserva_lo_anterior(tmp_path, monkeypatch):
    monkeypatch.setattr(bienes, "FICHERO", tmp_path / "bienes.json")
    monkeypatch.setattr(bienes, "ESTADO", tmp_path / "bienes-estado.json")
    previa = {
        "Serrano Martínez, Juan Francisco": [
            {"tipo": "Declaración inicial", "expediente": "005/000237/0000", "pagina": 4,
             "fecha": "2026-09-01", "url": f"{URL}#page=4"}
        ]
    }
    bienes.FICHERO.write_text(json.dumps(previa))
    bienes.ESTADO.write_text(json.dumps({"legislatura": bienes.LEGISLATURA, "hasta": 590}))
    pedidas = []

    def descargar(url):
        numero = int(url.rsplit("-", 1)[-1].split(".")[0])
        pedidas.append(numero)
        return b"%PDF" if numero == 591 else None

    monkeypatch.setattr(bienes, "descargar", descargar)
    monkeypatch.setattr(
        bienes, "_pdf_a_texto",
        lambda _: "Declaración de bienes y rentas\n"
        "TABOADELA ÁLVAREZ, Obdulia (GS) (núm. expte. 005/000247/0003) 2....................... 9\n",
    )
    datos = bienes.actualizar()
    assert pedidas == [591, 592, 593, 594]
    assert datos["Serrano Martínez, Juan Francisco"] == previa["Serrano Martínez, Juan Francisco"]
    assert datos["Taboadela Álvarez, Obdulia"][0]["expediente"] == "005/000247/0003"
    assert json.loads(bienes.ESTADO.read_text()) == {"legislatura": bienes.LEGISLATURA, "hasta": 591}


def test_cambia_de_legislatura_y_empieza_de_cero(tmp_path, monkeypatch):
    # El estado de una legislatura anterior no se reutiliza: la numeración de la Serie D no se
    # corresponde, así que se relee desde el número 1 y se descarta el volcado anterior.
    monkeypatch.setattr(bienes, "FICHERO", tmp_path / "bienes.json")
    monkeypatch.setattr(bienes, "ESTADO", tmp_path / "bienes-estado.json")
    bienes.FICHERO.write_text(json.dumps({"Serrano Martínez, Juan Francisco": [
        {"tipo": "Declaración inicial", "expediente": "005/000237/0000", "pagina": 4,
         "fecha": "2026-09-01", "url": f"{URL}#page=4"}]}))
    bienes.ESTADO.write_text(json.dumps({"legislatura": bienes.LEGISLATURA - 1, "hasta": 590}))
    pedidas = []

    def descargar(url):
        numero = int(url.rsplit("-", 1)[-1].split(".")[0])
        pedidas.append(numero)
        return b"%PDF" if numero == 1 else None

    monkeypatch.setattr(bienes, "descargar", descargar)
    monkeypatch.setattr(
        bienes, "_pdf_a_texto",
        lambda _: "Declaración de bienes y rentas\n"
        "TAIBO MONELOS, Diego (GS) (núm. expte. 005/000411/0000) 0..................................  14\n",
    )
    datos = bienes.actualizar()
    assert pedidas == [1, 2, 3, 4]
    assert set(datos) == {"Taibo Monelos, Diego"}
    assert json.loads(bienes.ESTADO.read_text()) == {"legislatura": bienes.LEGISLATURA, "hasta": 1}


def test_agrupa_por_nombre_y_la_clave_pliega_tildes():
    filas = leer_indice(TEXTO, URL)
    agrupadas = agrupar(filas)
    assert set(agrupadas) == {f["nombre"] for f in filas}
    assert clave("SERRANO MARTÍNEZ, Juan Francisco") == clave(filas[0]["nombre"])
    assert fecha_de(TEXTO) == "2026-09-25"
    assert fecha_de("sin cabecera") == ""
