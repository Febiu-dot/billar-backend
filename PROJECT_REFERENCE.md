# PROMPT MAESTRO FEBIU — SISTEMA INTEGRAL DE GESTIÓN DE TORNEOS
## Última actualización: 30/11/2026 — v5.6

---

## REGLA OBLIGATORIA — LEER PRIMERO

**MODO EFICIENCIA:**
- No expliques tu razonamiento.
- No hagas resúmenes extensos.
- No repitas especificaciones ya definidas.
- No describas código que no fue modificado.
- Limita las respuestas a los cambios realizados.
- Si necesitas tomar una decisión técnica, hazla y continúa.
- Solo consulta si existe una ambigüedad que impida avanzar.

**NO SOY PROGRAMADOR.**

Necesito SIEMPRE:
- Archivos **completos** (nunca fragmentos)
- Instrucciones paso a paso ("qué hago yo")
- Links directos a GitHub para cada archivo
- Commits con mensaje claro
- Links de Railway y Vercel

**Reglas técnicas críticas:**
- ⚠️ `new Set<number>()` da error TS → usar `const s: Set<number> = new Set()`
- ⚠️ Railway NO ejecuta SQL directo de forma confiable → usar API o Railway Query con sentencias simples (no LIMIT en subqueries, no ROW_NUMBER en UPDATE)
- ⚠️ Railway: forzar **Redeploy manual** después de cada push si no redeploya solo
- ⚠️ Archivos siempre completos + link GitHub + commit
- ⚠️ Si hay error de Vercel → pedir el log completo antes de suponer
- ⚠️ Sin migraciones a menos que cambie el schema.prisma
- ⚠️ **Cambio de schema con columna nueva**: correr el `ALTER TABLE` en Railway ANTES de desplegar el código que la usa, o el servicio crashea al arrancar (seed).
- ⚠️ **GitHub**: antes de commitear, verificar con Ctrl+F que el cambio esté realmente en el archivo. La traducción automática del navegador corrompe el pegado.
- ⚠️ **Limpiar SOLO el ranking de un circuito sin borrar partidos/inscriptos**: `DELETE FROM "RankingEntry" WHERE "circuitId"=X` (Clasificados) y `DELETE FROM "RankingAcumulado" WHERE "tournamentId"=Y` (Ranking Final), por SQL, una sentencia por vez. El endpoint `DELETE /rankings/limpiar/:circuitId` NO sirve para esto porque ADEMÁS borra partidos, resultados e inscriptos (solo usarlo para descartar un circuito entero). El acumulado no tiene endpoint de borrado; se regenera con `POST /acumulado/calcular/:tournamentId`.
- ⚠️ **NUNCA** usar `POST /circuits/:id/reset` — borra todos los partidos sin recuperación
- ⚠️ Usar `DELETE /rankings/limpiar/:circuitId` para limpiar rankings
- ⚠️ Service Worker puede bloquear el login → Application → Borrar datos de sitios → Ctrl+Shift+R
- ⚠️ Para desasignar mesa de un partido: SQL directo `UPDATE "Match" SET "tableId"=NULL, "status"='pendiente' WHERE id=X`
- ⚠️ `acumulado.ts` es un directorio → siempre usar `rankingAcumulado.ts`
- ⚠️ **Panamericano = nacional deportivamente**: toda rama backend que filtre por tipo debe aceptar `tipo === 'nacional' || tipo === 'panamericano'` (aplica en `rankings.ts` → `recalcular-stats` y `GET /final`, y en `matches.ts` → `PUT /:id/result`). También en frontend: `RankingFinalPage.tsx` y `CrucesPage.tsx` detectan `esNac` con el mismo OR. Series del Panamericano usan prefijo `nac-serie-*`.
- ⚠️ **Slot sin resolver en serie** (placeholder "Per. SX-PY" con playerId null pese a estar finalizado): la propagación depende del orden de carga. Reparar con `POST /matches/trigger-reparar-series/:phaseId`.
- ⚠️ **configTorneo OBLIGATORIO en circuitos Nacional/Panamericano**: cada Circuit debe tener `configTorneo.tipo = 'nacional' | 'panamericano'`. Si está vacío, `getConfigTorneo` asume `'departamental'` y la generación de partidos arma el esquema departamental equivocado (Máster/Primera/Segunda/Clasif con cupos) en vez de series + bracket. Al replicar un Panamericano a categorías nuevas desde el Fixture, el `configTorneo` NO se copia → setearlo por SQL clonando el de Máxima: `'{"tipo":"panamericano","formato":"16","categoriaFederal":"<primera|segunda|tercera>","ruleSetSeries":1,"ruleSetCruces":2,"cantMaster":0,"cantPrimera":0,"cantSegunda":0,"cuposDesdeClasif":0}'`. `categoriaFederal` solo admite primera/segunda/tercera (para Juvenil/Femenino usar "tercera"; no afecta porque las reglas las fijan los ruleSet guardados y la paleta/subtítulo salen del nombre del circuito). RuleSet 1 = Series mejor de 3; RuleSet 2 = Cruces mejor de 5. Al generar, `config.ruleSetSeries ?? getRuleSetNacional(...)` → los valores guardados mandan.
- ⚠️ **Provisorios "Qualy" NO sincronizan al RankingEntry (ranking final Panamericano)**: el `RankingEntry` se crea al armar las series con los 16 slots iniciales (incluidos provisorios "Qualy", que son `Player` reales). Al sustituir un provisorio por el jugador real (o corregir un jugador) en los **partidos**, la fila del `RankingEntry` NO se actualiza sola → el ranking final (que para Panamericano se lee de `RankingEntry`) queda con playerId provisorios y 0 puntos, y el bracket sale mal. **FIX (04/07):** `recalcular-stats` (rankings.ts) ahora sincroniza automáticamente: reemplaza las filas cuyo jugador no jugó ninguna serie por los reales faltantes y borra los provisorios sobrantes. **Flujo correcto al cerrar series de una categoría (ORDEN CRÍTICO):** 1) `POST /api/matches/recalcular-puntos-series/:cid` → 2) `POST /api/rankings/recalcular-stats/:cid` (sincroniza + reordena) → 3) `POST /api/matches/regenerar-bracket/:cid`. El bracket SIEMPRE al final (si no, toma posiciones desordenadas). Disparar por consola del navegador: `fetch(url,{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('token')}}).then(r=>r.json()).then(console.log)`.
- ⚠️ **Carga de sets con varios jueces en paralelo**: el modal de resultado (`MatchesPage.tsx`) debe abrir SIEMPRE con el partido fresco del backend (`GET /matches/:id`, incluye `sets`), NO con el objeto de la lista renderizada. Con 2+ jueces, los sockets `match:updated` refrescan la lista y el objeto de lista queda stale → al guardar un set con `setNumber: index+1` sobre un array que arrancó vacío, se pisaba el set anterior. `handleSaveSet` re-sincroniza `sets`/`resultModal` desde la respuesta de `PUT /:id/set` (que devuelve el match completo). El set siempre se persiste bien en la base; el bug era de recarga en el modal. Fix 01/07, BUILD_TAG `matches-2026-07-01-set-fresh-fetch`.
- ⚠️ **Carga de ranking por Excel + DNI duplicado**: la carga hace `findFirst` por DNI. Si dos jugadores en `Player` comparten DNI (o dos filas del Excel tienen el mismo DNI), ambas filas resuelven al MISMO player → el `upsert` solo actualiza, no crea inscripto nuevo → quedan menos `CircuitPlayer` que filas (reporta "N cargados" pero hay N-1 inscriptos; aparece 1 LIBRE al generar partidos). Diagnóstico: buscar qué `position` falta en `RankingEntry`. Solución: corregir el DNI duplicado en `Player` y recargar.
- ⚠️ **Ranking de los clasificados de Segunda (1° y 2° de serie) — UN SOLO CRITERIO**: se calcula únicamente en `src/services/rankingSerie.ts` (`calcularRankingSeries` + `ordenarFilasRanking`): puntos (1° = 8, 2° = 6) → diferencia de sets → promedio de tantos; primero todos los 1° (puestos 1…N/2) y después todos los 2°. Lo usan la publicación `ranking-segunda` (`publicaciones.ts`), el relleno automático de Primera (`rellenarSlotsPrimera` en `matches.ts`) y `POST /matches/reordenar-primera/:circuitId`. NO volver a ordenar por otro lado. Si cambia el criterio, tocar solo ese archivo. Un empate total en los 3 criterios se avisa y se define a mano.
- ⚠️ **RANKING DEL CIRCUITO — UN SOLO CÁLCULO (30/11/2026)**: el menú «Ranking del circuito» (`GET /rankings/final`), la publicación «Ranking del Circuito» con sus partes y categorías (`GET /publicaciones/:id/ranking*`) y el botón «Guardar ranking» (`POST /rankings/guardar-final`) usan TODOS `services/rankingCircuito.ts` (`rankingCircuito`, `compararFilasCircuito`). Regla de la federación: el ranking que se ve en pantalla, el publicado y cualquier planilla tienen que ser EXACTAMENTE iguales en todos los torneos. NUNCA volver a calcular el ranking de un circuito en otro lado. Departamental (incluye formato nacional 2026-27): en vivo desde los partidos (puntos/sets/tantos de `puntosCircuito.ts`), orden puntos → dif. de sets → promedio de tantos → puesto inicial. Nacional/Panamericano viejo: `RankingEntry` por `position`. Control de solo lectura: `GET /rankings/consistencia` (por circuito activo, diferencias entre lo calculado y lo guardado en `RankingEntry`; debe dar 0).
- ⚠️ **Ganadores de la reducción → Segunda (departamentales, esquema con directos)**: el ganador del cruce `n` ocupa el cupo `Clasificado Clasif. #(cupos − n + 1)` (orden INVERSO: cruce 1 → último cupo, último cruce → primer cupo de reducción). Es lo que publica la reducción ("CRUCE n (CLASIFICADO x)") y lo que usan los delegados. Implementado en `rellenarSlotSegunda` (`matches.ts`). Corregido el 17/11/2026 (antes era `directos + n`). La migración `migraciones/reduccionSegunda.ts` intercambió los pares ya mal ubicados del Circuito 2 de Canelones Este (solo partidos sin jugar). El Circuito 1 (id 37) se jugó con el orden viejo y no se tocó.
- ⚠️ **Cruces de Primera ya armados con orden equivocado**: `POST /matches/reordenar-primera/:circuitId` (admin; sin `?aplicar=true` solo muestra el plan, con `?aplicar=true` aplica). Se usa desde el botón "🔧 Ver cómo quedarían los cruces de Primera" en Publicaciones → Ranking de Segunda (muestra tabla, luego "Aplicar"). Se niega a tocar nada si no terminaron las series de Segunda, si los jugadores en los cruces no son exactamente los clasificados, o si algún cruce a cambiar ya tiene resultado / no está `pendiente`/`asignado`. Solo mueve jugadores (no cambia mesa, hora ni serieId).
- ⚠️ **Series con P3/P4/P5 generados con jugadores equivocados**: `generarSiguientePartidoSerie` crea P3/P4/P5 una sola vez y NO los actualiza si después se corrige el resultado de P1/P2. Para repararlo: `POST /matches/reparar-serie/:matchId` (admin; sin flags solo muestra el plan; `aplicar=true` lo aplica; `descartarResultado=true` borra el resultado del partido mal armado; `conservarResultado=true` cambia solo el jugador y conserva sets, re-mapeando ganador/W.O. por lado; son excluyentes). Devuelve 409 si ya existe P5. Se corre desde la consola del navegador con el token del admin. Desde 12/10 la corrección es AUTOMÁTICA: al editar el ganador de un partido finalizado de una serie, `repropagarSerie` actualiza P3/P4/P5 si aún no se jugaron (pendiente/asignado, sin sets ni resultado); si ya se jugaron devuelve `avisos[]` y se usa `reparar-serie`.

