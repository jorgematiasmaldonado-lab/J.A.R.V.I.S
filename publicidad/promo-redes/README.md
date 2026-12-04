# Video promocional de J.A.R.V.I.S. para redes (~92 s)

**Autor:** Maldonado Jorge Matias

Video para **Instagram, WhatsApp y Facebook**, hablándole al público de vos. Grabado sobre la **web real** de Jarvis (Cerebro a pantalla completa y Chat con la onda de voz) con Supabase simulado y datos de **demostración**: no aparece ningún dato real. Los `.mp4` no se guardan en el repo.

| Formato | Tamaño | Para |
|---|---|---|
| Vertical 9:16 | 1080×1920 | Reels, Historias, Estados de WhatsApp y Reels de Facebook |
| Feed 4:5 | 1080×1350 | Publicaciones del feed de Instagram y Facebook |

Estilo de ciencia ficción: arranque tipo terminal, rayas de holograma, esquinas y datos de HUD, destellos y títulos con desfase de color.

**Ritmo:** el guion está escrito en "segundos del guion" (0 a 60) y `tiempos.json` los estira para que cada frase quede en pantalla entre 4,4 y 4,8 segundos (el video dura unos 92). Para cambiar el ritmo de una frase, se cambia su tramo ahí: la escena, el render y la música lo siguen solos. Las rotaciones y parpadeos usan el tiempo real del video, así que no se ven en cámara lenta.

| Segundos del guion | Escena |
|---|---|
| 0 – 2.4 | Arranque: "INICIANDO PROTOCOLO J.A.R.V.I.S." |
| 2.4 – 4.7 | Gancho: "¿Y si tu celular pensara con vos?" y destello |
| 4.7 – 7.6 | "Te presento a J.A.R.V.I.S." |
| 7.6 – 17.2 | Voz y texto, organización, memoria y documentos (Cerebro real en acción) |
| 17.6 – 24.4 | Chat: responde hablando; app, web y Telegram |
| 24.8 – 31 | Privacidad, control (nada sin tu OK) y seguridad |
| 31 – 49.8 | **MODO DEFENSA** (la visión, marcada como "próximamente"): vigila los sistemas que JMM desarrolla o respalda, detecta y bloquea un intento de intrusión, y orquesta agentes y subagentes de ciberseguridad |
| 49.8 – 53 | Camino al 100 %: hoy 90 % |
| 53 – 60 | Cierre: J.A.R.V.I.S., desarrollador, JMM y contacto |

El MODO DEFENSA es una **animación de la visión** del proyecto (todavía no existe): los sistemas se muestran por rubro, sin nombres de clientes, y la dirección de origen del ataque es ficticia y está tapada.

| Archivo | Qué es |
|---|---|
| `render.js` | Abre la web con Playwright, maneja el reloj del navegador y captura los 1800 cuadros de cada formato. |
| `escena.js` | Capa de ciencia ficción: arranque, frases, el MODO DEFENSA (dibujado en canvas) y cierre. |
| `tiempos.json` | Ritmo del video: pares [segundo del guion, segundo del video]. |
| `audio.py` | Música de síntesis propia (sin derechos de terceros), sincronizada con el guion. Necesita numpy. |

## Regenerar

Necesita Node con Playwright (el de `pruebas-web/`), Python con numpy, ffmpeg y las fuentes Inter y JetBrains Mono. Cada formato tarda unos 45 minutos. El contacto del cierre va por variables de entorno: el número de WhatsApp no se guarda en el repo.

```bash
cd publicidad/promo-redes
export CONTACTO_EMAIL="..." CONTACTO_WHATSAPP="..."
node render.js cuadros-vertical vertical      # vista previa: node render.js prueba vertical 6 36 66 (segundos del video)
node render.js cuadros-feed feed
python3 audio.py audio.wav
for f in vertical feed; do
  ffmpeg -framerate 30 -i cuadros-$f/c%05d.jpg -i audio.wav -af loudnorm=I=-14:TP=-1.5 \
    -c:v libx264 -crf 19 -preset slow -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 192k -shortest JARVIS_promo_$f.mp4
done
```
