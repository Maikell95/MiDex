// Construye el SET COMPLETO de un miembro (movimientos, habilidad, naturaleza, EVs, objeto,
// tera) a partir de los datos competitivos: set publicado de Smogon o, si no hay, sintetizado
// desde el uso (ver getCompetitive). Se usa en el "Armar automático" para dejar el equipo
// listo para combatir, no solo las especies. Garantiza SIEMPRE habilidad y naturaleza.
import { abilityList, toId } from '../utils';
import { HAZARD_SETTER_IDS, type MemberSet, type MoveRef } from '../team';
import type { DexEntry, StatKey } from '../types';
import { getCompetitive } from './competitive';
import { loadMoves } from './dex';
import { loadMoveNamesEs } from './i18n';

const asArr = (x?: string | string[]) => (Array.isArray(x) ? x : x ? [x] : []);

// Resuelve la generación de un formato (gen9ou -> 9) para el Poder Oculto y datos de movs.
export async function buildMemberSet(
  entry: DexEntry,
  format: string,
  takenHazards?: Set<string>,
): Promise<MemberSet | null> {
  const [comp, moves, moveEs] = await Promise.all([
    getCompetitive(entry.name, format),
    loadMoves(),
    loadMoveNamesEs().catch(() => new Map<number, { name: string }>()),
  ]);
  const set = comp.sets ? Object.values(comp.sets)[0] : undefined;
  if (!set) return null;

  const statMoves = Object.entries(comp.stat?.moves ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([n]) => n);

  const toRef = (name: string): MoveRef => {
    if (/^hidden\s*power/i.test(name)) {
      const t = name.replace(/^hidden\s*power/i, '').trim().toLowerCase();
      return { id: 'hiddenpower', name: 'Poder Oculto', type: t };
    }
    const id = toId(name);
    const mv = moves[id];
    const es = mv ? moveEs.get(mv.num)?.name : undefined;
    return { id, name: es ?? name, type: mv?.type?.toLowerCase() ?? '' };
  };

  const chosen: MoveRef[] = [];
  const used = new Set<string>();
  const add = (name: string): boolean => {
    if (chosen.length >= 4) return false;
    const id = toId(name);
    if (!id || used.has(id)) return false;
    if (HAZARD_SETTER_IDS.has(id) && takenHazards?.has(id)) return false; // no repetir la misma trampa
    chosen.push(toRef(name));
    used.add(id);
    if (HAZARD_SETTER_IDS.has(id)) takenHazards?.add(id);
    return true;
  };

  for (const slot of set.moves) {
    if (chosen.length >= 4) break;
    for (const name of asArr(slot)) if (add(name)) break;
  }
  // Rellena huecos con los movimientos más usados (si se descartó algún duplicado de trampa).
  for (const name of statMoves) {
    if (chosen.length >= 4) break;
    const low = name.toLowerCase();
    if (low === 'nothing' || low === 'other') continue;
    add(name);
  }

  const evs = (Array.isArray(set.evs) ? set.evs[0] : set.evs) ?? {};
  return {
    moves: [chosen[0] ?? null, chosen[1] ?? null, chosen[2] ?? null, chosen[3] ?? null],
    evs: evs as Partial<Record<StatKey, number>>,
    ivs: {},
    // Smogon omite la habilidad cuando el Pokémon tiene una sola: usamos la principal.
    ability: asArr(set.ability)[0] ?? abilityList(entry)[0]?.name,
    nature: asArr(set.nature)[0] ?? 'Hardy',
    item: asArr(set.item)[0],
    tera: asArr(set.teratypes)[0]?.toLowerCase(),
    level: 100,
  };
}