---

## INFRAESTRUCTURA

| Componente | Tecnología | URL / Repo |
|---|---|---|
| **Backend** | TypeScript + Prisma + Express | https://github.com/Febiu-dot/billar-backend |
| **Frontend** | React + TypeScript + Vite + Tailwind | https://github.com/Febiu-dot/billar-frontend |
| **Base de Datos** | PostgreSQL | Railway (internal) |
| **Deploy Backend** | Railway | https://railway.app/dashboard |
| **Deploy Frontend** | Vercel | https://vercel.com/dashboard |
| **App pública** | — | https://billar-frontend-blue.vercel.app |
| **Admin URL** | — | https://billar-frontend-blue.vercel.app/admin |

**Backend URL:** `https://web-production-5d9da.up.railway.app`

---

## IDs IMPORTANTES EN DB

| Dato | ID |
|---|---|
| Jugador LIBRE | id=429, dni=FEBIU000 |
| Torneo Nacional de Primera | tournamentId=19 |
| C1 Nacional de Primera | circuitId=29 |
| C2 Nacional de Primera | circuitId=27 |
| Fase Series C1 | phaseId=82 (type=clasificatorio) |
| Fase Cruces C1 | phaseId=81 (type=master) |
| Fase Series C2 | phaseId=75 (type=clasificatorio) |
| Torneo Panamericano de Primera | tournamentId=21 |
| C1 Panamericano de Primera | circuitId=31, phaseId=84 |
| Willy Billar Club | venueId=25, tableIds 60–65 |
| RuleSet Series 5×60 (nacional primera) | id=2 |
| Dep. Canelones Este | tournamentId=27, circuito 37 (fases: clasificatorio 103, segunda 104, primera 105, master 106) |
| Dep. Canelones Oeste | tournamentId=28 (sin circuitos aún) |
| Dep. Montevideo 26-27 | tournamentId=30, circuito 39 (fases 111–114) |

---

## ESTRUCTURA DE RUTAS BACKEND (`src/routes/`)

