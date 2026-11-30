// Puntos del ranking de un circuito DEPARTAMENTAL.
//
// Regla oficial FEBIU (17/10/2026):
//   Series de clasificatorio y de Segunda: 1° = 8 · 2° = 6 · 3° = 4 · 4° = 2
//   Cruces de reduccion / repechaje:        0 puntos
//   Cruces de Primera, cruces Master, octavos, cuartos, semifinales: ganador 5 · perdedor 1
//   Final: campeon 7 · subcampeon 2
//   Puntos por ESPERA (jugadores que ingresan directo a una etapa posterior):
//     al disputarse el clasificatorio: +8 a quienes esperan (Segunda, Primera, Master)
//     al disputarse las series de Segunda: +8 a quienes siguen esperando (Primera, Master)
//     al disputarse los cruces de Primera: +5 a los Master
//   => entra a Segunda con 8, a Primera con 16, a Master con 21.
//
// IMPORTANTE: los puntos se CALCULAN desde cero a partir de los partidos (no se suman de a poco).
// Asi nunca se duplican, aunque se cargue, corrija o recalcule un resultado.
// W.O.: el ganador por W.O. suma los puntos de ganador; el ausente no suma (18/10).
// Ausente en toda la serie (29/11/2026, desde el circuito 43): quien no se presento a NINGUNO de sus partidos de la serie
//   (perdio todos por W.O.) queda con 0 puntos de serie. Si jugo al menos uno, conserva los puntos de su puesto.
// Cruces: el que pierde por W.O. no suma el punto de presencia (0 en vez de 1), pero conserva lo que ya habia sumado antes.
//
// Nacional / Panamericano NO usan esta regla (conservan su calculo propio).

import prisma from './prisma';

const LIBRE_DNI = 'FEBIU000';
const ORDEN_FASES = ['clasificatorio', 'segunda', 'primera', 'master'] as const;
type TipoFase = typeof ORDEN_FASES[number];

export const PUNTOS_ESPERA: Record<'clasificatorio' | 'segunda' | 'primera', number> = {
  clasificatorio: 8, // lo reciben quienes ingresan en Segunda, Primera o Master
  segunda: 8,        // lo reciben quienes ingresan en Primera o Master
  primera: 5,        // lo reciben quienes ingresan en Master
};

// Sets y tantos A FAVOR que reciben los jugadores que esperan mientras se disputa cada etapa.
// Son acumulativos, no generan sets ni tantos en contra y NO suman puntos (los puntos ya estan en PUNTOS_ESPERA).
//
// Regla vigente desde el Circuito 2 de Montevideo (15/11/2026): quien espera recibe el MAXIMO que podia sumar
// un jugador de la etapa que se esta jugando: en clasificatorio y en series de Segunda 8 puntos, 4 sets y 240 tantos
// (equivale a ganar la serie jugando dos partidos 2-0 / 60-0), y en los cruces de Primera 5 puntos, 3 sets y 180 tantos.
export const BONUS_ESPERA: Record<'clasificatorio' | 'segunda' | 'primera', { sets: number; tantos: number }> = {
  clasificatorio: { sets: 4, tantos: 240 },
  segunda:        { sets: 4, tantos: 240 },
  primera:        { sets: 3, tantos: 180 },
};

// Regla anterior (18/10/2026): 2 sets y 120 tantos en clasificatorio y en Segunda. Se conserva SOLO para los circuitos
// que ya estaban cerrados cuando cambio la regla (Circuito 1 de Montevideo, Canelones Este y Flores, ids 37/39/40),
// para que sus rankings no se muevan.
export const BONUS_ESPERA_ANTERIOR: Record<'clasificatorio' | 'segunda' | 'primera', { sets: number; tantos: number }> = {
  clasificatorio: { sets: 2, tantos: 120 },
  segunda:        { sets: 2, tantos: 120 },
  primera:        { sets: 3, tantos: 180 },
};

