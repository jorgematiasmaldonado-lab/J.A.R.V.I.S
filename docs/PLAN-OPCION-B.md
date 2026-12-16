# Plan · Opción B: Jarvis le encarga trabajo a Claude Code (pendiente)

Autor: Maldonado Jorge Matias

> Estado: **pendiente de aprobación.** No se programa nada hasta que el dueño lo confirme.

## Cómo funciona
1. El dueño le pide a Jarvis una consulta o un arreglo.
2. Jarvis muestra la tarjeta **Confirmar** con el repositorio y el pedido (seudonimizado).
3. Jarvis dispara un trabajo en un repositorio privado nuevo, `jarvis-taller`, donde corre Claude Code con la suscripción Pro.
4. Consulta: la respuesta vuelve a Jarvis y llega por la app o Telegram.
   Cambio: rama `jarvis/<motivo>`, pruebas y pull request. **Nunca se une solo.**

## Seguridad
- Taller privado: los pedidos no quedan públicos.
- Lista de repositorios permitidos, aprobada por el dueño.
- Token de Claude en los secretos del taller; token de GitHub en los secretos de Supabase, solo para disparar el taller.
- Cada encargo queda en `actividad`.

## Fases
| Fase | Qué | Tiempo |
|---|---|---|
| B1 · Consultas | Taller, herramienta `consultar_claude`, lectura de la respuesta | 1 sesión |
| B2 · Encargos | Cambios con pull request en un repositorio piloto (propuesto: PictoRescate) | 1 o 2 sesiones |
| B3 · Desde Guardián | Botón «Arreglar con Claude» en cada aviso | Más adelante |

## Costos
- Camino gratis (recomendado): plan Pro + minutos gratis de GitHub Actions (2.000 por mes en privados). Respuesta en 1 a 3 minutos; consume el límite de uso de Pro.
- Camino rápido (opcional): API de Claude para consultas, pago aparte de Pro. Sonnet 5.5: unos 2 centavos por consulta; tope sugerido USD 5 por mes.

## Lo que hace el dueño
- Correr `claude setup-token` en su PC y cargarlo en los secretos del taller.
- Crear un token de GitHub que solo pueda disparar trabajos del taller.

## Decisiones pendientes
1. ¿Camino gratis solo, o también la API?
2. ¿Repositorio piloto para B2?
