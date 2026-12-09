# JARVIS PRO · Plan maestro

**Autor:** Maldonado Jorge Matias · **JMM Gestiones & Tecnología**
**Armado:** 09/12/2026 · **Estado:** propuesta. No se programa nada hasta que el dueño la confirme fase por fase.

> Este documento está escrito **como un prompt** para Claude Code. Al empezar cada fase de la versión PRO,
> se le pasa a Claude Code la sección **«Prompt de arranque»** de esa fase y este archivo completo como contexto.
> Los costos son **aproximados a diciembre de 2026** y se **confirman con la página oficial** de cada servicio
> antes de contratar. Nada se paga sin aviso previo.

---

## 0. Rol, contexto y objetivo

**Rol de Claude Code:** arquitecto y programador principal de JARVIS PRO, bajo la dirección del dueño.

**Contexto:** JARVIS hoy es un asistente **personal y de un solo dueño**:
- cerebro en Supabase (Edge Functions en Deno) con Gemini;
- web/PWA, Telegram y app Android (Capacitor);
- memoria, seudonimización y confirmación de acciones sensibles;
- un **Guardián** que ya vigila las apps de JMM: disponibilidad (6A), código (6B) y bases de datos (6C, con sensor interno).

**Objetivo:** que JARVIS PRO **vigile, cuide y ayude a desarrollar sistemas de terceros** (empresas, municipios, cuarteles, equipos que no pueden fallar):
- bajo contrato;
- con varios clientes aislados entre sí;
- con varios motores de IA;
- con un generador de código que siempre deja el arreglo para que un humano lo apruebe;
- con informes que entiende cualquier dueño de empresa.

**Principio rector:** *JARVIS avisa, explica y propone. El humano decide.* Ningún cambio llega a producción de un cliente sin la aprobación del dueño de JMM **y**, si el contrato lo dice, la del cliente.

---

## 1. Condición previa · «Jarvis personal al 100 %» con el menor costo

La versión PRO **no empieza** hasta cerrar esto. Costo objetivo: **USD 0 extra** (solo los USD 20/mes de Claude que ya se pagan).

| # | Pendiente | Costo |
|---|---|---|
| 1 | Aprobar los despliegues de las Fases 6C-2, 4D y 8, y probar en modo avión | 0 |
| 2 | Confirmar que se arregló el error 500 de las bases. Sensores en Jarvis y Gestión respondiendo | 0 |
| 3 | Agregar los repositorios a las tareas programadas y leer la primera revisión semanal completa | 0 |
| 4 | **Fase 7 · Agentes (Analista + Respuesta) sobre las apps propias:** es el campo de prueba de la PRO | 0 (Gemini gratis) |
| 5 | Simulacro de restauración de la Fase 5 (`docs/RECUPERACION.md`) | 0 |
| 6 | Arreglar las librerías que marcó la revisión: jsPDF, xlsx y supabase-js sin SRI | 0 |
| 7 | Ficha técnica actualizada y video institucional | 0 |

**Listo cuando:** durante 30 días seguidos Jarvis personal funciona sin intervención manual, con un informe semanal limpio y un simulacro de restauración aprobado.

---

## 2. Reglas que no se rompen (heredadas + nuevas de la PRO)

Se heredan **todas** las de `CLAUDE.md`: español, autor en cada archivo, sin build en la web, librerías con versión fija y SRI, ninguna clave en el repo ni en el dispositivo, `textContent` siempre, RLS en cada tabla, seudonimización antes del modelo, acciones sensibles solo con *Confirmar* y `motivoProhibido()`.