// Primer circuito (por id) que usa la regla nueva. Todo circuito con id menor conserva la anterior; los que se creen de ahora en adelante usan la nueva.
export const PRIMER_CIRCUITO_BONUS_NUEVO = 41;
export const bonusEsperaDe = (circuitId?: number | null) =>
  circuitId != null && circuitId < PRIMER_CIRCUITO_BONUS_NUEVO ? BONUS_ESPERA_ANTERIOR : BONUS_ESPERA;

export function esConfigNacional(config: any): boolean {
  return config?.tipo === 'nacional' || config?.tipo === 'panamericano';
}

export interface PuntosJugador { resultados: number; espera: number; total: number; setsEspera: number; tantosEspera: number; }

// Primer circuito (por id) en el que rige la regla de ausente en toda la serie = 0 puntos. Los anteriores no se tocan.
export const PRIMER_CIRCUITO_AUSENTE_SERIE = 43;

// Jugadores que no se presentaron a ninguno de sus partidos de la serie: todos sus partidos (sin contar los del LIBRE)
// terminaron por W.O. sin que el sea el ganador. En doble W.O., el que el juez hace avanzar cuenta como presente.
export function ausentesEnSerie(ms: any[]): Set<number> {
  const esLibre = (m: any) => m.playerA?.dni === LIBRE_DNI || m.playerB?.dni === LIBRE_DNI;
  const presente: Set<number> = new Set();
  const ausente: Set<number> = new Set();
  for (const m of ms) {
    if (esLibre(m) || !m.result) continue;
    for (const pid of [m.playerAId, m.playerBId] as (number | null)[]) {
      if (!pid) continue;
      if (m.result.isWO && m.result.winnerId !== pid) ausente.add(pid);
      else presente.add(pid);
    }
  }
  const out: Set<number> = new Set();
  for (const pid of ausente) if (!presente.has(pid)) out.add(pid);
  return out;
}

// Puntos por resultados. `matches` = partidos finalizados/wo del circuito, con `result` y `phase`.
export function puntosPorResultados(matches: any[], circuitId?: number | null): Map<number, number> {
  const reglaAusente = circuitId != null && circuitId >= PRIMER_CIRCUITO_AUSENTE_SERIE;
  const pts = new Map<number, number>();
  const add = (playerId: number | null | undefined, n: number) => {
    if (!playerId) return;
    pts.set(playerId, (pts.get(playerId) ?? 0) + n);
  };
  const perdedor = (m: any, winnerId: number) => (m.playerAId === winnerId ? m.playerBId : m.playerAId);

  // Series (clasificatorio y Segunda): P3 = 1°, P5 = 2°/3°, P4 = 4°
  const porSerie: Record<string, any[]> = {};
  for (const m of matches) {
    if (!m.serieId) continue;
    if (!m.serieId.startsWith('clasif-serie-') && !m.serieId.startsWith('segunda-serie-')) continue;
    (porSerie[m.serieId] ??= []).push(m);
  }
  for (const ms of Object.values(porSerie)) {
    const base = Math.min(...ms.map((m: any) => m.round));
    const p3 = ms.find((m: any) => m.round === base + 2);
    const p4 = ms.find((m: any) => m.round === base + 3);
    const p5 = ms.find((m: any) => m.round === base + 4);
    const ausentes: Set<number> = reglaAusente ? ausentesEnSerie(ms) : new Set();
    const addSerie = (pid: number | null | undefined, n: number) => { if (pid && !ausentes.has(pid)) add(pid, n); };
    if (p3?.result?.winnerId) addSerie(p3.result.winnerId, 8);
    if (p4?.result?.winnerId) addSerie(perdedor(p4, p4.result.winnerId), 2);
    if (p5?.result?.winnerId) {
      addSerie(p5.result.winnerId, 6);
      addSerie(perdedor(p5, p5.result.winnerId), 4);
    }
  }

  // Formato nacional 2027: cruces espejo 64→32 y 32→16 (fase 'segunda'): ganador 5 · perdedor 1
  for (const m of matches) {
    if (!m.result?.winnerId || !m.serieId) continue;
    if (!/^cruce(64|32)-\d+$/.test(m.serieId)) continue;
    add(m.result.winnerId, 5);
    if (!m.result.isWO) add(perdedor(m, m.result.winnerId), 1);
  }

  // Cruces de Primera y de Master (octavos, cuartos, semis): 5 / 1. Final: 7 / 2. Reduccion y repechaje: 0.
  for (const m of matches) {
    const tipo = m.phase?.type;
    if (tipo !== 'primera' && tipo !== 'master') continue;
    if (!m.result?.winnerId) continue;
    const esFinal = tipo === 'master' && m.serieId === 'master-final';
    // W.O.: quien avanza suma los puntos de ganador (igual que en las series); el que no se presenta no suma.
    add(m.result.winnerId, esFinal ? 7 : 5);
    if (!m.result.isWO) add(perdedor(m, m.result.winnerId), esFinal ? 2 : 1);
  }
  return pts;
}