| Archivo | Ruta base | Descripción |
|---|---|---|
| `auth.ts` | `/api/auth` | Login (case-insensitive, trim) |
| `tournaments.ts` | `/api/tournaments` | Torneos + circuitos + fases (cascade delete) |
| `circuits.ts` | `/api/circuits` | Circuitos, jugadores, ranking, generate, reset |
| `matches.ts` | `/api/matches` | Partidos, resultados, propagación, edición |
| `players.ts` | `/api/players` | Jugadores (incluye campo `pais`) |
| `users.ts` | `/api/users` | Jueces admin |
| `venues.ts` | `/api/venues` | Sedes y mesas |
| `rankings.ts` | `/api/rankings` | Rankings por circuito |
| `publicaciones.ts` | `/api/publicaciones` | Publicaciones gráficas |
| `rankingAcumulado.ts` | `/api/acumulado` | Ranking acumulado entre circuitos |

**Servicios (`src/services/`):** `rankingCircuito.ts` — cálculo único del ranking del circuito (menú, publicación y «Guardar ranking»); `puntosCircuito.ts` — puntos, sets y tantos por resultados y por espera; `rankingSerie.ts` — cálculo único del ranking de clasificados de series (ver REGLAS CRÍTICAS); `reportService.ts`, `socketService.ts`, `prisma.ts`.

---

## ESTRUCTURA DE PÁGINAS FRONTEND (`src/pages/`)

| Archivo | Ruta | Descripción |
|---|---|---|
| `LoginPage.tsx` | `/login` | Login |
| `AdminDashboard.tsx` | `/admin` | Panel principal |
| `FixturePage.tsx` | `/admin/fixture` | Gestión torneos/circuitos/fases/partidos · auto-expande circuito activo |
| `MatchesPage.tsx` | `/admin/partidos` | Partidos con filtro, carga y edición de resultados |
| `PlayersPage.tsx` | `/admin/jugadores` | Gestión de jugadores · columna y selector País |
| `RankingFinalPage.tsx` | `/admin/ranking-final` | Ranking del circuito · botón 🔄 Aplicar Criterio Oficial · en Panamericano: columna País (apócope) en vez de Club y sin columna Categoría |
| `PublicPage.tsx` | `/publico` | Vista pública: partidos en curso, próximos, resultados del día (con selector de fecha) y Publicaciones del torneo (SIN mesas desde 14/10) |
| `CrucesPage.tsx` | `/admin/cruces` | Asignación de mesa/fecha a cruces (reducción/primera/master/bracket) · reconoce nacional + panamericano |
| `ConfigTorneoPage.tsx` | `/admin/config-torneo` | Configurar tipo (Departamental/Nacional/Panamericano) |
| `AdminPublicacionesPage.tsx` | `/admin/publicaciones` | Publicaciones gráficas + export PNG |
| `UsersPage.tsx` | `/admin/usuarios` | Gestión de jueces |
| `JudgePage.tsx` | `/juez` | Panel juez (carga resultados) |

---

## SCHEMA PRISMA — MODELOS CLAVE

- **Player**: id, firstName, lastName, dni (unique), categoryId, club, **pais (String? @default("Uruguay"))**, departamentoId, active
- **Category**: name (enum: master | primera | segunda | tercera)
- **Tournament**: id, name, year, active, departamentoId, circuits[]
- **Circuit**: id, name, tournamentId, order, startDate, endDate, **configTorneo (Json)**, phases[]
- **CircuitPlayer**: circuitId, playerId — `@@unique([circuitId, playerId])`
- **Phase**: id, name, type (enum: clasificatorio | segunda | primera | master), circuitId, order
- **Match**: id, phaseId, playerAId, playerBId, slotA, slotB, tableId, ruleSetId, status, round, serieId, scheduledAt, result, sets[]
- **MatchResult**: matchId (unique), setsA, setsB, pointsA, pointsB, winnerId, isWO, woPlayerId
- **RankingEntry**: playerId, circuitId, points, matchesPlayed, matchesWon, setsWon, setsLost, pointsFor, pointsAgainst, position — `@@unique([playerId, circuitId])`
- **RankingAcumulado**: playerId, tournamentId, position, points, setsWon, setsLost, pointsFor, pointsAgainst, matchesPlayed, matchesWon, lastCircuitOrder, circuitosIncluidos — `@@unique([playerId, tournamentId])`
- **RuleSet**: id, name, bestOf, setsToWin, pointsPerSet, woSets…
- **Table**: id, number, venueId, status (libre | ocupada | fuera_de_servicio)

---

## CAMPO PAÍS (Player.pais)

- Tipo: `String? @default("Uruguay")` — opcional, adicional al departamento.
- SQL aplicado: `ALTER TABLE "Player" ADD COLUMN "pais" TEXT DEFAULT 'Uruguay';`
- Backend `players.ts`: lee/escribe `pais` en POST, PUT y bulk.
- Frontend `PlayersPage.tsx`: columna "Pais" en tabla + selector en formulario.
- Lista de países: Uruguay, Argentina, Brasil, Paraguay, Chile, Bolivia, Peru, Colombia, Ecuador, Venezuela, Mexico, Espana, Otro.
- Tipo frontend `Player` con `pais?: string`.
- **Relevante para Panamericano:** el campo `pais` se usa para mostrar apócope (URU/ARG/BRA) en publicaciones.

---

## FORMATO NACIONAL / PANAMERICANO

### Etapa de Series (Clasificatorio)
- 32 jugadores → 8 series × 4 jugadores, armado por espejo
- **5 partidos por serie:** P1(AvB) · P2(CvD) · P3(G1vG2)=1° · P4(P1vP2)=4° · P5(P3vG4)=2°/3°
- Total: **40 partidos**
- Puntuación: **1°=8 · 2°=6 · 3°=4 · 4°=2**
- Clasifican los primeros **16** del ranking a Cruces

### Formato 16 (Panamericano)
- 16 jugadores → 4 series × 4 jugadores → bracket de 8
- Total: **27 partidos** (20 series + 7 bracket)
- Bracket arranca en cuartos: cua-1=#1v8, cua-2=#4v5, cua-3=#3v6, cua-4=#2v7

### Etapa de Cruces (Bracket Master)
- serieIds: `nac-oct-1..8`, `nac-cua-1..4`, `nac-semi-1..2`, `nac-final`
- Puntuación cruces Nacional/Panamericano: ganador **3** / perdedor **1** · Final: ganador **5** / perdedor **2**
- Puntuación cruces Departamental (Primera/Master): ganador **5** / perdedor **1** · Final Master: ganador **7** / perdedor **2** (ver REGLA DE PUNTOS DEPARTAMENTAL abajo: incluye puntos por espera)
- ⚠️ Implementado en `matches.ts` → `asignarPuntosCruce`, condicional por flag `esNacional` de `getCircuitInfo`. NO usar valores planos: el cálculo distingue por tipo de torneo.

---

## CRITERIO DE DESEMPATE (CRITERIO OFICIAL FEBIU)

