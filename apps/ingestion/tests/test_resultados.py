"""El JSON de Interior se traduce al conjunto de la web, sin rellenar escaños."""
import json
import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from escano import resultados
from escano.resultados import al_historico, leer


def _pro(n):
    return {"pro": n, "def": n}


def _partido(codigo, votos, cargos):
    return {"codigo": str(codigo), "votos": _pro(votos), "cargos": _pro(cargos),
            "porcentaje": _pro(0), "orden": 0, "candidatos": [], "partidosEnfrentamiento": []}


def _ambito(codigo, nombre, nivel, censo, validos, blancos, nulos, cargos, partidos, mapa=None):
    votantes = validos + nulos
    return {
        "codigo": codigo, "nombre": nombre, "nivel": nivel, "censoNoche": censo,
        "escrutinio": {
            "fecha": _pro("2026-11-30T00:12:39.010+00:00"),
            "votosValidos": _pro(validos), "votosBlancos": _pro(blancos), "votosNulos": _pro(nulos),
            "votosTotales": _pro(votantes), "cargos": cargos,
            "porcCensoNocheEscrutado": _pro(80.5), "porcMesasEscrutadas": _pro(81.0),
            "participacion": _pro(79.5),
            "partidos": partidos,
        },
        "escrutinioAnt": [{"participacion": {"pro": 70.4, "def": 66.59}}],
        "mapa": mapa,
    }


def test_lee_el_escrutinio_provisional_sin_completar_350():
    home = _ambito("1", "ESPAÑA", 1, 1000, 800, 10, 20, 5, [
        _partido("7", 400, 3), _partido("1", 300, 2), _partido("99", 50, 0),
    ], mapa=[
        _ambito("28", "MADRID", 30, 600, 500, 6, 10, 3, [_partido("7", 280, 2), _partido("1", 180, 1)]),
        _ambito("41", "SEVILLA", 30, 400, 300, 4, 10, 2, [_partido("7", 120, 1), _partido("1", 120, 1)]),
    ])
    colores = {"elecciones": [{"eleccion": 2, "convocatoria": {"11-26": {"partidos": {
        "7": {"siglas": "PP", "nombre": "PARTIDO POPULAR"},
        "1": {"siglas": "PSOE", "nombre": "PARTIDO SOCIALISTA OBRERO ESPAÑOL"},
        "99": {"siglas": "SALF", "nombre": "SE ACABÓ LA FIESTA"},
    }}}}]}

    datos = leer(home, colores)

    assert datos["provisional"] is True
    assert datos["escanos"] == 5
    assert datos["escanos"] != 350
    assert datos["escrutado"] == 0.8050
    assert datos["participacion"] == 0.795
    assert datos["actualizado"] == "2026-11-30T00:12:39Z"
    assert datos["partidos"][:2] == [
        ["PP", "PARTIDO POPULAR", "PP", 400, 3],
        ["PSOE", "PARTIDO SOCIALISTA OBRERO ESPAÑOL", "PSOE", 300, 2],
    ]
    assert datos["fam"]["PP"] == [400, 3]
    assert datos["fam"]["PSOE"] == [300, 2]
    assert set(datos["prov"]) == {"28", "41"}
    assert datos["prov"]["28"]["e"] == 3
    assert ["PP", "PP", 280, 2] in datos["prov"]["28"]["c"]


def test_frente_amplio_y_adelante_van_con_la_izquierda():
    home = _ambito("1", "ESPAÑA", 1, 100, 90, 1, 1, 3, [
        _partido("13", 40, 2), _partido("4", 20, 1),
    ], mapa=[
        _ambito("11", "CÁDIZ", 30, 100, 90, 1, 1, 3, [_partido("13", 40, 2), _partido("4", 20, 1)]),
    ])
    colores = {"elecciones": [{"eleccion": 2, "convocatoria": {"11-26": {"partidos": {
        "13": {"siglas": "FA", "nombre": "FRENTE AMPLIO"},
        "4": {"siglas": "ADELANTE ANDALUCÍA", "nombre": "ADELANTE ANDALUCÍA"},
    }}}}]}

    datos = leer(home, colores)

    assert datos["partidos"][0][2] == "IZQ"
    assert datos["partidos"][1][2] == "IZQ"
    assert datos["fam"]["IZQ"] == [60, 3]


def test_la_familia_sale_de_la_cabecera_nacional():
    home = _ambito("1", "ESPAÑA", 1, 100, 90, 1, 1, 4, [_partido("1", 60, 3), _partido("13", 20, 1)], mapa=[
        _ambito("08", "BARCELONA", 30, 100, 90, 1, 1, 4, [_partido("50", 60, 3), _partido("51", 20, 1)]),
    ])
    colores = {"elecciones": [{"eleccion": 2, "convocatoria": {"11-26": {"partidos": {
        "1": {"siglas": "PSOE", "nombre": "PARTIDO SOCIALISTA OBRERO ESPAÑOL", "agrupacion": "1"},
        "13": {"siglas": "FA", "nombre": "FRENTE AMPLIO", "agrupacion": "13"},
        "50": {"siglas": "PSC", "nombre": "PARTIT DELS SOCIALISTES DE CATALUNYA", "agrupacion": "1"},
        "51": {"siglas": "COMUNS-FRONT AMPLI", "nombre": "COMUNS", "agrupacion": "13"},
    }}}}]}

    barcelona = leer(home, colores)["prov"]["08"]

    assert barcelona["fam"] == {"IZQ": [20, 1], "PSOE": [60, 3]}
    assert barcelona["c"] == [["PSC", "PSOE", 60, 3], ["COMUNS-FRONT AMPLI", "IZQ", 20, 1]]