// Puntos por espera. Cada etapa se considera "disputada" cuando ya hay al menos un partido
// terminado en ella (sin contar los W.O. automaticos del jugador LIBRE).
// El jugador ingresa en la primera etapa en la que aparece en un partido.
export interface EsperaJugador { puntos: number; sets: number; tantos: number; }

// Formato nacional 2027: quienes entran tarde arrancan "como si hubieran llegado con puntaje ideal".
// Etapas: series+reduccion (8 pts, 4 sets, 240 tantos), cruces 64→32 (5, 2, 120), cruces 32→16 (5, 2, 120)
// y, solo para Master, el cruce con Primera Nacional a 5 sets (5, 3, 180).
// => Primera Nacional entra con 18 pts / 8-0 / 480-0 y Master con 23 pts / 11-0 / 660-0.
export const ESPERA_NAC_2027 = [
  { idxMin: 2, puntos: 8, sets: 4, tantos: 240, fase: 'clasificatorio', serie: null as RegExp | null },
  { idxMin: 2, puntos: 5, sets: 2, tantos: 120, fase: 'segunda',        serie: /^cruce64-\d+$/ },
  { idxMin: 2, puntos: 5, sets: 2, tantos: 120, fase: 'segunda',        serie: /^cruce32-\d+$/ },
  { idxMin: 3, puntos: 5, sets: 3, tantos: 180, fase: 'primera',        serie: null as RegExp | null },
];

export function esperaPorJugadorNac2027(fases: any[]): Map<number, EsperaJugador> {
  const out = new Map<number, EsperaJugador>();
  const esLibre = (m: any) => m.playerA?.dni === LIBRE_DNI || m.playerB?.dni === LIBRE_DNI;
  const todos = (tipo: string): any[] => fases.filter((f: any) => f.type === tipo).flatMap((f: any) => f.matches ?? []);

  const ingreso = new Map<number, number>();
  ORDEN_FASES.forEach((tipo, idx) => {
    for (const m of todos(tipo)) {
      const lados: [number | null, any][] = [[m.playerAId, m.playerA], [m.playerBId, m.playerB]];
      for (const [pid, jugador] of lados) {
        if (!pid || jugador?.dni === LIBRE_DNI) continue;
        if (!ingreso.has(pid)) ingreso.set(pid, idx);
      }
    }
  });

  const etapas = ESPERA_NAC_2027.map(e => {
    const ms = todos(e.fase).filter((m: any) => !e.serie || (m.serieId && e.serie.test(m.serieId)));
    const disputada = ms.some((m: any) => (m.status === 'finalizado' || m.status === 'wo') && !esLibre(m) && !(m.result?.isWO && !m.result?.woPlayerId));
    return { ...e, disputada };
  });
  for (const [pid, idx] of ingreso) {
    const acc: EsperaJugador = { puntos: 0, sets: 0, tantos: 0 };
    for (const e of etapas) {
      if (idx >= e.idxMin && e.disputada) { acc.puntos += e.puntos; acc.sets += e.sets; acc.tantos += e.tantos; }
    }
    if (acc.puntos > 0 || acc.sets > 0 || acc.tantos > 0) out.set(pid, acc);
  }
  return out;
}