1. **Puntos**
2. **Diferencia de sets** = setsWon − setsLost
3. **Promedio de tantos** = pointsFor / pointsAgainst

---

## PUBLICACIONES

### Detección de tipo en frontend (AdminPublicacionesPage.tsx)
```typescript
// Detecta si el circuito es de tipo nacional O panamericano
const esNac = /nacional/i.test(circ?.torneoNombre ?? '') || /panamericano/i.test(circ?.torneoNombre ?? '');
```

### Publicaciones nacionales/panamericanas
| Valor | Label |
|---|---|
| `inicial-nacional` | 📋 Inicial (fixture sin resultados) |
| `series-nacional` | 🎱 Series Nacional (con resultados) |
| `ranking` | 🏅 Ranking del Circuito |
| `cruces-nacional` | ⚔️ Cruces Nacional |
| `bracket-nacional` | 🏟 Bracket Nacional |
| `ranking-acumulado-nacional` | 🏆 Ranking Final |

**Departamentales:** además de series/reducción/cruces existe `ranking-segunda` (📋 Ranking de Segunda (1° y 2° → cruces)): ranking 1–24 de los clasificados de Segunda; con ese tipo seleccionado el admin tiene el botón de corregir cruces de Primera.

### Panamericano — apócope de país
- El backend `publicaciones.ts` detecta `esPanamericano` leyendo `circuit.configTorneo.tipo === 'panamericano'`
- Envía `esPanamericano: true/false` en el response
- El frontend `AdminPublicacionesPage.tsx` usa `badgeJugador()` en `mkRow`:
  - Si `data.esPanamericano` → muestra `apocPaisFE(jugador.pais)` (URU/ARG/BRA/etc.)
  - Si no → muestra `jugador.club` (comportamiento original)
- Dict de apócopes: Uruguay→URU, Argentina→ARG, Brasil→BRA, Paraguay→PAR, Chile→CHI, Bolivia→BOL, Peru→PER, Colombia→COL, Venezuela→VEN, Ecuador→ECU
- **Tabla Ranking del Circuito** (`RankingFinalPage.tsx`): en Panamericano muestra País (apócope, mismo dict) en vez de Club y oculta la columna Categoría (la categoría la define el torneo: Máxima/Segunda/Juvenil/etc., cada uno circuito separado). El backend `GET /rankings/final` envía `pais` por jugador.

### Panamericano — subtítulo, formato y ajustes de export PNG (27/06)
- **Subtítulo**: en el texto de fase de series/inicial, "TORNEO PANAMERICANO" se reemplaza por la categoría. Categoría Máxima → "CATEGORÍA MÁXIMA". (Sigue FIJO aquí; **pendiente** hacerlo dinámico como el del bracket. El **Bracket** ya tiene subtítulo dinámico — ver sección Bracket Final.)
- **Formato (backend publicaciones.ts)**: en rama series-nacional/inicial-nacional → `formato: esPanamericano ? '5 sets de 60 tantos' : '3 sets de 60 tantos'`. El chip muestra "PARTIDAS A 5 SETS DE 60 TANTOS".
- **Logo CPB**: constante `LOGO_CPB_B64` (base64) en header Panamericano. Banderas: `FLAG_URU_B64 / FLAG_ARG_B64 / FLAG_BRA_B64` (data:image/png;base64) junto al badge de país.
- **Ajustes export PNG (html-to-image)** en AdminPublicacionesPage.tsx — claves para que no se corten textos:
  - Chip formato: `minWidth:340` + `textAlign:'center'` + `boxSizing:'border-box'`, fontSize 13, letterSpacing 0.08em. **El ancho fijo es lo que evita el desborde** (inline-block solo no alcanza con html-to-image).
  - Chip SERIE: padding `'4px 28px 4px 18px'`, fontSize 16, letterSpacing 0.04em (el letterSpacing alto empuja el último carácter fuera del padding → mantener bajo + padding derecho extra).
  - Label partidos: "PARTIDO 1/2" con `whiteSpace:'nowrap'` y `flexShrink:0` (una sola línea).

### Bracket Final (bracket-nacional) — diseño (28/06)
- Renderiza `PlantillaBracketNacional` en `AdminPublicacionesPage.tsx`. Soporta bracket de 8 (`data.tamano === 8`, desde cuartos) y de 16 (con octavos).
- **Header (condicionado a `data.esPanamericano`)**: `.bk-headlogos` con `<img .bk-hl>`. **Panamericano** → FEBIU (`LOGO_FEBIU_B64`) + CPB (`LOGO_CPB_B64`), kicker "Confederación Panamericana de Billar {temporada}", `.bk-h1` "Torneo Panamericano". **Nacional/departamental** → SOLO logo FEBIU, kicker "FEBIU · Temporada {temporada}", `.bk-h1` = `{data.torneo}` (nombre real). El `.bk-subtitle` es dinámico en ambos (ver abajo). **OJO:** estos textos/logos NO deben hardcodearse; el bracket es plantilla compartida nacional+panamericano (un hardcodeo previo metió "Confederación Panamericana" en el Nacional — ya corregido).
- **Subtítulo dinámico**: el `.bk-subtitle` muestra **"Bracket Final · Categoría X"**. La categoría se deriva concatenando `data.torneo` + `data.circuito`, normalizado sin acentos (`.normalize('NFD').replace(/[\u0300-\u036f]/g,'')`), y matcheando: master/maxima→Máxima, femenin→Femenino, juvenil→Juvenil, segunda→Segunda, tercera→Tercera, primera→Primera; sin match → "Bracket Final" pelado. **NO usar `categoriaFederal`** (solo distingue primera/segunda/tercera, Máster cae en primera). Si una categoría nueva no aparece, revisar que su nombre de torneo o circuito contenga la palabra clave.
- **Banderas de país en casillas**: cuando `data.esPanamericano`, cada `Seat` muestra `banderaPaisG(pais)` antes del nombre (helper local `getPais(m, side)` lee `playerA.pais`/`playerB.pais`). El **Campeón** también lleva bandera (`camp.pais`). En nacional/departamental no se muestra. CSS export-safe con tamaño FIJO: `.bk-flag` 20×14px, `.bk-flag-champ` 22×15px, `object-fit:cover`, `border-radius:2px`; `.bk-champ-name` es `inline-flex`.
- **Sin logo central** (se quitó `.bk-logo-halo` del centro) y **sin footer** (`.bk-foot` eliminado).
- **Stage / franjas blancas**: el contenedor de export del bracket es 1440px (fondo blanco). El `.bk-stage` (fondo oscuro) llena **1440px** (`width:'100%', maxWidth:1440, margin:'0 auto'`) para que no queden franjas blancas a los lados; el contenido interno (`.bk-header` y `.bk-bracket`) se centra a **1180px** (`max-width:1180px; margin:auto`) para conservar densidad. Padding `20px 28px 22px`, bracket `min-height:300px`, `.bk-col gap:14px`.
- Paleta navy/petróleo/dorado/cian con glassmorphism; conectores SVG dibujados en `useEffect` (`#bk-wires`), recalculados en runtime con `getBoundingClientRect()` → reconectan al cambiar el ancho. La lógica/estructura del bracket NO depende del diseño.