**Nuevas reglas PRO:**
1. **Contrato antes que código.** No se vigila, prueba ni escanea ningún sistema de un cliente sin **autorización escrita firmada**, con alcance (dominios, repositorios, bases), fechas y contacto de emergencia. El alcance se guarda en `alcances` y **cada vigía lo verifica antes de cada pedido**. Fuera de alcance → no se ejecuta. Base legal: Ley 26.388 (delitos informáticos) y Ley 25.326 (datos personales).
2. **Aislamiento total entre clientes.** Toda tabla tiene `org_id`. Las políticas RLS usan `es_miembro(org_id)` y `rol_en(org_id)`. Ninguna consulta, informe ni prompt mezcla dos organizaciones. Hay pruebas automáticas de fuga entre clientes en cada push.
3. **Mínimo privilegio.** De los clientes solo se usan **credenciales de solo lectura**: un sensor como el de la 6C, tokens de GitHub de solo lectura y claves públicas. **Nunca** claves de administrador ni `service_role`. Si un cliente ofrece una, se rechaza y se le explica cómo crear una de lectura.
4. **Secretos por cliente.** Se cifran con AES-256-GCM con una **clave por organización**, derivada de la clave maestra en Vault. Al cerrar un contrato, se borra la clave de esa organización y sus secretos quedan ilegibles («borrado criptográfico»).
5. **IA con datos mínimos.** A cualquier motor de IA le llega el texto **seudonimizado**. Solo se usan proveedores en **capa paga sin entrenamiento con los datos**. El modelo nunca recibe secretos, contraseñas ni datos personales de los clientes.
6. **Todo queda registrado.** Cada acción de un agente se guarda en `auditoria` con fecha, quién, qué, organización y resultado. El registro es inalterable: solo se agregan filas y cada una lleva la huella SHA-256 de la anterior.
7. **El código generado nunca va directo a producción.** Siempre queda en una rama `jarvis/<org>/<motivo>` con un pull request, pruebas en verde y la aprobación humana.
8. **Costos con techo.** Cada organización tiene un **presupuesto mensual de IA**. Al 80 % se avisa. Al 100 % se degrada a modelos más baratos o se pausa el análisis no urgente, nunca la vigilancia básica.

---

## 3. Ventajas de la versión PRO

| Jarvis personal (hoy) | JARVIS PRO |
|---|---|
| Un dueño | Varias organizaciones, cada una con sus usuarios y roles |
| Vigila las apps de JMM | Vigila sistemas de clientes, bajo contrato |
| Gemini gratis | **Varios motores** (Gemini, Claude, otros) elegidos por tarea, costo y privacidad |
| Avisa por Telegram | Telegram, correo, panel del cliente e informe mensual en PDF |
| Propone arreglos en charla con Claude Code | **Generador de código:** arma el arreglo, corre las pruebas y abre el PR solo |
| Sin acuerdo de servicio | Tiempos de respuesta por plan, página de estado y bitácora para auditoría |
| Costo USD 0 a 40 | Ingreso mensual por abono. La infraestructura de cada cliente va incluida en su precio |

---

## 4. Arquitectura

```
                ┌───────────────────────── JMM Gestiones & Tecnología ─────────────────────────┐
                │                                                                              │
  Jarvis        │   JARVIS PRO · Supabase Pro (proyecto separado del personal)                 │
  personal ◄────┤   ├─ Postgres: organizaciones, miembros, alcances, activos, eventos,         │
  (dueño)       │   │            incidentes, informes, auditoria, presupuestos (RLS por org)   │
  resumen de    │   ├─ Vault: clave maestra → claves por organización                          │
  todos los     │   ├─ Edge Functions:                                                         │
  clientes      │   │    pro-api (portal) · pro-cron (reloj) · pro-agentes · pro-webhooks      │
                │   └─ Storage: informes PDF por organización (bucket privado)                 │
                │                                                                              │
                │   Motores de IA (capa llm/ multi-proveedor con enrutador de costos)          │
                │     Gemini (pago) · Claude Haiku 5.5 / Sonnet 5.5 / Opus 5.5 · reemplazable  │
                │                                                                              │
                │   Generador de código: Claude Code (GitHub Actions / tareas programadas)     │
                │     rama + pruebas + PR → aprobación humana → despliegue del cliente         │
                └──────────────┬─────────────────────────────┬─────────────────────────────────┘
                               │ solo lectura, con alcance   │ HTTPS público
                 ┌─────────────▼──────────┐       ┌──────────▼───────────┐
                 │ Sistemas del cliente   │       │ Portal del cliente   │
                 │ web · bases · GitHub   │       │ (web PRO con MFA)    │
                 │ sensor de solo lectura │       │ estado, incidentes,  │
                 └────────────────────────┘       │ informes, aprobar    │
                                                  └──────────────────────┘
```