export function esperaPorJugador(fases: any[], circuitId?: number | null): Map<number, EsperaJugador> {
  const BONUS = bonusEsperaDe(circuitId ?? fases[0]?.circuitId);
  const out = new Map<number, EsperaJugador>();
  const matchesDe = (tipo: TipoFase): any[] =>
    fases.filter((f: any) => f.type === tipo).flatMap((f: any) => f.matches ?? []);
  const esLibre = (m: any) => m.playerA?.dni === LIBRE_DNI || m.playerB?.dni === LIBRE_DNI;
  const disputada = (tipo: TipoFase) =>
    matchesDe(tipo).some((m: any) => (m.status === 'finalizado' || m.status === 'wo') && !esLibre(m) && !(m.result?.isWO && !m.result?.woPlayerId));

  // Etapa de ingreso de cada jugador (indice en ORDEN_FASES)
  const ingreso = new Map<number, number>();
  ORDEN_FASES.forEach((tipo, idx) => {
    for (const m of matchesDe(tipo)) {
      const lados: [number | null, any][] = [[m.playerAId, m.playerA], [m.playerBId, m.playerB]];
      for (const [pid, jugador] of lados) {
        if (!pid || jugador?.dni === LIBRE_DNI) continue;
        if (!ingreso.has(pid)) ingreso.set(pid, idx);
      }
    }
  });

  const etapas: { idxMin: number; clave: 'clasificatorio' | 'segunda' | 'primera'; disputada: boolean }[] = [
    { idxMin: 1, clave: 'clasificatorio', disputada: disputada('clasificatorio') },
    { idxMin: 2, clave: 'segunda',        disputada: disputada('segunda') },
    { idxMin: 3, clave: 'primera',        disputada: disputada('primera') },
  ];
  for (const [pid, idx] of ingreso) {
    const acc: EsperaJugador = { puntos: 0, sets: 0, tantos: 0 };
    for (const e of etapas) {
      if (idx >= e.idxMin && e.disputada) {
        acc.puntos += PUNTOS_ESPERA[e.clave];
        acc.sets   += BONUS[e.clave].sets;
        acc.tantos += BONUS[e.clave].tantos;
      }
    }
    if (acc.puntos > 0 || acc.sets > 0 || acc.tantos > 0) out.set(pid, acc);
  }
  return out;
}

export function puntosPorEspera(fases: any[], circuitId?: number | null): Map<number, number> {
  const pts = new Map<number, number>();
  for (const [pid, v] of esperaPorJugador(fases, circuitId)) if (v.puntos > 0) pts.set(pid, v.puntos);
  return pts;
}

// Calculo completo de un circuito departamental. Devuelve null si es Nacional/Panamericano.
export async function calcularPuntosCircuito(circuitId: number): Promise<Map<number, PuntosJugador> | null> {
  const circuit = await prisma.circuit.findUnique({ where: { id: circuitId }, select: { configTorneo: true } });
  if (!circuit || esConfigNacional(circuit.configTorneo)) return null;

  const fases = await prisma.phase.findMany({
    where: { circuitId },
    include: {
      matches: {
        include: { result: true, phase: true, playerA: { select: { dni: true } }, playerB: { select: { dni: true } } },
      },
    },
  });
  const terminados = fases
    .flatMap((f: any) => f.matches)
    .filter((m: any) => (m.status === 'finalizado' || m.status === 'wo') && m.result);

  const res = puntosPorResultados(terminados, circuitId);
  const esp = (circuit.configTorneo as any)?.esquema === 'nacional-2027' ? esperaPorJugadorNac2027(fases) : esperaPorJugador(fases, circuitId);

  const out = new Map<number, PuntosJugador>();
  const ids = new Set<number>([...res.keys(), ...esp.keys()]);
  for (const id of ids) {
    const r = res.get(id) ?? 0;
    const e = esp.get(id);
    out.set(id, { resultados: r, espera: e?.puntos ?? 0, total: r + (e?.puntos ?? 0), setsEspera: e?.sets ?? 0, tantosEspera: e?.tantos ?? 0 });
  }
  return out;
}

