# =====================================================================
# J.A.R.V.I.S. · Video promocional para redes: banda sonora (60 s, estéreo)
# Autor: Maldonado Jorge Matias
#
# Síntesis propia (sin derechos de terceros), sincronizada con el guion
# de render.js (más rápida y con más energía que la del reel técnico): colchón de acordes, bajo, arpegio, platillos, "blips" en
# cada dato que viaja por el Cerebro y barridos en cada cambio de escena.
#
#   python3 audio.py audio.wav
# Necesita numpy.
# =====================================================================
import sys
import wave

import numpy as np

SR = 44100
DUR = 60.0
N = int(SR * DUR)
t = np.arange(N) / SR
izq = np.zeros(N)
der = np.zeros(N)
azar = np.random.default_rng(7)

BPM = 104
NEGRA = 60 / BPM
COMPAS = 4 * NEGRA


def nota(n):
    """Frecuencia de una nota MIDI."""
    return 440.0 * 2 ** ((n - 69) / 12)


def tramo(a, b):
    i, j = int(a * SR), min(N, int(b * SR))
    return i, j


def sumar(a, sonido, pan=0.0):
    i = int(a * SR)
    j = min(N, i + len(sonido))
    if j <= i:
        return
    s = sonido[: j - i]
    izq[i:j] += s * (1 - max(0, pan))
    der[i:j] += s * (1 + min(0, pan))


def paso_bajo(x, corte):
    """Filtro de un polo (suaviza el timbre)."""
    k = np.exp(-2 * np.pi * corte / SR)
    y = np.empty_like(x)
    acum = 0.0
    for i, v in enumerate(x):
        acum = (1 - k) * v + k * acum
        y[i] = acum
    return y


def envolvente(n, ataque, caida):
    e = np.ones(n)
    a = max(1, int(ataque * SR))
    e[:a] = np.linspace(0, 1, a)
    e *= np.exp(-np.arange(n) / SR * caida)
    return e


# Progresión: La menor, Fa, Do, Sol (un acorde por compás)
ACORDES = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]

# ---------------- Colchón de acordes ----------------
inicio_compases = np.arange(0, DUR, COMPAS)
for k, a in enumerate(inicio_compases):
    acorde = ACORDES[k % 4]
    largo = COMPAS + 1.2
    n = int(largo * SR)
    tt = np.arange(n) / SR
    env = np.minimum(1, tt / 0.9) * np.minimum(1, np.maximum(0, (largo - tt) / 1.2))
    for m in acorde:
        for desv, pan in ((-0.12, 0.6), (0.12, -0.6)):
            f = nota(m) * 2 ** (desv / 12)
            onda = np.sin(2 * np.pi * f * tt) + 0.35 * np.sin(2 * np.pi * 2 * f * tt) + 0.12 * np.sin(2 * np.pi * 3 * f * tt)
            sumar(a, 0.020 * onda * env, pan)

# ---------------- Bajo (desde que aparece el Cerebro) ----------------
for k, a in enumerate(inicio_compases):
    if a < 3.3 or a > 50.4:
        continue
    raiz = ACORDES[k % 4][0] - 24
    for b in range(4):
        n = int(NEGRA * SR)
        tt = np.arange(n) / SR
        f = nota(raiz)
        golpe = (np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * 2 * f * tt)) * envolvente(n, 0.005, 5.5)
        sumar(a + b * NEGRA, 0.11 * golpe)

# ---------------- Arpegio (backend, frontend y avances) ----------------
SEMI = NEGRA / 4
for k, a in enumerate(inicio_compases):
    if a < 7.0 or a > 50.0:
        continue
    acorde = ACORDES[k % 4]
    patron = [acorde[0] + 12, acorde[1] + 12, acorde[2] + 12, acorde[1] + 24]
    for i in range(16):
        n = int(SEMI * 1.8 * SR)
        tt = np.arange(n) / SR
        f = nota(patron[i % 4])
        s = np.sin(2 * np.pi * f * tt) * envolvente(n, 0.003, 14)
        sumar(a + i * SEMI, 0.030 * s, 0.4 if i % 2 else -0.4)