**Decisión clave de costo:** **un solo proyecto PRO multi-cliente**, aislado por RLS y con claves por organización, para los planes Básico y Profesional. Solo el plan **Crítico** lleva un **proyecto dedicado** por cliente, porque ahí el aislamiento físico justifica el costo.

---

## 5. Motores de IA y enrutador

**Módulo:** `_compartido/llm/enrutador.ts`, sobre la capa `llm/` que ya existe (`LLM_MODELO`).

| Tarea | Motor sugerido | Por qué | Costo de referencia (por millón de tokens, entrada / salida) |
|---|---|---|---|
| Triage de eventos (¿es grave?) | Claude **Haiku 5.5** o Gemini Flash-Lite pago | Rápido y muy barato | Haiku 5.5: USD 0,10 / 0,50 |
| Charla y resúmenes del dueño | Gemini pago (el actual) | Ya integrado | a confirmar en la página de Google |
| Análisis de incidentes e informes | Claude **Sonnet 5.5** | Buen razonamiento y costo medio | USD 2 / 10 |
| Revisión de código crítico y arreglos | Claude **Opus 5.5** | El más capaz para código | USD 4 / 20 |
| Embeddings (búsqueda en documentos) | gemini-embedding (el actual) | Ya integrado | a confirmar |

**Reglas del enrutador:**
- cada pedido declara `tarea`, `organizacion` y `sensibilidad`;
- el enrutador elige el motor según una tabla de configuración, revisa el presupuesto, seudonimiza, llama y registra los tokens usados;
- si un proveedor falla, pasa al siguiente de la lista;
- **caché de prompts** activado en Claude para el texto fijo de los agentes, que baja mucho el costo de los pedidos repetidos;
- los proveedores se cambian por configuración, sin reescribir los agentes. Se pueden sumar otros motores (por ejemplo, modelos abiertos en un servidor propio) solo si un cliente lo exige por soberanía de datos.

**Costo estimado de IA por cliente (plan Profesional, uso típico):**
- triage: 50 eventos por día × 2.000 tokens en Haiku → unos USD 0,30 por mes;
- informe mensual con Sonnet: unos 200.000 tokens → unos USD 0,60;
- 2 o 3 análisis de incidentes con Sonnet → unos USD 0,50;
- **Total: unos USD 1 a 3 por cliente por mes.** El generador de código se cobra aparte por uso (ver 6.6).

---

## 6. Módulos

Cada módulo lleva su carpeta propia, esquema, nivel (`lectura` / `escritura` / `sensible`), pruebas y registro en `auditoria`.

### 6.1 Organizaciones y accesos
- **Tablas:** `organizaciones`, `miembros` (rol: `dueno_jmm`, `admin_cliente`, `lector_cliente`), `invitaciones` y `alcances` (dominios, repositorios, bases, vigencia y firma del contrato).
- Usuarios del cliente con código por correo y **MFA obligatorio** (TOTP), con el mismo esquema que Jarvis.
- **Tecnología:** Supabase Auth, RLS y funciones `es_miembro()` / `rol_en()`.