// Deja RankingEntry.points = total calculado (resultados + espera). Idempotente: se puede llamar
// todas las veces que haga falta. No toca nada en Nacional/Panamericano.
// Sets y tantos de cada jugador a partir de los partidos del circuito (misma seleccion de partidos y mismo criterio
// que el ranking del circuito: parciales por set si existen, si no el resultado del partido).
export interface StatsJugador { setsGanados: number; setsPerdidos: number; tantos: number; tantosContra: number; }
export function estadisticasPorJugador(matches: any[]): Map<number, StatsJugador> {
  const st = new Map<number, StatsJugador>();
  const get = (id: number) => { let v = st.get(id); if (!v) { v = { setsGanados: 0, setsPerdidos: 0, tantos: 0, tantosContra: 0 }; st.set(id, v); } return v; };
  const suma = (playerId: number | null | undefined, m: any, esA: boolean) => {
    if (!playerId || !m.result) return;
    const s = get(playerId);
    if (m.sets && m.sets.length > 0) {
      for (const set of m.sets) {
        const f = esA ? set.pointsA : set.pointsB, c = esA ? set.pointsB : set.pointsA;
        s.tantos += f; s.tantosContra += c;
        if (f > c) s.setsGanados++; else s.setsPerdidos++;
      }
    } else {
      const sf = esA ? m.result.setsA : m.result.setsB, sc = esA ? m.result.setsB : m.result.setsA;
      s.setsGanados += sf; s.setsPerdidos += sc;
      s.tantos += (esA ? m.result.pointsA : m.result.pointsB) ?? 0;
      s.tantosContra += (esA ? m.result.pointsB : m.result.pointsA) ?? 0;
    }
  };
  for (const m of matches) {
    const sid: string = m.serieId ?? '';
    const tipo = m.phase?.type;
    const cuenta =
      sid.startsWith('clasif-serie-') || sid.startsWith('segunda-serie-') || /^cruce(64|32)-\d+$/.test(sid) ||
      (sid && (sid.includes('reduccion') || sid.includes('repechaje'))) ||
      ((tipo === 'primera' || tipo === 'master') && !!m.result?.winnerId);
    if (!cuenta) continue;
    suma(m.playerAId, m, true);
    suma(m.playerBId, m, false);
  }
  return st;
}

// Deja RankingEntry.points = total calculado (resultados + espera) y los sets/tantos = reales + aporte por espera.
// Idempotente: se recalcula siempre desde los partidos, nunca se suma sobre lo anterior.
// No toca nada en Nacional/Panamericano.
export async function sincronizarPuntosCircuito(circuitId: number): Promise<{ aplicado: boolean; cambios: number }> {
  try {
    const calculo = await calcularPuntosCircuito(circuitId);
    if (!calculo) return { aplicado: false, cambios: 0 };
    const finalizados = await prisma.match.findMany({
      where: { phase: { circuitId }, status: { in: ['finalizado', 'wo'] } },
      include: { result: true, sets: { orderBy: { setNumber: 'asc' } }, phase: true },
    });
    const reales = estadisticasPorJugador(finalizados);
    const entradas = await prisma.rankingEntry.findMany({ where: { circuitId } });
    let cambios = 0;
    for (const e of entradas) {
      const c = calculo.get(e.playerId);
      const r = reales.get(e.playerId) ?? { setsGanados: 0, setsPerdidos: 0, tantos: 0, tantosContra: 0 };
      const total = c?.total ?? 0;
      const setsWon = r.setsGanados + (c?.setsEspera ?? 0);
      const setsLost = r.setsPerdidos;
      const pointsFor = r.tantos + (c?.tantosEspera ?? 0);
      const pointsAgainst = r.tantosContra;
      if (e.points !== total || e.setsWon !== setsWon || e.setsLost !== setsLost || e.pointsFor !== pointsFor || e.pointsAgainst !== pointsAgainst) {
        await prisma.rankingEntry.update({ where: { id: e.id }, data: { points: total, setsWon, setsLost, pointsFor, pointsAgainst } });
        cambios++;
      }
    }
    return { aplicado: true, cambios };
  } catch (err) {
    console.error('Error sincronizando puntos del circuito', circuitId, err);
    return { aplicado: false, cambios: 0 };
  }
}
