"""Acquire pinned vendor assets and official IBGE meshes for offline runtime."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen

STATIC = Path(__file__).parent / "assets" / "lab-static"
IBGE = "https://servicodados.ibge.gov.br/api"
MESH = "formato=application%2Fvnd.geo%2Bjson&qualidade=minima"
PACKAGES = {
    "echarts.js": "echarts@5.6.0/dist/echarts.min.js",
    "lucide.js": "lucide@0.468.0/dist/umd/lucide.js",
    "gsap.js": "gsap@3.13.0/dist/gsap.min.js",
    "flip.js": "gsap@3.13.0/dist/Flip.min.js",
    "tom-select.js": "tom-select@2.4.3/dist/js/tom-select.complete.min.js",
    "tom-select.css": "tom-select@2.4.3/dist/css/tom-select.min.css",
    "flatpickr.js": "flatpickr@4.6.13/dist/flatpickr.min.js",
    "flatpickr-pt.js": "flatpickr@4.6.13/dist/l10n/pt.js",
    "flatpickr.css": "flatpickr@4.6.13/dist/flatpickr.min.css",
    "bootstrap.css": "bootstrap@5.3.3/dist/css/bootstrap.min.css",
}


def fetch(url):
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "ERP-Analytics-Lab/1"}), timeout=45) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def prepare():
    vendor, geo = STATIC / "vendor", STATIC / "geo"
    for folder in (vendor, geo):
        folder.mkdir(parents=True, exist_ok=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        libs = {name: pool.submit(fetch, f"https://cdn.jsdelivr.net/npm/{ref}") for name, ref in PACKAGES.items()}
        states = pool.submit(fetch, f"{IBGE}/v1/localidades/estados")
        cities = pool.submit(fetch, f"{IBGE}/v1/localidades/municipios")
        states = json.loads(states.result())
        assert len(states) == 27
        cities = {str(c["id"]): c["nome"] for c in json.loads(cities.result())}
        national = pool.submit(fetch, f"{IBGE}/v3/malhas/paises/BR?{MESH}&intrarregiao=UF")
        meshes = {
            str(s["id"]): pool.submit(fetch, f'{IBGE}/v3/malhas/estados/{s["id"]}?{MESH}&intrarregiao=municipio')
            for s in states
        }
        for name, future in libs.items():
            content = future.result()
            if len(content) < 500:
                raise ValueError(f"Unexpected vendor asset: {name}")
            (vendor / name).write_bytes(content)

        def mesh(content, path, names):
            doc = json.loads(content)
            assert doc["type"] == "FeatureCollection" and doc["features"]
            points = []
            for feature in doc["features"]:
                code = str(feature["properties"]["codarea"])
                feature["properties"] = {"name": code}
                geometry = feature["geometry"]
                ring = (geometry["coordinates"][0] if geometry["type"] == "Polygon"
                        else max(geometry["coordinates"], key=lambda p: len(p[0]))[0])
                x, y = zip(*ring)
                points.append([code, names.get(code, code), round((min(x) + max(x)) / 2, 4), round((min(y) + max(y)) / 2, 4)])
            write_json(path, doc)
            return points

        names = {str(s["id"]): s["nome"] for s in states}
        centers = {p[0]: p[2:] for p in mesh(national.result(), geo / "br.json", names)}
        assert set(centers) == set(names)
        catalog = []
        for s in sorted(states, key=lambda n: n["nome"]):
            code = str(s["id"])
            municipalities = mesh(meshes[code].result(), geo / f"{code}.json", cities)
            assert all(c[0].startswith(code) for c in municipalities)
            catalog.append([code, s["sigla"], s["nome"], *centers[code], sorted(municipalities, key=lambda p: p[1])])

    write_json(geo / "catalog.json", catalog)
    paths = sorted([*vendor.iterdir(), *geo.glob("*.json")])
    write_json(STATIC / "manifest.json", {str(p.relative_to(STATIC)).replace("\\", "/"): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths})
    print(f"{len(states)} UFs; {sum(len(s[-1]) for s in catalog)} municipios; {len(libs)} assets")


if __name__ == "__main__":
    prepare()