# ---------------- Platillos ----------------
ruido = azar.standard_normal(int(0.08 * SR))
platillo = np.diff(ruido, prepend=0) * envolvente(len(ruido), 0.001, 60)
for a in np.arange(7.4, 50.6, NEGRA / 2):
    fuerza = 0.035 if a < 31 else 0.05
    if int(round(a / (NEGRA / 2))) % 2:  # contratiempos más marcados
        fuerza *= 1.6
    sumar(a, fuerza * platillo, 0.3)

# ---------------- Barridos en cada cambio de escena ----------------
def barrido(a, largo=1.3, fuerza=0.16):
    n = int(largo * SR)
    r = azar.standard_normal(n)
    tt = np.arange(n) / SR
    sube = np.sin(np.pi * tt / largo) ** 2
    s = paso_bajo(r, 900) * sube
    s += 0.25 * np.sin(2 * np.pi * (200 * tt + 500 * tt ** 2)) * sube
    sumar(a - largo / 2, fuerza * s)


for a in (3.2, 20.2, 31.0, 43.6, 51.0):
    barrido(a)

# ---------------- Golpes: logo inicial y cierre ----------------
def impacto(a, fuerza=0.5):
    n = int(2.8 * SR)
    tt = np.arange(n) / SR
    f = 55 * np.exp(-tt * 3) + 38
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * envolvente(n, 0.002, 2.2)
    s += 0.3 * paso_bajo(azar.standard_normal(n), 2500) * envolvente(n, 0.001, 9)
    sumar(a, fuerza * s)


def campana(a, base, fuerza=0.07):
    n = int(3 * SR)
    tt = np.arange(n) / SR
    s = sum(np.sin(2 * np.pi * base * r * tt) / (i + 1) for i, r in enumerate((1, 2.01, 3.02, 4.2)))
    sumar(a, fuerza * s * envolvente(n, 0.002, 1.6))


impacto(0.15, 0.16)
impacto(3.35, 0.2)          # destello: aparece J.A.R.V.I.S.
campana(3.9, nota(81))
impacto(51.0, 0.2)          # cierre
campana(51.4, nota(76), 0.06)
campana(52.2, nota(81))
campana(54.2, nota(84), 0.05)  # "¿Querés saber más?"

# ---------------- "Blips": cada dato que viaja por el Cerebro ----------------
def consulta(t0, herramientas):
    ev = [t0, t0 + 0.9, t0 + 1.6, t0 + 2.4]
    for i in range(len(herramientas)):
        ev += [t0 + 3.2 + i * 0.7, t0 + 3.8 + i * 0.7]
    fin = t0 + 3.4 + len(herramientas) * 0.7
    return ev + [fin, fin + 0.9, fin + 1.4]


EVENTOS = (consulta(0.4, [1]) + consulta(7.4, [1, 2]) + consulta(12.4, [1]) + consulta(16.2, [1])
           + consulta(31.6, [1]) + consulta(36.0, [1, 2]) + consulta(41.0, [1]) + consulta(45.4, [1, 2]))
for i, a in enumerate(EVENTOS):
    n = int(0.09 * SR)
    tt = np.arange(n) / SR
    f = 1500 + (i * 137) % 900
    s = np.sin(2 * np.pi * (f * tt + 2500 * tt ** 2)) * envolvente(n, 0.002, 38)
    sumar(a, 0.045 * s, 0.5 if i % 2 else -0.5)

# ---------------- Mezcla final ----------------
mezcla = np.stack([izq, der], axis=1)
entrada = np.minimum(1, t / 0.15)[:, None]
salida = np.minimum(1, np.maximum(0, (DUR - t) / 3.0))[:, None]
mezcla *= entrada * salida
mezcla = np.tanh(mezcla * 1.6) / np.tanh(1.6)   # saturación suave
mezcla /= np.max(np.abs(mezcla)) / 0.89          # pico en −1 dB

with wave.open(sys.argv[1] if len(sys.argv) > 1 else "audio.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mezcla * 32767).astype("<i2").tobytes())
print("listo")
