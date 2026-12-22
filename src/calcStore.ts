// Estado compartido de la calculadora de daño.
//
// Vive fuera de la pantalla para que lo que se cargue en la calculadora NO se pierda al
// salir de ella: se puede volver al equipo, elegir otro Pokémon y mandarlo al otro puesto
// sin tener que rellenar nada de nuevo. Lo usan la propia calculadora y los equipos
// ("Enviar a la calculadora"), y aguanta mientras la app esté abierta.

import { useEffect, useState } from 'react';
import { Generations } from '@smogon/calc';
import { loadMoves } from './api/dex';
import { loadItemIndex, resolveItem } from './api/itemIndex';
import type { TeamMember } from './team';
import type { DexEntry, StatKey } from './types';
import { toId } from './utils';

export interface CalcSide {
  name: string;
  entry?: DexEntry;
  level: number;
  nature: string;
  evs: Partial<Record<StatKey, number>>;
  ivs?: Partial<Record<StatKey, number>>; // sin valor = 31
  item?: string; // nombre del objeto en el motor (inglés)
  ability?: string;
  tera?: string; // tipo Tera activo (minúscula), undefined = sin teracristalizar
  status?: string; // '' = sano; 'brn' | 'par' | 'psn' | 'tox' | 'slp' | 'frz'
  boosts?: Partial<Record<StatKey, number>>; // niveles de característica -6..+6
}

// Movimiento seleccionado para el cálculo (varios a la vez, con opciones por mov).
export interface SelMove { name: string; hpType?: string; hits?: number }

export interface CalcField {
  weather?: string;
  terrain?: string;
  sr?: boolean;
  spikes?: number;
  reflect?: boolean;
  lightScreen?: boolean;
  auroraVeil?: boolean;
}

export const emptySide = (): CalcSide => ({ name: '', level: 100, nature: 'Quirky', evs: {} });

interface CalcState {
  attacker: CalcSide;
  defender: CalcSide;
  moves: SelMove[];
  movesFor: string; // atacante al que pertenecen `moves` (si cambia el atacante, se vacían)
  field: CalcField;
  crit: boolean;
}

let state: CalcState = {
  attacker: emptySide(),
  defender: emptySide(),
  moves: [],
  movesFor: '',
  field: {},
  crit: false,
};
const listeners = new Set<() => void>();

export function getCalcState(): CalcState {
  return state;
}

export function setCalcState(patch: Partial<CalcState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

// Hook tipo useState enlazado a una clave del estado compartido.
export function useCalcValue<K extends keyof CalcState>(
  key: K,
): [CalcState[K], (v: CalcState[K] | ((prev: CalcState[K]) => CalcState[K])) => void] {
  const [value, setValue] = useState(state[key]);
  useEffect(() => {
    const l = () => setValue(state[key]);
    listeners.add(l);
    l(); // por si cambió entre el render y la suscripción
    return () => {
      listeners.delete(l);
    };
  }, [key]);
  const set = (v: CalcState[K] | ((prev: CalcState[K]) => CalcState[K])) => {
    const next = typeof v === 'function' ? (v as (p: CalcState[K]) => CalcState[K])(state[key]) : v;
    setCalcState({ [key]: next } as Partial<CalcState>);
  };
  return [value, set];
}

// --- Enviar un miembro de equipo a la calculadora ---

const GEN = Generations.get(9);
const ITEM_NAME_BY_ID = new Map<string, string>();
for (const it of GEN.items) ITEM_NAME_BY_ID.set(it.id, it.name);

export type CalcRole = 'attacker' | 'defender';

// Convierte el set del miembro (naturaleza, EVs, IVs, objeto, habilidad, tera y movimientos)
// al formato de la calculadora y lo coloca en el puesto elegido. Si va de atacante, sus
// movimientos de daño quedan ya seleccionados.
export async function sendMemberToCalc(member: TeamMember, role: CalcRole, teamLevel = 100): Promise<void> {
  const set = member.set;
  const [itemIdx, movesData] = await Promise.all([loadItemIndex().catch(() => null), loadMoves().catch(() => null)]);

  // El objeto puede estar guardado en inglés (sets recomendados) o en español (selector).
  let item: string | undefined;
  if (set?.item) {
    const slug = resolveItem(itemIdx, set.item)?.slug;
    item = (slug && ITEM_NAME_BY_ID.get(toId(slug))) || ITEM_NAME_BY_ID.get(toId(set.item));
  }

  const side: CalcSide = {
    name: member.entry.name,
    entry: member.entry,
    level: teamLevel, // el nivel lo marca el equipo (igual que las stats del editor de equipos)
    nature: set?.nature ?? 'Quirky',
    evs: { ...(set?.evs ?? {}) },
    ivs: { ...(set?.ivs ?? {}) },
    item,
    ability: set?.ability,
    tera: undefined, // la teracristalización se activa a mano en la calculadora (como en combate)
    status: '',
    boosts: {},
  };

  if (role === 'defender') {
    setCalcState({ defender: side });
    return;
  }

  // Atacante: sus movimientos que hacen daño, ya seleccionados (máx. 4).
  const moves: SelMove[] = [];
  for (const mv of set?.moves ?? []) {
    if (!mv) continue;
    const id = mv.id;
    const hp = /^hiddenpower([a-z]+?)\d*$/.exec(id);
    if (hp && hp[1]) {
      moves.push({ name: 'Hidden Power', hpType: hp[1] });
      continue;
    }
    const data = movesData?.[id];
    if (!data || data.category === 'Status') continue;
    const mh = data.multihit;
    const hits = Array.isArray(mh) ? Math.min(mh[1], Math.max(mh[0], 3)) : typeof mh === 'number' ? mh : undefined;
    moves.push({ name: data.name, hits, hpType: /hidden\s*power/i.test(data.name) ? 'ice' : undefined });
  }
  setCalcState({ attacker: side, moves: moves.slice(0, 4), movesFor: side.name });
}