### 6.2 Vigías (generalización de 6A, 6B y 6C)
- **Disponibilidad:** HTTP, tiempos de respuesta, huella de la página, scripts ajenos, certificado TLS (vencimiento a 30, 15 y 7 días), DNS y vencimiento del dominio.
- **Código:** GitHub (alertas de Dependabot y CodeQL, secretos expuestos, Actions fallidas), con un token **de solo lectura** del cliente. Se suma **Gitleaks** en sus workflows si lo autoriza.
- **Bases:** sensor de solo lectura para **Postgres/Supabase** (el de la 6C, con versión) y revisión de las **reglas de Firebase** que el cliente comparte.
- **Trampas silenciosas (honeytokens):** credenciales o tablas señuelo dentro del alcance. Si alguien las toca, es alerta inmediata.
- **Tecnología:** Edge Functions con `pro-cron` cada 5 a 15 minutos según el plan, cola de trabajos en Postgres y el mismo bloqueo que usa `jarvis-cron`.

### 6.3 Agentes
| Agente | Qué hace | Motor |
|---|---|---|
| **Vigía** | Detecta y normaliza eventos (`eventos`) | Sin IA (reglas) |
| **Analista** | Agrupa eventos en `incidentes`, puntúa la gravedad (0–100) y explica en palabras simples | Haiku para el triage, Sonnet para el análisis |
| **Respuesta** | Propone medidas concretas. Las sensibles van por *Confirmar* | Sonnet |
| **Auditor de código** | Revisa cambios y librerías, y prepara arreglos | Opus vía generador |
| **Informante** | Informe mensual en PDF con estado, incidentes, tendencias y recomendaciones | Sonnet |

Los agentes coordinan por tablas (`eventos` → `incidentes` → `propuestas`), no por mensajes libres. Se puede seguir el camino de cada decisión.

### 6.4 Portal del cliente
- Web propia (sin build, como Jarvis), en un **dominio de JMM**.
- Muestra: semáforo por activo, incidentes abiertos, historial, informes descargables y botón **Aprobar arreglo** cuando el contrato lo pide.
- Con la marca **JMM Gestiones & Tecnología** y espacio para el logo del cliente.

### 6.5 Avisos
- **Telegram** (ya está), **correo** (servicio transaccional; costo a confirmar) y **WhatsApp Business** (opcional: se paga por conversación, a confirmar).
- Horarios de guardia por plan, escalamiento (si en 15 minutos nadie toma un aviso crítico, avisa al segundo contacto) y página de estado pública opcional por cliente.

### 6.6 Generador de código
- **Qué es:** un flujo que, ante un incidente de código o un pedido del cliente, arma el arreglo, corre las pruebas y abre un pull request en el repositorio del cliente.
- **Cómo:** **Claude Code** dentro de GitHub Actions del repositorio del cliente (la instalan JMM y el cliente), o en tareas programadas de Claude Code. El agente solo trabaja en la rama `jarvis/<org>/<motivo>`.
- **Límites:** sin permiso para hacer merge, publicar ni tocar secretos. Las pruebas del repositorio son obligatorias. Si el repo no tiene pruebas, el primer PR que se ofrece es **sumar pruebas**.
- **Costo:** usa el plan Max de Claude de JMM o la API de Claude, cobrada al cliente por arreglo o incluida en el plan Crítico.

### 6.7 Costos y facturación
- **Tablas:** `presupuestos` (techo mensual de IA por organización) y `consumos` (tokens y costo por pedido).
- **Más adelante:** suscripciones con un medio de pago local (comisión a confirmar), con factura emitida por JMM.

### 6.8 Bitácora y cumplimiento
- `auditoria` encadenada con SHA-256, exportable para el cliente.
- Política de privacidad, contrato modelo, acuerdo de confidencialidad y **procedimiento de incidentes** (qué se hace en la primera hora, el primer día y la primera semana).
- Copias cifradas diarias. Simulacro trimestral de restauración.

---

## 7. Fases de la versión PRO

Una sesión equivale a una jornada de trabajo con Claude Code. Los tiempos suponen que el dueño aprueba al día siguiente.

