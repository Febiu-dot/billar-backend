// Correccion de los cruces de Master Nacional - formato nacional 2026-27 (28/11/2026).
// Regla (espejo): el cruce con Primera Nacional k es el del puesto 33-k (el cruce 1 es el del puesto 32), y su ganador
// cruza con el Master k: Master 1 vs ganador del cruce del 32, Master 2 vs el del 31, ... , Master 16 vs el del 17.
// El sistema habia armado el cuadro al reves (Master 1 vs el ganador del cruce del 17). Aca se corrige el lado de
// Primera (lado B) de los 16 cruces de Master. Los Master (lado A) no se tocan.
// Solo se aplica si NINGUN cruce de Master empezo (sin resultado ni sets cargados). Si algo no coincide con lo esperado
// no se toca nada y se avisa en el log. Es idempotente: una vez corregido no encuentra nada para cambiar.
import prisma from '../services/prisma';

export async function corregirCrucesMasterNac2027(): Promise<void> {
  const circuitos = await prisma.circuit.findMany({ where: { tournament: { active: true } }, include: { phases: true } });
  for (const c of circuitos) {
    if ((c.configTorneo as any)?.esquema !== 'nacional-2027') continue;
    const faseMaster = c.phases.find((p: any) => p.type === 'master');
    const fasePrimera = c.phases.find((p: any) => p.type === 'primera');
    if (!faseMaster || !fasePrimera) continue;

    const master = await prisma.match.findMany({ where: { phaseId: faseMaster.id, serieId: { startsWith: 'master-cruce-' } }, include: { result: true, sets: true } });
    const primera = await prisma.match.findMany({ where: { phaseId: fasePrimera.id, serieId: { startsWith: 'primera-cruce-' } }, include: { result: true } });
    if (master.length !== 16 || primera.length !== 16) { console.log(`ℹ️  Master espejo (circuito ${c.id}): ${master.length} cruces de Master y ${primera.length} de Primera, se omite`); continue; }

    const cruceM = (k: number): any => master.find((m: any) => m.serieId === `master-cruce-${k}`);
    const ganadorPN = (k: number): number | null => primera.find((m: any) => m.serieId === `primera-cruce-${k}`)?.result?.winnerId ?? null;
    // Lo que deberia tener el lado B del cruce de Master k si viene del cruce con Primera Nacional j
    const esperado = (j: number) => { const w = ganadorPN(j); return w ? { playerBId: w, slotB: null } : { playerBId: null, slotB: `Clasificado Primera #${j}` }; };
    const coincide = (m: any, e: { playerBId: number | null; slotB: string | null }) => (m.playerBId ?? null) === e.playerBId && (e.playerBId ? true : m.slotB === e.slotB);

    let yaBien = 0; let alReves = 0; const raros: string[] = [];
    for (let k = 1; k <= 16; k++) {
      const m = cruceM(k);
      if (!m) { raros.push(`falta master-cruce-${k}`); continue; }
      if (coincide(m, esperado(k))) yaBien++;
      else if (coincide(m, esperado(17 - k))) alReves++;
      else raros.push(`master-cruce-${k}: B=${m.playerBId ?? m.slotB}`);
    }
    if (yaBien === 16) { console.log(`✅ Master espejo (circuito ${c.id}): los cruces ya estan bien`); continue; }
    if (raros.length > 0 || alReves !== 16) { console.log(`⚠️  Master espejo (circuito ${c.id}): no coincide con lo esperado, no se toca nada. bien=${yaBien} alReves=${alReves} ${raros.join(' | ')}`); continue; }

    const empezados = master.filter((m: any) => !!m.result || (m.sets?.length ?? 0) > 0 || !['pendiente', 'asignado', 'en_juego'].includes(m.status));
    if (empezados.length > 0) { console.log(`⚠️  Master espejo (circuito ${c.id}): hay cruces de Master con resultado, no se toca nada (${empezados.map((m: any) => m.serieId).join(', ')})`); continue; }

    await prisma.$transaction(Array.from({ length: 16 }, (_, i) => {
      const k = i + 1; const m = cruceM(k); const e = esperado(k);
      const completo = !!m.playerAId && !!e.playerBId;
      const status = m.status === 'en_juego' ? 'en_juego' : (m.tableId ? 'asignado' : 'pendiente');
      return prisma.match.update({ where: { id: m.id }, data: { playerBId: e.playerBId, slotB: e.slotB, status: completo ? status : (m.tableId ? 'asignado' : 'pendiente') } as any });
    }));
    console.log(`✏️  Master espejo (circuito ${c.id}): corregidos los 16 cruces (Master k vs ganador del cruce con Primera Nacional k)`);
  }
}