**Elección de paleta por categoría (TODAS las publicaciones).** La paleta (`getCatV2(...)` para V2 premium y `getColoresCategoria(...)` para el tema del ranking) se elige con el helper `catPaletaFE(data)`, NO con `data.categoriaFederal` directo. `catPaletaFE` deriva la categoría real de `data.torneo` + `data.circuito` sin acentos (mismo patrón que el subtítulo del bracket): `master|maxima|primera` → `'primera'` (navy/gold), `segunda` → segunda, `tercera` → tercera; fallback a `categoriaFederal` del backend y, si nada, `'primera'`. Motivo: el backend `categoriaFederal()` mete Máster/Máxima en primera o tercera por defecto, por lo que el Panamericano Categoría Máxima salía verde. Con `catPaletaFE`, Máxima rinde navy/gold como los nacionales de Primera.

| Categoría | bg | accent |
|---|---|---|
| primera (incl. máster/máxima) | 🔵 navy/gold | #0a223f / #f4c430 |
| segunda | 🍷 bordeaux/gold | #6B2737 / #D4AF37 |
| tercera | 🟢 verde/gold | #0a2f1a / #f4c430 |
| femenino (PENDIENTE) | 🍷 borgoña/gold | #7A1F3D / #D4AF37 |
| juvenil | fallback navy/gold | #0a223f / #f4c430 |

Segunda bordeaux `#6B2737`+dorado `#D4AF37` está en los 4 mapas de paleta de `AdminPublicacionesPage.tsx` (`TEMAS`, `COLORES_CATEGORIA`, `COLORES_CATEGORIA_V2`, `SECCION_COLORES`/`getCatColor`). Permanente para cualquier torneo de Segunda.

**Subtítulo de publicaciones series/inicial (RESUELTO 28/06 noche 2):** ya NO es fijo "CATEGORÍA MÁXIMA". El helper `catSubtitulo` en `PubHeader` deriva de torneo+circuito sin acentos (master/maxima→MÁXIMA, femenin→FEMENINO, juvenil→JUVENIL, segunda→SEGUNDA, tercera→TERCERA, primera→PRIMERA).

### Tipos de fase (enum PhaseType) — el TIPO es la ETAPA, no la categoría
- Enum DB: `clasificatorio | segunda | primera | master`. **NO existe "tercera" y no hace falta.**
- `clasificatorio` = etapa de **series**. `master` = etapa de **bracket / eliminación directa**.
- Toda categoría del Panamericano (incl. Tercera) usa `clasificatorio` (series) + `master` (bracket). El nombre de la fase es libre (campo NOMBRE); "master" es solo el tipo interno, no se muestra al público. Renombrar el enum se descartó (atraviesa back+front + migración).

### Vista Pública `/publico` (PublicPage.tsx) — selector de torneo
- **Selector de torneo** arriba: lista torneos `active === true` con ≥1 partido cargado. Deriva de `allMatches` (todos los partidos, sin importar estado), filtrando `tournament.active === true`, **sin depender del nombre**. Sin opción "Todos". (Si queda vacío tras asignar partidos → revisar que `GET /matches` popule `phase.circuit.tournament` en el include.)
- Las **3 columnas** (Partidos en Curso / Próximos / Últimos Resultados) se filtran por `tournament.id` elegido. Vacías hasta elegir.
- **Apócope de país** al lado del nombre solo si el torneo elegido es Panamericano (`/panamericano/i`). Helpers `matchEsPana`, `nombrePublico`, dict `PAIS_APOCOPE`.
- Sección **"Series y Rankings por Torneo"** (ex "Torneo Nacional"): su dropdown filtra solo torneos `active === true` (`SeccionNacional`, suma `t.active === true` al regex).
- Control de qué ve el público = flag `Tournament.active`. Los selectores de torneo filtran por `active === true` en: Vista Pública (`/publico`), sección Series/Rankings, Fixture público, y **también los selectores del admin** `FixturePage` (`/admin/fixture`) y `MatchesPage` (`/admin/partidos`) desde 01/07 — para no ver torneos finalizados mientras se trabaja. Torneos viejos → marcar `active = false` (NO se borran; reaparecen con `UPDATE Tournament SET active = true`). Actualmente inactivos a propósito: Nacionales finalizados, Juvenil (torneo 24), Femenino (torneo 25).
- Backend no requirió cambios: `GET /matches?tournamentId=` y `phase.circuit.tournament` (con `active`) ya existían; `GET /publicaciones/circuitos` ya devuelve `active`.

### Entrada del público + PWA (instalación directa a `/publico`, sin login)
- **`public/manifest.json`**: `start_url` y `scope` = `/publico` (+ `"id": "/publico"`). La PWA instalada abre directo en la Vista Pública, nunca en login. Shortcut "Ver Torneo" → `/publico`; el de "Panel Juez" se quitó (queda fuera del scope).
- **`public/sw.js`**: `CACHE_NAME = febiu-billar-v3` (bumpear en cada cambio que deba invalidar caché). Precachea `/publico`. Registro inline en `index.html`, scope `/`, header `Service-Worker-Allowed:/` en `vercel.json`.
- **`src/App.tsx`**: raíz `/` redirige por rol (admin→`/admin`, juez→`/juez`, sin sesión→`/publico`); ya NO pasa por `ProtectedRoute`. Rutas admin/juez siguen protegidas. `/login` solo para admin/juez.
- **Link/QR público:** `billar-frontend-blue.vercel.app/publico`. Reinstalar limpio: desinstalar PWA vieja → cerrar navegador → reabrir `/publico` → instalar.
- **Mesas (RESUELTO 30/06 + refinado 01/07):** "Estado de Mesas" de `/publico` muestra tarjetas por mesa filtradas por el torneo elegido (deriva de `allMatches`, no de venueId fijo), con jugadores/categoría/marcador en vivo dentro de la tarjeta. Las tarjetas NO son clickeables y NO hay modal de mesa (se removió: mostraba historial residual de Nacionales por serieId). PUBLIC_BUILD `pub-public-2026-07-05-sala-fecha-publica`.

### Publicaciones Panamericano — título/subtítulo independientes del nombre del torneo
- **Título** grande fijo en Panamericano: `'TORNEO PANAMERICANO'` (`data.esPanamericano ? 'TORNEO PANAMERICANO' : data.torneo`, en `PubHeader` moderno+departamental y en bracket `bk-h1`). NO usa el nombre real del torneo.
- **Subtítulo**: `faseMostrar` toma el prefijo antes del "—" de `data.fase` ("FIXTURE INICIAL — <torneo>") y le pega `catSubtitulo` → "FIXTURE INICIAL — CATEGORÍA MÁXIMA" sin residuos.
- Categoría se detecta de `norm(data.torneo)+norm(data.circuito)` (prioridad master/maxima, luego femenin/juvenil/segunda/tercera/primera). **El nombre del CIRCUITO debe llevar la palabra de categoría.**
- Implicancia: el admin nombra los torneos como quiera para distinguirlos en el Fixture sin afectar la publicación.

