#!/usr/bin/env python3
# =====================================================================
# J.A.R.V.I.S. · Genera el mapa chico del planeta holográfico
# Autor: Maldonado Jorge Matias
#
# Junta dos texturas públicas de la Tierra (derivadas de imágenes de la
# NASA, de dominio público, publicadas en los ejemplos de three.js r170)
# en UNA imagen chica de 1024 x 512:
#   · canal rojo  = tierra firme (255) o agua (0)
#   · canal verde = luces de las ciudades de noche (0 a 255)
#   · canal azul  = 0
# Resultado: web/img/planeta-mapa.png (~50 KB). La app solo usa esta
# imagen; las texturas originales no se suben al repositorio.
#
# Uso:  pip install pillow  &&  python3 scripts/generar-mapa-planeta.py
# =====================================================================
import io
import sys
import urllib.request
from pathlib import Path

from PIL import Image

BASE = "https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/planets/"
ANCHO, ALTO = 1024, 512
UMBRAL_TIERRA = int(0.35 * 255)  # en la textura "specular" el agua brilla y la tierra es oscura


def bajar(nombre: str) -> Image.Image:
    with urllib.request.urlopen(BASE + nombre, timeout=60) as r:
        return Image.open(io.BytesIO(r.read())).convert("L").resize((ANCHO, ALTO), Image.LANCZOS)


def main() -> int:
    agua = bajar("earth_specular_2048.jpg")
    luces = bajar("earth_lights_2048.png")
    tierra = agua.point(lambda v: 255 if v < UMBRAL_TIERRA else 0)
    # Luces solo sobre tierra y en 16 niveles: la imagen queda más liviana
    luces = Image.composite(luces, Image.new("L", (ANCHO, ALTO), 0), tierra).point(lambda v: (v // 16) * 17)
    mapa = Image.merge("RGB", (tierra, luces, Image.new("L", (ANCHO, ALTO), 0)))
    destino = Path(__file__).resolve().parent.parent / "web" / "img" / "planeta-mapa.png"
    mapa.save(destino, optimize=True)
    print(f"✓ {destino.relative_to(Path.cwd()) if destino.is_relative_to(Path.cwd()) else destino} · {destino.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