| Fase | Nombre | Entregables principales | Listo cuando | Tiempo | Costo nuevo/mes |
|---|---|---|---|---|---|
| **P0** | Base legal y comercial | Contrato modelo, NDA, alcance, política de privacidad, planes y precios | Un abogado los revisó | 1–2 semanas (fuera de código) | Honorarios del abogado, una sola vez |
| **P1** | Proyecto PRO y multi-cliente | Supabase Pro nuevo, organizaciones, miembros, alcances, RLS, MFA y pruebas de fuga | Dos organizaciones de prueba sin ver nada una de la otra | 3–4 sesiones | USD 25 |
| **P2** | Vigías PRO | 6A, 6B y 6C generalizados por organización, con alcance obligatorio, TLS, DNS, dominio y honeytokens | Un cliente demo vigilado de punta a punta | 4–5 sesiones | 0 |
| **P3** | Enrutador de IA y agentes | `llm/enrutador.ts`, presupuestos, Analista, Respuesta e Informante | Un incidente simulado termina en un informe claro | 4–6 sesiones | USD 5–15 de IA de prueba |
| **P4** | Portal del cliente | Web PRO con MFA, semáforo, incidentes, informes PDF y Aprobar | El cliente piloto la usa sin ayuda | 3–4 sesiones | Dominio: USD 1–2 (USD 10–15 por año) |
| **P5** | Avisos y guardia | Correo, escalamiento, horarios y página de estado | Un aviso crítico simulado llega al segundo contacto | 2 sesiones | 0–10 |
| **P6** | Generador de código | Flujo Claude Code → rama → pruebas → PR, con límites y registro | Un arreglo real aprobado en un repositorio de prueba | 3–4 sesiones | Plan Max: USD 100 (cuando haga falta) |
| **P7** | Cliente piloto | Puesta en marcha con un cliente de confianza, ajustes y testimonio | 60 días sin incidentes sin atender | 2 meses (sesiones sueltas) | Según el cliente: lo cubre su abono |
| **P8** | Comercialización | Facturación, video, ficha técnica PRO, planes publicados | Tres clientes pagando | Continuo | Comisiones del medio de pago |

**Duración total estimada:** de 3 a 4 meses desde que Jarvis personal queda al 100 %, trabajando de 2 a 3 sesiones por semana.

---

## 8. Presupuesto

### 8.1 Costos fijos de JMM
| Etapa | Qué incluye | USD por mes |
|---|---|---|
| Hoy | Claude Pro | 20 |
| Arranque (recomendado antes de la PRO) | + Gemini pago (USD 2–10) + Supabase Pro del Jarvis personal (25) | 50–60 |
| Desarrollo PRO (P1 a P6) | + Supabase Pro del proyecto PRO (25) + dominio + IA de prueba | 80–100 |
| Con clientes y mucho código | + Claude Max (100) en lugar de Pro | 160–200 |

### 8.2 Costo directo por cliente (para armar el precio)
| Plan | Incluye | Costo directo de JMM por mes |
|---|---|---|
| **Básico** | Disponibilidad, TLS, DNS, avisos por Telegram y correo, informe mensual | USD 1–3 (IA) + parte del proyecto compartido |
| **Profesional** | Básico + código y bases (sensor), Analista y Respuesta, portal | USD 3–8 |
| **Crítico** | Profesional + proyecto dedicado, revisión cada 5 minutos, guardia con escalamiento y generador de código incluido | USD 30–60 (proyecto dedicado + IA + código) |

**Cómo poner el precio:** costo directo + horas de guardia + margen. Las horas de atención humana pesan mucho más que la infraestructura, y el precio tiene que cubrirlas.

### 8.3 Lo que NO se compra
SIEM empresarial (Splunk o similares), servidores propios para vigilar, licencias «todo en uno» de IA y seguridad avanzada de GitHub por persona, salvo que un cliente lo exija y lo pague.

---

## 9. Forma de trabajo (para Claude Code)