### configTorneo de circuitos — esquema de generación
- `getConfigTorneo` default `tipo:'departamental'`. `esNacional(config)` = `tipo === 'nacional' || 'panamericano'`. Solo si es nacional/pana se arma series clasificatorias + bracket; si no, esquema departamental.
- Al replicar un Panamericano a categorías nuevas, el `configTorneo` queda VACÍO → hay que setearlo por SQL (ver REGLAS CRÍTICAS). Sin esto la "Vista previa" muestra el esquema departamental y los partidos van a fase `master` en vez de `clasificatorio`.

---

## ENDPOINTS CLAVE

- `PUT /matches/:id/result` — cargar/editar resultado. Si ya era finalizado, recalcula stats desde cero.
- `PUT /matches/:id/jugador` — sustituye un jugador en un partido SIN tocar mesa, hora, fase ni serie. Body `{ lado: 'A'|'B', playerId }`. Pone `playerAId`/`playerBId` y limpia el `slotA`/`slotB`. Con `playerId` null vuelve a vaciar el lugar (opcional `slotLabel` para reponer el texto). Sirve para reemplazar provisorios "Qualy" por el jugador real una vez clasificado, sin perder la asignación de mesa/horario. Solo admin.
- `PUT /matches/:id/desasignar` — anula la asignación de mesa: deja el partido `pendiente` con `tableId` null y libera la mesa (a `libre`) solo si no quedó otro partido `asignado`/`en_juego` en ella. 409 si el partido está `en_juego`/`finalizado`. No borra el partido. Botón "Quitar mesa" en `/admin/partidos`. admin/juez_sede.
- `POST /matches/regenerar-bracket/:circuitId` — genera bracket espejo desde RankingEntry
- `POST /matches/trigger-reparar-series/:phaseId` — repara slots de series nacionales/panamericanas (P5.slotA=perdedor P3, P5.slotB=ganador P4) sin depender del orden de carga
- `POST /matches/reordenar-primera/:circuitId` — reubica a los clasificados de Segunda en los cruces de Primera (`primera-cruce-N`) según el ranking oficial. Sin `?aplicar=true` devuelve solo el plan `[{puesto, cruceNumero, rival, actual, oficial}]`; con `?aplicar=true` lo aplica en transacción. Solo admin. Guardas de seguridad: ver REGLAS CRÍTICAS.
- `POST /matches/reparar-serie/:matchId` — corrige P3/P4 mal generados en una serie (`clasif-serie-N`/`segunda-serie-N`). Sin flags devuelve `{texto[], plan}`; `?aplicar=true` aplica; `descartarResultado` / `conservarResultado` (excluyentes) deciden qué pasa con el resultado ya cargado. 409 si ya existe P5. Solo admin.
- `GET /publicaciones/:circuitId/ranking-segunda` — ranking de los 1° y 2° de las series de Segunda (`tipo: 'ranking-clasif'`, `destino` = `1ROS DE SERIE` / `2DOS DE SERIE`); marca parcial si faltan series y avisa empates totales.
- `GET /rankings/final?circuitId=X` — ranking del circuito del menú. Sale de `services/rankingCircuito.ts` (igual que la publicación). Departamental (incluye formato nacional 2026-27): en vivo desde los partidos; nacional/panamericano viejo: `RankingEntry` por `position` (incluye `pais`).
- `GET /rankings/consistencia` — (público, solo lectura) por cada circuito de torneos activos compara el ranking calculado con lo guardado en `RankingEntry`; tiene que dar `diferencias: 0` en todos.
- `POST /rankings/guardar-final/:circuitId` — (admin) guarda en `RankingEntry` exactamente el ranking que se ve (departamental vía `rankingCircuito`).
- `POST /rankings/recalcular-stats/:circuitId` — recalcula stats (filtra `nac-serie-*` para nacionales)
- `DELETE /rankings/limpiar/:circuitId` — limpia rankings (**usar en vez de /reset**)
- `GET /acumulado/:tournamentId` — ranking acumulado
- `GET /publicaciones/:circuitId/:tipoFase` — datos para publicación

---

## NOTAS TÉCNICAS

1. **TypeScript Sets**: siempre `const s: Set<number> = new Set()`.
1b. **Backend TypeScript (tsconfig strict: true)**: el repo está en **0 errores de TS** desde 30/06/2026. Antes había 77 TS7006. Para evitar reintroducirlos: siempre anotar parámetros de callbacks con tipo explícito (`.map((p: any) => ...)`, `.find((m: any) => ...)`, etc.) en vez de dejar el parámetro sin tipo.
2. **Railway SQL**: una sentencia a la vez. No LIMIT en subqueries de UPDATE.
3. **Vercel bundle viejo**: si un cambio no se ve, modificar algo real para cambiar el hash del chunk. Verificar con `data-build` en el DOM. La constante `BUILD_TAG` (en AdminPublicacionesPage.tsx) sirve justamente para esto: cambiarla fuerza chunk hash nuevo. Valor actual: `pub-2026-10-10-corregir-primera-tabla`. `PublicPage.tsx` usa `// PUBLIC_BUILD = ...` (actual `pub-public-2026-07-05-sala-fecha-publica`); `FixturePage.tsx` usa `fixture-2026-07-01-solo-activos` y `MatchesPage.tsx` `matches-2026-07-01-set-fresh-fetch`. El SW (`sw.js`) tiene su propio `CACHE_NAME` (actual `febiu-billar-v3`): bumpearlo invalida la caché del Service Worker.
4. **Service Worker**: si el login se cuelga → Application → Borrar datos de sitios → Ctrl+Shift+R.
5. **Mesas**: el backend NO actualiza `Table.status` automáticamente.
6. **recalcular-stats para nacionales**: filtra `serieId: { startsWith: 'nac-serie-' }`.
7. **Export PNG**: usa `html-to-image` (CDN v1.11.11). Emojis de bandera pueden fallar. Imágenes en `/public` con `crossOrigin="anonymous"`.
8. **Formato del chip de publicación** (tabla inicial/series): se construye en `publicaciones.ts` desde el `RuleSet` apuntado por `config.ruleSetSeries` del circuito → `${bestOf} sets de ${pointsPerSet} tantos`. NO está hardcodeado por tipo de torneo. Si una categoría muestra un nº de sets inesperado, el dato a corregir es el `ruleSetSeries`/RuleSet de su config, no el código. El frontend muestra `data.formato` tal cual (no tiene texto fijo).

---

## ESTRUCTURA configTorneo (campo JSON en Circuit)

**Nacional:**
```json
{ "tipo": "nacional", "categoriaFederal": "primera", "ruleSetSeries": 2, "ruleSetCruces": 2 }
```

**Panamericano:**
```json
{ "tipo": "panamericano", "categoriaFederal": "primera", "formato": "16", "ruleSetSeries": 2, "ruleSetCruces": 2 }
```