def _coruna(psoe, bng):
    partidos = [_partido("7", 100, 4), _partido("1", 70, psoe), _partido("2", 45, bng)]
    locales = [_partido("7", 100, 4), _partido("50", 70, psoe), _partido("52", 45, bng)]
    return _ambito("1", "ESPAÑA", 1, 300, 220, 5, 1, 8, partidos,
                   mapa=[_ambito("15", "A CORUÑA", 30, 300, 220, 5, 1, 8, locales)])


def test_el_voto_cera_cambia_el_ultimo_escano_de_a_coruna():
    colores = {"elecciones": [{"eleccion": 2, "convocatoria": {"11-26": {"partidos": {
        "7": {"siglas": "PP", "nombre": "PARTIDO POPULAR", "agrupacion": "7"},
        "1": {"siglas": "PSOE", "nombre": "PARTIDO SOCIALISTA OBRERO ESPAÑOL", "agrupacion": "1"},
        "2": {"siglas": "BNG", "nombre": "BLOQUE NACIONALISTA GALEGO", "agrupacion": "2"},
        "50": {"siglas": "PSdeG-PSOE", "nombre": "PSdeG", "agrupacion": "1"},
        "52": {"siglas": "B.N.G.", "nombre": "BLOQUE NACIONALISTA GALEGO", "agrupacion": "2"},
    }}}}]}

    # Con el reparto de la noche electoral y si Interior publica algún día el definitivo.
    for psoe, bng in ((2, 2), (3, 1)):
        datos = leer(_coruna(psoe, bng), colores)
        assert datos["escanos"] == 8
        assert datos["fam"] == {"BNG": [45, 1], "PSOE": [70, 3], "PP": [100, 4]}
        assert datos["prov"]["15"]["fam"] == datos["fam"]


def test_se_publican_los_resultados_guardados_sin_pedirlos_a_interior(monkeypatch, tmp_path):
    def sin_red(*a, **k):
        raise AssertionError("Interior rechaza a los servidores de GitHub")
    monkeypatch.setattr(resultados._sesion, "get", sin_red)
    monkeypatch.setattr(resultados, "CARPETA", tmp_path / "elecciones")

    resultados.publicar()

    datos = json.loads((tmp_path / "elecciones" / "resultados.json").read_text())
    assert datos["escanos"] == sum(p["e"] for p in datos["prov"].values()) == 350
    assert (datos["fam"]["PSOE"][1], datos["fam"]["BNG"][1]) == (117, 2)
    # Cada familia suma lo mismo en España y en las provincias.
    for f, (_, escanos) in datos["fam"].items():
        assert sum(p["fam"].get(f, [0, 0])[1] for p in datos["prov"].values()) == escanos


def test_el_29n_entra_en_el_historico_como_una_eleccion_mas(monkeypatch, tmp_path):
    colores = {"elecciones": [{"eleccion": 2, "convocatoria": {"11-26": {"partidos": {
        "7": {"siglas": "PP", "nombre": "PARTIDO POPULAR", "agrupacion": "7"},
        "1": {"siglas": "PSOE", "nombre": "PARTIDO SOCIALISTA OBRERO ESPAÑOL", "agrupacion": "1"},
    }}}}]}
    partidos = [_partido("7", 60, 2), _partido("1", 35, 1)]
    datos = leer(_ambito("1", "ESPAÑA", 1, 120, 100, 5, 1, 3, partidos,
                         mapa=[_ambito("28", "MADRID", 30, 120, 100, 5, 1, 3, partidos)]), colores)
    monkeypatch.setattr(resultados, "CARPETA", tmp_path)
    (tmp_path / "provincias").mkdir()
    (tmp_path / "provincias" / "28.json").write_text('{"202307": {}}')
    (tmp_path / "historico.json").write_text(json.dumps({"familias": [], "elecciones": [
        {"id": "202307", "hasta": "2026-10-06", "fam": {"PP": [50, 1], "PSOE": [50, 2]}}]}))

    for _ in range(2):   # la ingesta lo repite cada día: no se duplica
        al_historico(datos, date(2026, 12, 24))

    e23, e26 = json.loads((tmp_path / "historico.json").read_text())["elecciones"]
    assert e23["hasta"] == "2026-11-29"
    assert (e26["id"], e26["hasta"], e26["prov"]["28"]["fam"]["PP"]) == ("202611", "2026-12-24", [60, 2])
    # La participación se compara con la de 2023 sin residentes en el extranjero.
    assert e26["sin_cera"] == {"participacion_anterior": 0.704}
    assert json.loads((tmp_path / "historico-202611.json").read_text())["prov"]["28"]["ultimo"] == {
        "gana": "PP", "segundo": "PSOE", "faltan": 26}
    assert set(json.loads((tmp_path / "provincias" / "28.json").read_text())) == {"202307", "202611"}
