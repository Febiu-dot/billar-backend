// RANKING DEL CIRCUITO — CALCULO UNICO (30/11/2026)
//
// Todo lo que muestra "el ranking de un circuito" sale de aca:
//   - menu «Ranking del circuito» (GET /rankings/final)
//   - publicacion «Ranking del Circuito» y sus partes/categorias (GET /publicaciones/:circuitId/ranking...)
//   - boton «Guardar ranking» (POST /rankings/guardar-final/:circuitId)
// Asi nunca pueden mostrar numeros distintos. Si cambia una regla, se cambia en services/puntosCircuito.ts
// (puntos, sets y tantos) o en compararFilasCircuito (orden), y se ve igual en todos lados.
//
// Departamental (incluye el formato nacional 2026-27): se calcula en el momento desde los partidos.
//   Puntos = resultados + espera (calcularPuntosCircuito). Sets/tantos = partidos (estadisticasPorJugador) + espera.
//   Orden: puntos → diferencia de sets → promedio de tantos (a favor / en contra) → puesto inicial (RankingEntry.position).
// Nacional / Panamericano (formato viejo): se lee de RankingEntry, en el orden de position (lo arma recalcular-stats).

import prisma from './prisma';
import { calcularPuntosCircuito, estadisticasPorJugador, esConfigNacional } from './puntosCircuito';

const LIBRE_DNI = 'FEBIU000';

export interface FilaRankingCircuito {
  posicion: number;
  playerId: number;
  player: any; // Player con category
  puntos: number;
  setsGanados: number;
  setsPerdidos: number;
  tantos: number;
  tantosContra: number;
  posicionInicial: number | null;
}

const promedio = (f: { tantos: number; tantosContra: number }) =>
  f.tantosContra > 0 ? f.tantos / f.tantosContra : f.tantos > 0 ? 99999 : 0;

// Criterio oficial FEBIU. Unico comparador del ranking del circuito.
export function compararFilasCircuito(a: FilaRankingCircuito, b: FilaRankingCircuito): number {
  if (b.puntos !== a.puntos) return b.puntos - a.puntos;
  const dA = a.setsGanados - a.setsPerdidos, dB = b.setsGanados - b.setsPerdidos;
  if (dB !== dA) return dB - dA;
  const pA = promedio(a), pB = promedio(b);
  if (pB !== pA) return pB - pA;
  // Empate total: se respeta el puesto inicial (el que traia el jugador al empezar el circuito)
  const iA = a.posicionInicial ?? 999999, iB = b.posicionInicial ?? 999999;
  if (iA !== iB) return iA - iB;
  return String(a.player?.lastName ?? '').localeCompare(String(b.player?.lastName ?? ''));
}

const valido = (p: any) => p && p.dni !== LIBRE_DNI && p.active;

export async function rankingCircuito(circuitId: number): Promise<FilaRankingCircuito[]> {
  const circuit = await prisma.circuit.findUnique({ where: { id: circuitId }, select: { configTorneo: true } });
  if (!circuit) return [];

  const entradas = await prisma.rankingEntry.findMany({
    where: { circuitId },
    include: { player: { include: { category: true } } },
  });

  // Nacional / Panamericano: el ranking ya esta armado en RankingEntry (position)
  if (esConfigNacional(circuit.configTorneo)) {
    return entradas
      .filter((e: any) => e.position != null && valido(e.player))
      .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))
      .map((e: any) => ({
        posicion: e.position as number, playerId: e.playerId, player: e.player,
        puntos: e.points, setsGanados: e.setsWon, setsPerdidos: e.setsLost,
        tantos: e.pointsFor, tantosContra: e.pointsAgainst, posicionInicial: e.position,
      }));
  }

  // Departamental: jugadores inscriptos + los que tengan fila en el ranking
  const inscriptos = await prisma.circuitPlayer.findMany({
    where: { circuitId },
    include: { player: { include: { category: true } } },
  });
  const jugadores: Map<number, any> = new Map();
  for (const cp of inscriptos) if (valido((cp as any).player)) jugadores.set(cp.playerId, (cp as any).player);
  for (const e of entradas) if (e.position != null && valido((e as any).player)) jugadores.set(e.playerId, (e as any).player);
  const puestoInicial: Map<number, number | null> = new Map(entradas.map((e: any) => [e.playerId, e.position]));

  const puntos = await calcularPuntosCircuito(circuitId);
  const terminados = await prisma.match.findMany({
    where: { phase: { circuitId }, status: { in: ['finalizado', 'wo'] } },
    include: { result: true, sets: { orderBy: { setNumber: 'asc' } }, phase: true },
  });
  const reales = estadisticasPorJugador(terminados);

  const filas: FilaRankingCircuito[] = [];
  for (const [playerId, player] of jugadores) {
    const c = puntos?.get(playerId);
    const r = reales.get(playerId) ?? { setsGanados: 0, setsPerdidos: 0, tantos: 0, tantosContra: 0 };
    filas.push({
      posicion: 0, playerId, player,
      puntos: c?.total ?? 0,
      setsGanados: r.setsGanados + (c?.setsEspera ?? 0),
      setsPerdidos: r.setsPerdidos,
      tantos: r.tantos + (c?.tantosEspera ?? 0),
      tantosContra: r.tantosContra,
      posicionInicial: puestoInicial.get(playerId) ?? null,
    });
  }
  filas.sort(compararFilasCircuito);
  filas.forEach((f, i) => { f.posicion = i + 1; });
  return filas;
}