**Departamental:**
```json
{ "tipo": "departamental", "cantMaster": 8, "cantPrimera": 24, "cantSegunda": 32, "cuposDesdeClasif": 16 }
```

---

*Sistema FEBIU v5.1 — Federación de Billar del Uruguay*
*Actualizado 04/07/2026 — Provisorios "Qualy" no sincronizaban al RankingEntry al sustituirlos en los partidos → ranking final y bracket mal (reparado en Tercera circuit 33). FIX DE FONDO: recalcular-stats (rankings.ts) ahora sincroniza el RankingEntry con los jugadores reales de las series. Flujo al cerrar series (ORDEN CRÍTICO): recalcular-puntos-series → recalcular-stats → regenerar-bracket. FIX hora/mesa en publicación de cruces (PlantillaCrucesNacional, BUILD_TAG pub-2026-07-05-sala-fecha-publica). Pendiente: automatizar hora del bracket desde scheduledAt.*
*Actualizado 01/07/2026 — (1) Fix crítico carga de sets con 2 jueces en paralelo: el modal abría con match stale de la lista y pisaba el set anterior; openResultModal ahora trae el partido fresco por GET /matches/:id y handleSaveSet re-sincroniza desde la respuesta del backend (BUILD_TAG matches-2026-07-01-set-fresh-fetch; pendiente verificar en torneo de prueba). (2) Vista de mesas de /publico sin frase de "tocar detalle", tarjetas no clickeables, modal de mesa removido (PUBLIC_BUILD pub-public-2026-07-05-sala-fecha-publica). (3) Selectores de torneo del admin (Fixture y Partidos) filtran solo torneos active=true.*
*Actualizado 29/06/2026 (noche tardía) — configTorneo OBLIGATORIO en circuitos Nacional/Panamericano: al replicar el Panamericano a categorías nuevas queda vacío → se arma esquema departamental equivocado; setear por SQL clonando el de Máxima (tipo panamericano, formato 16, ruleSetSeries 1, ruleSetCruces 2). Publicaciones Panamericano: título fijo "TORNEO PANAMERICANO" + subtítulo reconstruido, independientes del nombre del torneo (categoría del nombre del circuito). BUILD_TAG pub-2026-06-29-subtitulo-limpio. Regla nueva: DNI duplicado en carga de ranking pierde 1 inscripto. Misma noche, antes: entrada del público + PWA (manifest start_url/scope /publico, sw.js v3, raíz / sin login a /publico, link removido del LoginPage), selector de torneos desde allMatches. PUBLIC_BUILD pub-public-2026-06-29-selector-allmatches. Pendiente: rediseño de la vista de mesas.*

---

## TAB BRACKET EN VISTA PÚBLICA (05/07/2026)

- **`src/components/BracketNacional.tsx`** (frontend, nuevo): extracción de `PlantillaBracketNacional` de `AdminPublicacionesPage.tsx`. Props `sala`, `fechaBracket`, `horas` opcionales. Zoom CSS responsive: `@media(max-width:900px){zoom:0.72}`, `600px→0.48`, `400px→0.36`.
- **`PublicPage.tsx`** — nueva tab `🏟 Bracket` en `SeccionNacional`. Llama `GET /publicaciones/:circuitId/bracket-nacional`. Pasa `bracket.salaPublica` y `bracket.fechaPublica` como props.
- **`PATCH /api/circuits/:id/sala-fecha`** — guarda `salaPublica`/`fechaPublica` en `configTorneo` (merge, no reemplaza). Solo admin.
- **`GET /publicaciones/:circuitId/bracket-nacional`** — ahora incluye `salaPublica` y `fechaPublica` en la respuesta.
- **Flujo**: admin llena Sala/Fecha en Publicaciones → presiona "💾 Guardar sede y fecha para vista pública" → público ve los datos en la tab Bracket sin poder editarlos.

---

## RANKING DE SEGUNDA Y CRUCES DE PRIMERA (10/10/2026)

- **Qué es:** en los departamentales, clasifican de Segunda los 1° y 2° de cada serie. Se ordenan 1…N: primero todos los 1° y después todos los 2°, con criterio oficial (puntos → dif. de sets → promedio de tantos). Esos puestos se cruzan contra Primera (`primera-cruce-N`: jugador i vs jugador total−1−i; Primera ocupa los primeros lugares y los clasificados de Segunda `Clasificado Segunda #k` los últimos).
- **Cálculo:** `src/services/rankingSerie.ts`. Sets y tantos de cada jugador = suma de TODOS los partidos de su serie (usa `sets` si existen, si no `result`). 1° = ganador P3 (8 pts), 2° = ganador P5 (6 pts).
- **Publicación:** Publicaciones → circuito → "📋 Ranking de Segunda" → Ver publicación → exportar PNG. Parcial si faltan series.
- **Corregir cruces de Primera:** en esa misma pantalla, botón "🔧 Ver cómo quedarían los cruces de Primera" → tabla → "✅ Aplicar estos cambios". Endpoint `POST /matches/reordenar-primera/:circuitId`.
- **Historia:** `rellenarSlotsPrimera` usaba antes otro desempate (sets ganados totales, tantos a favor, tantos en contra) y llenó mal los cruces de Canelones Este (circuito 37); se unificó al criterio oficial y se corrigió con el botón (confirmado 11/10).
- **No incluido:** el ranking de Segunda no se muestra en `/publico`.

- `POST /matches/reparar-cruce/:matchId` — (admin) reemplaza, en los partidos siguientes SIN JUGAR del circuito, al perdedor de este partido por su ganador actual. Sin `?aplicar=true` solo muestra los cambios. Automático al corregir un cruce vía `PUT /matches/:id/result` (`repropagarCruce`); series usan `repropagarSerie`.

*Actualizado 14/10/2026 — Se ELIMINÓ la sección "Estado de Mesas" de `/publico` (a nadie le interesa qué mesa es cuál; decisión original del proyecto). Quedan Partidos en Curso, Próximos, Últimos Resultados y Series/Rankings. PUBLIC_BUILD pub-public-2026-10-14-sin-mesas, sw.js `febiu-billar-v6`. No volver a agregar mesas a la vista pública.*

*Actualizado 14/10/2026 (noche) — La sección "Series y Rankings por Torneo" de `/publico` estaba vacía porque filtraba solo torneos Nacional/Panamericano (todos inactivos). Ahora lista todo torneo `active` con circuitos; los departamentales muestran solo la pestaña "🏅 Ranking" (ranking del circuito, sin "Top 16 clasifican"). PUBLIC_BUILD pub-public-2026-10-14-departamentales. Pendiente a definir con el usuario: qué más mostrar de un departamental (series, cruces).*

*Actualizado 14/10/2026 (23h) — Finalizados ordenados por hora de cierre (`finishedAt`), el más reciente primero: en `/publico` ("Últimos Resultados", ahora 10, incluye W.O.) y en admin `MatchesPage` (finalizados/W.O.). Antes salían mezclados por fase/horario programado. PUBLIC_BUILD pub-public-2026-10-14-finalizados-recientes.*