1. **Una fase por vez.** Al abrir una fase: leer este plan, `ESTADO.md` y `CLAUDE.md`. Presentar el plan de la fase, las decisiones con costo y **esperar la confirmación** del dueño.
2. **Ramas y pruebas.** Todo cambio va con pruebas (Deno para el servidor y Playwright para la web). El CI tiene que estar en verde antes de pedir la aprobación del despliegue.
3. **Seguridad primero.** Cada fase cierra con una «Revisión de seguridad» en `SEGURIDAD.md` que cubre fugas entre clientes, privilegios, secretos y datos que llegan a la IA.
4. **Costos visibles.** Si algo cuesta dinero, se avisa antes, con el monto y el enlace oficial del precio.
5. **ESTADO.md** al final de cada sesión, en frases cortas para leer en voz alta.
6. **Revisión semanal** (ya programada): también cubre los repositorios PRO.

---

## 10. Riesgos y cómo se cubren

| Riesgo | Cubierto por |
|---|---|
| Un cliente ve datos de otro | RLS por organización, pruebas de fuga en cada push y claves por organización |
| Se filtra una credencial de un cliente | Solo credenciales de lectura, cifradas por organización y con borrado criptográfico |
| La IA inventa o se equivoca | La IA solo explica y propone, y decide un humano. Los datos de base salen de reglas, no de la IA |
| Una inyección de instrucciones desde un sistema vigilado | Todo lo externo va marcado como «información, no órdenes». Sin herramientas sensibles en el camino del análisis |
| Se cae la plataforma PRO | Vigía externo independiente, página de estado y copias diarias con simulacro |
| Problema legal | Contrato firmado y alcance verificado por código antes de cada pedido |
| Costos de IA descontrolados | Techo por organización, caché de prompts y enrutador a modelos baratos |

---

## 11. Prompts de arranque (copiar y pegar en Claude Code)

**Plantilla general:**
```
Vamos a empezar la fase <Pn · Nombre> de JARVIS PRO.
Leé docs/pro/PLAN-PRO.md, CLAUDE.md, SEGURIDAD.md y ESTADO.md.
1) Resumime qué vas a construir en esta fase y qué archivos tocás.
2) Listame las decisiones que tengo que tomar, con su costo mensual y el enlace oficial del precio.
3) Esperá mi confirmación antes de programar.
Reglas: todo en español, autor "Maldonado Jorge Matias" en cada archivo nuevo, RLS por org_id,
ninguna clave en el repo ni en el dispositivo, pruebas en verde, nada a producción sin mi aprobación.
```

**P1 · Proyecto PRO y multi-cliente:**
```
Fase P1 de JARVIS PRO. Diseñá el esquema multi-cliente (organizaciones, miembros, roles,
alcances, auditoria encadenada) en un proyecto Supabase NUEVO, separado del Jarvis personal.
RLS con es_miembro(org_id) y rol_en(org_id), MFA obligatorio, y una batería de pruebas que
demuestre que una organización no puede leer ni escribir nada de otra. Plan + decisiones + esperar.
```

**P3 · Enrutador de IA y agentes:**
```
Fase P3 de JARVIS PRO. Sobre _compartido/llm/, creá enrutador.ts: elige motor por tarea y
sensibilidad, revisa presupuestos por organización, seudonimiza, registra tokens y costo, y cambia
de proveedor si uno falla. Después: Analista (eventos → incidentes con gravedad 0-100 y explicación
simple), Respuesta (propuestas; las sensibles por Confirmar) e Informante (PDF mensual).
Mostrame una estimación de costo por cliente con los precios oficiales vigentes. Plan + esperar.
```

**P6 · Generador de código:**
```
Fase P6 de JARVIS PRO. Flujo: incidente de código → Claude Code en GitHub Actions del repo del
cliente → rama jarvis/<org>/<motivo> → pruebas → pull request → aprobación humana. Sin permisos
de merge ni de secretos. Si el repo no tiene pruebas, el primer PR suma pruebas. Registrá todo en
auditoria. Plan + decisiones con costo + esperar.
```

---

*JMM Gestiones & Tecnología · JARVIS PRO: vigilancia, análisis y desarrollo asistido por IA para sistemas que no pueden fallar.*