*Actualizado 14/10/2026 (23h) — Panel del juez (`JudgePage.tsx`): nueva sección "✓ ÚLTIMOS FINALIZADOS" con los partidos cerrados (finalizado + W.O.) de la sede SOLO DE LA JORNADA DE HOY (se vacía al empezar el día siguiente; corte 05:00 hora de Uruguay), el último en cerrar primero, con sets y hora. Antes, al cerrar un partido desaparecía del panel (`/tables?cola=1` solo trae asignado/en_juego). Solo lectura; se actualiza por socket.*

### Publicaciones en la vista pública (15/10/2026)
- **Admin → Publicaciones:** botón "📢 Publicar en vista pública" junto a "Exportar PNG". Genera el MISMO PNG (escala 1.5) y lo guarda en el servidor; una publicación por (circuito, tipo de fase): volver a publicar la reemplaza. Debajo del botón se listan las publicadas del circuito con "Quitar".
- **Backend:** `src/routes/publicacionesPublicas.ts`, montado en `/api/publicaciones-publicas`. `GET /` (público, solo torneos activos, `?tournamentId=`/`?circuitId=`), `GET /:id/imagen` (PNG, cache largo; la URL lleva `?v=updatedAt`), `POST /` y `DELETE /:id` (admin). La tabla `"PublicacionPublica"` se crea sola con `CREATE TABLE IF NOT EXISTS` (SQL crudo, SIN migración de Prisma ni cambio en `schema.prisma`, para no arriesgar el deploy). `express.json` ahora acepta hasta 15 MB.
- **Vista pública:** la sección "Series y Rankings por Torneo" (`SeccionNacional`) fue reemplazada por "Publicaciones del Torneo" (`SeccionPublicaciones`): imágenes del torneo elegido arriba, tocar para ampliar/descargar. `SeccionNacional` quedó sin usar en el archivo.
- **Resultados:** ya no son 10; se muestran TODOS los finalizados/W.O. del torneo elegido de la jornada, con botones de fecha para ver jornadas anteriores (corte de jornada 05:00 hora de Uruguay). PUBLIC_BUILD pub-public-2026-10-15-publicaciones, sw.js `febiu-billar-v7`.

*Actualizado 16/10/2026 — Publicaciones: nueva opción **"🏟 Bracket Final (violeta)"** (`tipoFase=bracket-master`) para torneos departamentales: octavos → cuartos → semifinales → final en formato bracket, color violeta (paleta `master` en `COLORES_CATEGORIA_V2`), con sala, fecha y horas editables (igual que el bracket de Nacional/Panamericano). Backend: `GET /publicaciones/:circuitId/bracket-master` devuelve el mismo formato que `bracket-nacional` (`tipo:'bracket-nacional'`, `paleta:'master'`) tomando `master-octavos-N / master-cuartos-N / master-semifinal-N / master-final`, ordenados para que el árbol cierre: octavos [1,8,4,5 | 2,7,3,6], cuartos [1,4 | 2,3]. La plantilla es `PlantillaBracketNacional`. BUILD_TAG pub-2026-10-16-bracket-master.*


*Actualizado 16/10/2026 (tarde) — Bracket Final violeta: al cargarlo se precargan sala "Feria Franca", fecha 17/10/2026 y horas (octavos 13:00/14:30, cuartos 16:00, semis 17:30, final 19:00), todo editable. Cada ronda muestra hora y fecha corta en una línea; conectores corregidos (faltaba el brazo inferior de cada par y los cuartos/semis no estaban alineados con su par); layout propio para `paleta==='master'`. BUILD_TAG pub-2026-10-16-bracket-master-v2.*


## REGLA DE PUNTOS DEPARTAMENTAL (17/10/2026)

- **Resultados:** series de clasificatorio y de Segunda 1°=8 · 2°=6 · 3°=4 · 4°=2 · cruces de reducción/repechaje 0 · cruces de Primera, cruces Master, octavos, cuartos y semis ganador 5 / perdedor 1 · final campeón 7 / subcampeón 2. W.O. no da puntos de resultado.
- **Espera (jugadores que ingresan directo a una etapa posterior):** al disputarse el clasificatorio +8 a los de Segunda, Primera y Master; al disputarse las series de Segunda +8 a los de Primera y Master; al disputarse los cruces de Primera +5 a los Master. Entran a Segunda con 8, a Primera con 16, a Master con 21.
- **"Disputada":** una etapa cuenta como disputada cuando hay al menos un partido terminado en ella (los W.O. automáticos del jugador LIBRE no cuentan). **Etapa de ingreso** de un jugador = primera fase (clasificatorio → segunda → primera → master) en la que aparece en un partido.
- **Dónde vive el cálculo:** `src/services/puntosCircuito.ts` (UNICO lugar; no duplicar reglas). `puntosPorResultados`, `puntosPorEspera`, `calcularPuntosCircuito`, `sincronizarPuntosCircuito`. Los puntos se **recalculan desde cero** desde los partidos (no se suman de a poco), así que no hay duplicaciones al cargar, corregir o recalcular.
- **Dónde se usa:** `GET /rankings/final` (departamental), `POST /rankings/guardar-final/:circuitId`, y `PUT /matches/:id/result` (al guardar un resultado en un circuito departamental llama a `sincronizarPuntosCircuito`, que deja `RankingEntry.points` = total). El seed lo corre además en todos los circuitos de torneos activos en cada deploy.
- **Endpoints admin:** `GET /rankings/puntos-detalle/:circuitId` (por jugador: resultados, espera, total, guardado; no modifica nada) y `POST /rankings/recalcular-puntos/:circuitId` (aplica).
- **Nacional/Panamericano NO cambian:** conservan su cálculo (cruces 3/1, final 5/2, sin espera) con el camino incremental anterior (`asignarPuntosSerie`/`asignarPuntosCruce` en `matches.ts`).

### Ajuste W.O. en cruces (18/10/2026)
En cruces de Primera/Master (puntosCircuito.ts) el ganador por W.O. suma los puntos de ganador (5, final 7); el ausente no suma. Antes no sumaba nada y quien avanzaba por W.O. quedaba rezagado (caso Lajuni, Canelones Este). Se recalcula solo al desplegar (seed) y en cada resultado.

### Sets y tantos por espera (18/10/2026)
Quien espera mientras se juega una etapa suma, ademas de los puntos (8/8/5), sets y tantos A FAVOR (sin en contra): clasificatorio +2 sets / +120 tantos; series de Segunda +2 / +120; cruces de Primera +3 / +180. Acumulativo (ingresa a Segunda 8·2·120; a Primera 16·4·240; a Master 21·7·420). Reduccion no genera nada.
Implementacion: `BONUS_ESPERA` y `esperaPorJugador` en services/puntosCircuito.ts. `sincronizarPuntosCircuito` ahora recalcula desde los partidos points + setsWon/setsLost/pointsFor/pointsAgainst (reales + espera), idempotente. `/rankings/final` y `guardar-final` suman el mismo aporte; el acumulado se rearma en cada deploy (seed) y al terminar el Master.
