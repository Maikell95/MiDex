// Núcleo de combate: convierte los equipos del team builder al formato del motor
// (@pkmn/sim) y controla una batalla local (jugador vs IA), exponiendo un estado
// observable y aceptando las decisiones del jugador.

import { BattleStreams, RandomPlayerAI, Teams } from '@pkmn/sim';
import { loadMoves, loadPokedex } from './dex';
import { loadItemIndex, resolveItem } from './itemIndex';
import type { MemberSet, SavedTeam } from '../team';
import { defensiveMultipliers } from '../typeChart';
import { formatName } from '../utils';
import type { Moves, Pokedex, StatKey } from '../types';

const toId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// Nombres de característica y estado en español (para el registro de combate).
const STAT_ES: Record<string, string> = {
  atk: 'El Ataque', def: 'La Defensa', spa: 'El At. Especial', spd: 'La Def. Especial',
  spe: 'La Velocidad', accuracy: 'La Precisión', evasion: 'La Evasión', spc: 'El Especial',
};
const STATUS_FULL_ES: Record<string, string> = {
  brn: 'quemado', par: 'paralizado', psn: 'envenenado', tox: 'gravemente envenenado', slp: 'dormido', frz: 'congelado',
};
// Habilidades que ANULAN por completo un tipo de movimiento (para que la IA no ataque en balde,
// p. ej. Levitación bloquea Tierra en un Pokémon eléctrico como Rotom).
const ABILITY_IMMUNE: Record<string, string> = {
  levitate: 'ground', eartheater: 'ground',
  flashfire: 'fire', wellbakedbody: 'fire',
  waterabsorb: 'water', stormdrain: 'water', dryskin: 'water',
  voltabsorb: 'electric', lightningrod: 'electric', motordrive: 'electric',
  sapsipper: 'grass',
};

const STATS: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// --- Sprites de combate estilo Showdown (GIF animado + fallbacks) ---
const SD = 'https://play.pokemonshowdown.com/sprites';
// spriteid de Showdown: base sin guiones ("Great Tusk"->"greattusk"), formas con guion
// ("Landorus-Therian"->"landorus-therian", "Charizard-Mega-X"->"charizard-megax").
function spriteId(name: string): string {
  const toId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const i = name.indexOf('-');
  return i < 0 ? toId(name) : `${toId(name.slice(0, i))}-${toId(name.slice(i + 1))}`;
}
// Candidatos: animado (gen5ani) -> estático gen5 -> dex (siempre existe). `back` = de espaldas (el tuyo).
// `gmax` antepone el sprite Gigantamax (si la especie lo tiene; si no, cae al normal).
export function battleSpriteCandidates(name: string, back = false, gmax = false): string[] {
  const slug = spriteId(name);
  const normal = back
    ? [`${SD}/gen5ani-back/${slug}.gif`, `${SD}/gen5-back/${slug}.png`, `${SD}/gen5/${slug}.png`, `${SD}/dex/${slug}.png`]
    : [`${SD}/gen5ani/${slug}.gif`, `${SD}/gen5/${slug}.png`, `${SD}/dex/${slug}.png`];
  if (gmax) {
    const g = spriteId(`${name}-Gmax`);
    return [`${SD}/gen5/${g}.png`, `${SD}/gen5ani/${g}.gif`, ...normal]; // Gmax estático primero; normal de respaldo
  }
  return normal;
}
const moveId = (m: { id: string; type: string }) =>
  m.id === 'hiddenpower' && m.type ? `hiddenpower${m.type}` : m.id;

// --- Conversión de un SavedTeam de MiDex al packed team de Showdown ---
export async function teamToPacked(team: SavedTeam): Promise<{ packed: string; playable: number }> {
  const idx = await loadItemIndex().catch(() => null);
  const level = team.level || 100;

  const sets = team.members
    .filter((m) => m.set && (m.set.moves ?? []).some(Boolean))
    .map((m) => {
      const s = m.set as MemberSet;
      const item = (idx ? resolveItem(idx, s.item)?.slug : undefined) ?? s.item ?? '';
      const evs: Record<string, number> = {};
      const ivs: Record<string, number> = {};
      for (const k of STATS) {
        evs[k] = s.evs[k] ?? 0;
        ivs[k] = s.ivs[k] ?? 31;
      }
      return {
        name: m.entry.name,
        species: m.entry.name,
        item,
        ability: s.ability ?? Object.values(m.entry.abilities)[0] ?? '',
        moves: (s.moves.filter(Boolean) as { id: string; type: string }[]).map(moveId),
        nature: s.nature ?? 'Hardy',
        evs,
        ivs,
        gender: '',
        level: s.level || level,
        teraType: s.tera ? cap(s.tera) : undefined,
      };
    });

  return { packed: Teams.pack(sets as never), playable: sets.length };
}

// Empaqueta un equipo en texto de Showdown (para rivales de muestra / import).
export function packShowdown(text: string): string {
  const t = Teams.import(text);
  return t ? Teams.pack(t) : '';
}

// Rival de muestra para el modo práctica (Fase 1).
export const SAMPLE_OPPONENT = `Kingambit @ Leftovers
Ability: Supreme Overlord
Tera Type: Fairy
EVs: 252 HP / 252 Atk
Adamant Nature
- Kowtow Cleave
- Iron Head
- Sucker Punch
- Swords Dance

Great Tusk @ Booster Energy
Ability: Protosynthesis
Tera Type: Ground
EVs: 252 Atk / 4 Def / 252 Spe
Jolly Nature
- Headlong Rush
- Close Combat
- Ice Spinner
- Rapid Spin

Dragapult @ Choice Specs
Ability: Infiltrator
Tera Type: Ghost
EVs: 252 SpA / 4 Def / 252 Spe
Timid Nature
- Shadow Ball
- Draco Meteor
- Flamethrower
- U-turn`;

// --- Estado de la batalla que consume la UI ---
export interface BattleMon {
  name: string; // nombre visible
  hp: number; // PS actuales (reales, de ambos lados vía stream omnisciente)
  maxhp: number; // PS máximos reales
  status?: string; // brn, par, slp, psn, tox, frz
  fainted: boolean;
  tera?: string; // tipo Tera activo (si teracristalizado)
  dynamax?: boolean; // dinamaxizado
  boosts?: Record<string, number>; // cambios de estadística activos (atk/def/spa/spd/spe/accuracy/evasion → -6..+6)
}

// Gimmick disponible este turno (según la generación del combate).
export type GimmickKind = 'tera' | 'dynamax' | 'mega' | 'zmove';
export interface Gimmick { kind: GimmickKind; label: string }
export interface MoveOption {
  name: string;
  id: string;
  pp: number;
  maxpp: number;
  disabled: boolean;
  type?: string;
}
export interface BattleState {
  turn: number;
  myActive?: BattleMon;
  oppActive?: BattleMon;
  myTeam: BattleMon[]; // los 6 (para cambios)
  moves: MoveOption[]; // movimientos legales del activo
  canSwitch: number[]; // índices (1-based) a los que se puede cambiar
  gimmick: Gimmick | null; // gimmick disponible este turno (tera/dinamax/mega/z)
  forceSwitch: boolean; // hay que cambiar (debilitado)
  log: string[]; // registro legible de la batalla
  waiting: boolean; // esperando al motor / rival
  ended: boolean;
  winner?: string;
}

// El request de Showdown usa `move` para el nombre visible del movimiento (no `name`).
interface RawMove {
  move: string;
  id: string;
  pp: number;
  maxpp: number;
  target?: string;
  disabled?: boolean;
}
interface RawActive {
  moves: RawMove[];
  canTerastallize?: string;
  canDynamax?: boolean;
  canMegaEvo?: boolean;
  canZMove?: unknown[];
  maxMoves?: { maxMoves?: Array<{ move: string; target?: string }> }; // movs Max al dinamaxar
}
interface RawReq {
  active?: RawActive[];
  side: { pokemon: Array<{ ident: string; details: string; condition: string; active?: boolean }> };
  forceSwitch?: boolean[];
  teamPreview?: boolean;
}

const parseCondition = (c: string): { hp: number; maxhp: number; status?: string; fainted: boolean } => {
  if (c === '0 fnt' || c.startsWith('0 ')) return { hp: 0, maxhp: 0, status: undefined, fainted: true };
  const [hpPart, status] = c.split(' ');
  const [cur, max] = hpPart.split('/').map((n) => parseInt(n, 10));
  return { hp: cur || 0, maxhp: max || 100, status: status || undefined, fainted: false };
};
const nameFromDetails = (d: string) => d.split(',')[0];
const nameFromIdent = (i: string) => i.split(': ').slice(1).join(': ');

// IA con noción de matchup: elige el mejor golpe (potencia × STAB × efectividad vs el activo
// rival) y, si su Pokémon está en desventaja (recibe daño super efectivo y no golpea fuerte),
// CAMBIA al que mejor le hace frente. Usa también el gimmick disponible.
interface AiMove { move: string; id: string; disabled?: boolean }
interface AiMon { details: string; condition: string; active?: boolean }
interface AiReq {
  wait?: boolean;
  teamPreview?: boolean;
  forceSwitch?: boolean[];
  active?: Array<{ moves: AiMove[]; trapped?: boolean; canMegaEvo?: boolean; canDynamax?: boolean; canTerastallize?: string }>;
  side?: { pokemon: AiMon[] };
}
// Movimiento con los metadatos extra que trae moves.json (no están en el tipo base MoveEntry).
type RichMove = Moves[string] & {
  boosts?: Record<string, number>;
  heal?: [number, number];
  status?: string;
  sideCondition?: string;
  volatileStatus?: string;
  self?: { boosts?: Record<string, number>; volatileStatus?: string };
  target?: string;
};
type AiActive = NonNullable<AiReq['active']>[number];

export class SmartPlayer extends RandomPlayerAI {
  private dex: Pokedex;
  private movesData: Moves;
  constructor(stream: ConstructorParameters<typeof RandomPlayerAI>[0], dex: Pokedex, moves: Moves) {
    super(stream);
    this.dex = dex;
    this.movesData = moves;
  }
  private lastSpecies(prefix: string): string | undefined {
    const log = (this as unknown as { log: string[] }).log;
    for (let i = log.length - 1; i >= 0; i--) {
      const l = log[i];
      if (l.startsWith(`|switch|${prefix}`) || l.startsWith(`|drag|${prefix}`) || l.startsWith(`|replace|${prefix}`)) {
        return nameFromDetails(l.split('|')[3] ?? '');
      }
    }
    return undefined;
  }
  private typesOf(species?: string): string[] {
    const e = species ? this.dex[toId(species)] : undefined;
    return (e?.types ?? []).map((t) => t.toLowerCase());
  }
  private oppTypes(): string[] {
    return this.typesOf(this.lastSpecies('p1a')); // el rival de la IA es el jugador (p1)
  }
  // Máx. multiplicador del STAB rival contra estos tipos (cuánto daño "entra").
  private incoming(defTypes: string[]): number {
    const opp = this.oppTypes();
    if (!opp.length || !defTypes.length) return 1;
    let m = 0;
    for (const a of opp) { const e = defensiveMultipliers(defTypes)[a] ?? 1; if (e > m) m = e; }
    return m;
  }
  private aliveSwitches(pokemon: AiMon[]): number[] {
    const out: number[] = [];
    for (let i = 0; i < pokemon.length; i++) {
      const p = pokemon[i];
      if (p && !p.active && !p.condition.endsWith(' fnt') && p.condition !== '0 fnt') out.push(i + 1);
    }
    return out;
  }
  private bestSwitch(slots: number[], pokemon: AiMon[]): number {
    const oppT = this.oppTypes();
    let best = slots[0];
    let bs = -Infinity;
    for (const s of slots) {
      const t = this.typesOf(nameFromDetails(pokemon[s - 1].details));
      const inc = this.incoming(t); // menos daño recibido = mejor
      let off = 1;
      for (const at of t) { const e = oppT.length ? defensiveMultipliers(oppT)[at] ?? 1 : 1; if (e > off) off = e; }
      const sc = -inc * 2 + (off >= 2 ? 1 : 0);
      if (sc > bs) { bs = sc; best = s; }
    }
    return best;
  }
  private baseStat(species: string | undefined, key: 'atk' | 'def' | 'spa' | 'spd' | 'spe' | 'hp'): number {
    const bs = species ? this.dex[toId(species)]?.baseStats : undefined;
    return (bs?.[key] as number) ?? 100;
  }
  // Estadística real aproximada a nivel 100: con inversión (252 EV) o neutra (0 EV). Es una
  // estimación para pesar el daño/KO sin conocer el set exacto del rival.
  private stat100(base: number, invested: boolean): number { return invested ? 2 * base + 100 : 2 * base + 36; }
  private hp100(base: number): number { return 2 * base + 110; }

  // ¿soy más rápido que el rival? (proxy por velocidad base; ignora EVs/objetos/parálisis).
  private fasterThanOpp(mySpecies?: string): number {
    const mine = this.baseStat(mySpecies, 'spe');
    const opp = this.baseStat(this.lastSpecies('p1a'), 'spe');
    return mine > opp ? 1 : mine < opp ? -1 : 0;
  }
  // Última condición de PS del rival (p1a) desde el log -> fracción 0..1.
  private oppHpFrac(): number {
    const log = (this as unknown as { log: string[] }).log;
    for (let i = log.length - 1; i >= 0; i--) {
      const l = log[i];
      if (/^\|(switch|drag|replace|-damage|-heal|-sethp)\|p1a/.test(l)) {
        const cond = l.split('|').pop() ?? '';
        if (/0 fnt/.test(cond)) return 0;
        const m = cond.match(/(\d+)\/(\d+)/);
        if (m) return Math.max(0, Math.min(1, parseInt(m[1], 10) / (parseInt(m[2], 10) || 100)));
      }
    }
    return 1;
  }
  private latestTurn(): number {
    const log = (this as unknown as { log: string[] }).log;
    for (let i = log.length - 1; i >= 0; i--) { const m = log[i].match(/^\|turn\|(\d+)/); if (m) return parseInt(m[1], 10); }
    return 1;
  }
  // ¿Ya está puesto este hazard en el lado del rival (p1)? (la IA es p2, sus hazards van a p1).
  private hazardOnOpp(sideCond: string): boolean {
    const want = toId(sideCond);
    const log = (this as unknown as { log: string[] }).log;
    return log.some((l) => /^\|-sidestart\|p1/.test(l) && toId(l.split('|').pop() ?? '').includes(want));
  }
  // ¿El rival (p1a) ya tiene un estado (brn/par/tox/slp/frz)?
  private oppHasStatus(): boolean {
    const log = (this as unknown as { log: string[] }).log;
    for (let i = log.length - 1; i >= 0; i--) {
      const l = log[i];
      if (/^\|-curestatus\|p1a/.test(l)) return false;
      if (/^\|(switch|drag|replace)\|p1a/.test(l)) return / (brn|par|tox|psn|slp|frz)\b/.test(l.split('|').pop() ?? '');
      if (/^\|-status\|p1a/.test(l)) return true;
    }
    return false;
  }
  // Daño estimado como FRACCIÓN de los PS máximos del rival (para rankear golpes y detectar KO).
  private estDmgFrac(mv: RichMove, myTypes: string[], oppT: string[], mySpecies?: string): number {
    if (!mv.basePower || mv.category === 'Status') return 0;
    const type = mv.type.toLowerCase();
    const eff = oppT.length ? defensiveMultipliers(oppT)[type] ?? 1 : 1;
    if (eff === 0) return 0;
    const immF = this.abilityImmunityFactor(type, eff);
    if (immF === 0) return 0;
    const oppSpecies = this.lastSpecies('p1a');
    const phys = mv.category === 'Physical';
    const A = this.stat100(this.baseStat(mySpecies, phys ? 'atk' : 'spa'), true);
    const D = this.stat100(this.baseStat(oppSpecies, phys ? 'def' : 'spd'), false);
    const Hopp = this.hp100(this.baseStat(oppSpecies, 'hp'));
    const hits = Array.isArray(mv.multihit) ? mv.multihit[0] : (mv.multihit ?? 1);
    const bp = mv.basePower * (hits || 1);
    const stab = myTypes.includes(type) ? 1.5 : 1;
    const acc = typeof mv.accuracy === 'number' ? mv.accuracy / 100 : 1;
    const dmg = (0.84 * bp * (A / D) + 2) * stab * eff * immF;
    return (dmg / Hopp) * acc;
  }
  // Valor de un movimiento de estado según la situación (0 = inútil ahora).
  private scoreStatus(mv: RichMove, myHp: number, incoming: number, faster: number, turn: number): number {
    // Curación (Roost/Recover/Síntesis…): útil si estoy tocado y el rival no me va a tumbar ya.
    if (mv.heal && mv.target === 'self') return myHp < 0.55 && incoming < 2 ? 0.5 + (0.55 - myHp) : (myHp < 0.4 ? 0.45 : 0);
    // Setup (boosts a uno mismo): solo si es seguro (el rival no pega fuerte) y estoy sano.
    const selfBoost = mv.boosts && (mv.target === 'self' || !mv.target) ? mv.boosts : mv.self?.boosts;
    if (selfBoost && Object.values(selfBoost).some((v) => (v ?? 0) > 0)) {
      if (myHp > 0.6 && incoming < 2) return 0.5 + (faster > 0 ? 0.15 : 0);
      return 0;
    }
    // Hazards (Trampa Rocas/Púas…): pronto y si no están puestos.
    if (mv.sideCondition && mv.target === 'foeSide') return !this.hazardOnOpp(mv.sideCondition) && turn <= 3 ? 0.6 : 0;
    // Estado al rival (quemar/paralizar/envenenar): si aún no tiene estado.
    if (mv.status && mv.target !== 'self') return !this.oppHasStatus() ? 0.4 : 0;
    return 0;
  }
  // Posibles habilidades del rival (todas las que puede tener su especie), en id.
  private oppAbilityIds(): string[] {
    const s = this.lastSpecies('p1a');
    const e = s ? this.dex[toId(s)] : undefined;
    if (!e?.abilities) return [];
    return Object.values(e.abilities).filter(Boolean).map((a) => toId(String(a)));
  }
  // Factor por inmunidades de habilidad: 0 = seguro inmune (evítalo), 0.25 = puede serlo (riesgo), 1 = normal.
  private abilityImmunityFactor(type: string, eff: number): number {
    const abils = this.oppAbilityIds();
    if (!abils.length) return 1;
    // Superguarda (Wonder Guard): solo le entran golpes supereficaces.
    if (eff < 2 && abils.includes('wonderguard')) return abils.length === 1 ? 0 : 0.25;
    const immune = abils.filter((a) => ABILITY_IMMUNE[a] === type);
    if (!immune.length) return 1;
    // Si TODAS sus habilidades posibles dan inmunidad a este tipo -> inmune seguro; si solo alguna -> riesgo.
    return immune.length === abils.length ? 0 : 0.25;
  }
  // Daño esperado de un golpe como fracción de los PS máximos del rival (0 si no daña o es inmune).
  private scoreMove(m: AiMove, myTypes: string[], oppT: string[], mySpecies?: string): number {
    const mv = this.movesData[m.id] as RichMove | undefined;
    if (!mv) return 0;
    return this.estDmgFrac(mv, myTypes, oppT, mySpecies);
  }
  // Fracción de PS propios del Pokémon activo (desde la condición de la petición).
  private activeHpFrac(pokemon: AiMon[]): number {
    const a = pokemon.find((p) => p.active);
    if (!a || /0 fnt/.test(a.condition)) return a ? 0 : 1;
    const m = a.condition.match(/(\d+)\/(\d+)/);
    return m ? Math.max(0, Math.min(1, parseInt(m[1], 10) / (parseInt(m[2], 10) || 1))) : 1;
  }
  // Elección con azar ponderado (peso ∝ valor²): casi siempre la mejor opción, pero no 100% predecible.
  private weightedPick<T extends { w: number }>(arr: T[]): T {
    const weights = arr.map((c) => Math.max(0.0001, c.w) ** 2);
    const total = weights.reduce((s, w) => s + w, 0);
    let r = Math.random() * total;
    for (let i = 0; i < arr.length; i++) { r -= weights[i]; if (r <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  // Emite la orden del movimiento añadiendo el gimmick disponible (mega/dinamax/tera).
  private emit(moveCmd: string, active: AiActive, mv?: RichMove): void {
    let choice = moveCmd;
    if (active.canMegaEvo) choice += ' mega';
    else if (active.canDynamax) choice += ' dynamax';
    else if (active.canTerastallize && mv && toId(mv.type) === toId(active.canTerastallize)) choice += ' terastallize';
    this.choose(choice);
  }

  receiveRequest(rawRequest: Parameters<RandomPlayerAI['receiveRequest']>[0]): void {
    const request = rawRequest as unknown as AiReq;
    if (request.wait) return;
    if (request.teamPreview) return this.choose('default');
    const pokemon = request.side?.pokemon ?? [];

    if (request.forceSwitch) {
      const alive = this.aliveSwitches(pokemon);
      return this.choose(`switch ${alive.length ? this.bestSwitch(alive, pokemon) : 1}`);
    }

    const active = request.active?.[0];
    if (!active) return this.choose('default');
    const myMon = pokemon.find((p) => p.active);
    const legal = (active.moves ?? []).map((m, i) => ({ m, i: i + 1 })).filter((x) => !x.m.disabled);
    const canSwitch = active.trapped ? [] : this.aliveSwitches(pokemon);
    const mySpecies = myMon ? nameFromDetails(myMon.details) : undefined;
    const myTypes = this.typesOf(mySpecies);
    const oppT = this.oppTypes();

    if (!legal.length) return this.choose(canSwitch.length ? `switch ${this.bestSwitch(canSwitch, pokemon)}` : 'default');

    const myHp = this.activeHpFrac(pokemon);
    const oppHp = this.oppHpFrac();
    const faster = this.fasterThanOpp(mySpecies);
    const turn = this.latestTurn();
    const incoming = myTypes.length ? this.incoming(myTypes) : 1;

    // Golpes legales ordenados por daño estimado (fracción de PS del rival).
    const damaging = legal
      .map((x) => ({ x, frac: this.scoreMove(x.m, myTypes, oppT, mySpecies), mv: this.movesData[x.m.id] as RichMove | undefined }))
      .filter((d) => d.mv && d.mv.category !== 'Status' && d.mv.basePower);
    damaging.sort((a, b) => b.frac - a.frac);
    const best = damaging[0];

    // 1) KO disponible: rematar sin malgastar turnos. Entre los que matan, prioriza prioridad y precisión.
    if (best && oppHp > 0 && best.frac >= oppHp) {
      const killers = damaging.filter((d) => d.frac >= oppHp);
      killers.sort((a, b) => ((b.mv!.priority ?? 0) - (a.mv!.priority ?? 0)) || (b.frac - a.frac));
      return this.emit(`move ${killers[0].x.i}`, active, killers[0].mv);
    }

    // 2) ¿cambiar? Amenazado (entra x2+), no golpeo fuerte y hay un pivote que recibe menos.
    if (canSwitch.length && incoming >= 2 && (!best || best.frac < 0.4)) {
      const slot = this.bestSwitch(canSwitch, pokemon);
      const switchInTypes = this.typesOf(nameFromDetails(pokemon[slot - 1].details));
      if (this.incoming(switchInTypes) < incoming) return this.choose(`switch ${slot}`);
    }

    // 3) Todos los golpes anulados (p. ej. solo ataques de Tierra contra Levitación): cambiar.
    if (damaging.length && (!best || best.frac <= 0) && canSwitch.length) {
      return this.choose(`switch ${this.bestSwitch(canSwitch, pokemon)}`);
    }

    // 4) Mejor movimiento de estado útil (setup/hazard/recuperación/estado).
    let bestStatus: { i: number; val: number } | null = null;
    for (const x of legal) {
      const mv = this.movesData[x.m.id] as RichMove | undefined;
      if (!mv || mv.category !== 'Status') continue;
      const val = this.scoreStatus(mv, myHp, incoming, faster, turn);
      if (val > 0 && (!bestStatus || val > bestStatus.val)) bestStatus = { i: x.i, val };
    }

    // 5) Elegir entre el mejor golpe y el mejor estado, con algo de azar ponderado.
    const candidates: { i: number; w: number; mv?: RichMove }[] = [];
    if (best) for (const d of damaging) if (d.frac >= best.frac * 0.85) candidates.push({ i: d.x.i, w: d.frac, mv: d.mv });
    if (bestStatus && (!best || bestStatus.val > best.frac)) candidates.push({ i: bestStatus.i, w: bestStatus.val + 0.3 });

    if (!candidates.length) {
      const fb = best ?? { x: legal[0], mv: this.movesData[legal[0].m.id] as RichMove | undefined };
      return this.emit(`move ${fb.x.i}`, active, fb.mv);
    }
    const chosen = this.weightedPick(candidates);
    return this.emit(`move ${chosen.i}`, active, chosen.mv);
  }
}

export class BattleController {
  private streams: ReturnType<typeof BattleStreams.getPlayerStreams> | null = null;
  private hpBySide: Record<string, { hp: number; max: number }> = {}; // p1a/p2a -> PS actuales (para el daño)
  private movesData: Moves | null = null; // para nombrar los movs Max al dinamaxar
  // Traductor de nombre de movimiento (inglés -> español); lo inyecta la pantalla.
  translateMove: (english: string) => string = (n) => n;
  private state: BattleState = {
    turn: 0, myTeam: [], moves: [], canSwitch: [], gimmick: null,
    forceSwitch: false, log: [], waiting: true, ended: false,
  };
  onUpdate: (s: BattleState) => void = () => {};

  getState() {
    return this.state;
  }

  private emit() {
    this.onUpdate({ ...this.state });
  }

  // Inicia una batalla: mi equipo (packed) vs el rival (packed), gestionado por una IA que
  // maximiza el daño. Leemos el stream omnisciente (PS reales de ambos) + el de jugador (p1).
  async start(myPacked: string, oppPacked: string, formatid = 'gen9customgame', myName = 'Tú', oppName = 'Rival') {
    const streams = BattleStreams.getPlayerStreams(new BattleStreams.BattleStream());
    this.streams = streams;

    const [dex, moves] = await Promise.all([loadPokedex(), loadMoves()]);
    this.movesData = moves;
    const ai = new SmartPlayer(streams.p2, dex, moves);
    void ai.start();

    this.readLog(streams.omniscient); // registro con PS reales de ambos lados
    this.readReq(streams.p1); // peticiones (mis decisiones)

    void streams.omniscient.write(
      `>start ${JSON.stringify({ formatid })}\n` +
        `>player p1 ${JSON.stringify({ name: myName, team: myPacked })}\n` +
        `>player p2 ${JSON.stringify({ name: oppName, team: oppPacked })}`,
    );
  }

  // Solo las peticiones del jugador (p1): movimientos legales, cambios, roster.
  private async readReq(stream: { [Symbol.asyncIterator](): AsyncIterator<string> }) {
    for await (const chunk of stream) {
      for (const line of String(chunk).split('\n')) {
        const parts = line.split('|');
        if (parts[1] === 'request' && parts[2]) {
          try {
            this.applyRequest(JSON.parse(parts[2]) as RawReq);
          } catch {
            /* request de espera vacío */
          }
        }
      }
      this.emit();
    }
  }

  private async readLog(stream: { [Symbol.asyncIterator](): AsyncIterator<string> }) {
    // Ritmo por evento: revelamos el turno poco a poco (mov -> daño -> debilitado) con una
    // pequeña pausa, para que la barra de vida alcance a animarse y "no sea tan rápido todo".
    const PACED = new Set(['move', '-damage', '-heal', 'faint', 'switch', 'drag', '-terastallize', 'detailschange', '-formechange', '-start', '-end', '-miss', '-fail', '-immune', '-boost', '-unboost', '-status', 'cant']);
    for await (const chunk of stream) {
      for (const line of String(chunk).split('\n')) {
        this.handleLine(line);
        if (PACED.has(line.split('|')[1])) {
          this.emit();
          await sleep(line.split('|')[1] === '-damage' || line.split('|')[1] === 'faint' ? 550 : 350);
        }
      }
      this.emit();
    }
  }

  private handleLine(line: string) {
    if (!line.startsWith('|')) return;
    const parts = line.split('|');
    const tag = parts[1];

    switch (tag) {
      case 'turn':
        this.state.turn = parseInt(parts[2], 10) || this.state.turn;
        this.state.log.push(`— Turno ${this.state.turn} —`);
        break;
      case 'switch':
      case 'drag':
      case 'replace': {
        const key = parts[2].slice(0, 3); // p1a / p2a
        const cond = parseCondition(parts[4] ?? '100/100');
        const name = nameFromDetails(parts[3] ?? nameFromIdent(parts[2]));
        const hp = cond.fainted ? 0 : cond.hp;
        this.hpBySide[key] = { hp, max: cond.maxhp || 100 };
        const mon: BattleMon = { name, hp, maxhp: cond.maxhp || 100, status: cond.status, fainted: cond.fainted };
        if (key.startsWith('p2')) {
          this.state.oppActive = mon;
          this.state.log.push(`El rival saca a ${formatName(name)}.`);
        } else {
          this.state.myActive = mon;
          this.state.log.push(`¡Adelante, ${formatName(name)}!`);
        }
        break;
      }
      case '-damage':
      case '-heal': {
        const key = parts[2].slice(0, 3); // p1a / p2a
        const cond = parseCondition(parts[3] ?? '');
        const newHp = cond.fainted ? 0 : cond.hp;
        const prev = this.hpBySide[key];
        const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (target) {
          target.hp = newHp;
          target.maxhp = cond.maxhp || target.maxhp;
          target.status = cond.status;
          target.fainted = cond.fainted;
        }
        // Daño/curación EXACTOS que aplica el motor, en PS y % (como la calculadora).
        if (prev) {
          const delta = prev.hp - newHp;
          const who = formatName(nameFromIdent(parts[2]));
          const pct = cond.maxhp ? Math.round((Math.abs(delta) / cond.maxhp) * 100) : Math.abs(delta);
          if (tag === '-damage' && delta > 0) this.state.log.push(`   ↳ −${delta} PS (${pct}%) a ${who}`);
          else if (tag === '-heal' && delta < 0) this.state.log.push(`   ↳ +${-delta} PS (${pct}%) ${who}`);
        }
        this.hpBySide[key] = { hp: newHp, max: cond.maxhp || 100 };
        break;
      }
      case 'move': {
        const who = parts[2].startsWith('p1') ? 'Tú' : 'Rival';
        this.state.log.push(`${who}: ${this.translateMove(parts[3] ?? '')}`);
        break;
      }
      case 'faint': {
        const key = parts[2].slice(0, 3);
        const name = nameFromIdent(parts[2]);
        this.state.log.push(`${formatName(name)} se debilitó.`);
        const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (target) { target.fainted = true; target.hp = 0; }
        break;
      }
      case '-terastallize': {
        const key = parts[2].slice(0, 3);
        const type = (parts[3] ?? '').toLowerCase();
        const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (target) target.tera = type;
        this.state.log.push(`✦ ${formatName(nameFromIdent(parts[2]))} se teracristalizó (${parts[3]}).`);
        break;
      }
      case 'detailschange':
      case '-formechange': {
        // Mega/Primal/cambio de forma: actualiza el nombre visible (y su sprite).
        const key = parts[2].slice(0, 3);
        const newName = nameFromDetails(parts[3] ?? '');
        const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (target && newName) {
          target.name = newName;
          if (/-Mega|-Primal/i.test(parts[3] ?? '')) this.state.log.push(`✦ ${formatName(nameFromIdent(parts[2]))} → ${formatName(newName)}.`);
        }
        break;
      }
      case '-start':
        if ((parts[3] ?? '') === 'Dynamax') {
          const key = parts[2].slice(0, 3);
          const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
          if (target) target.dynamax = true;
          this.state.log.push(`✦ ${formatName(nameFromIdent(parts[2]))} usó Dinamax.`);
        }
        break;
      case '-end':
        if ((parts[3] ?? '') === 'Dynamax') {
          const key = parts[2].slice(0, 3);
          const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
          if (target) target.dynamax = false;
        }
        break;
      case '-miss':
        this.state.log.push(`   ✕ El ataque de ${formatName(nameFromIdent(parts[2]))} falló.`);
        break;
      case '-fail':
        this.state.log.push(`   ✕ El movimiento de ${formatName(nameFromIdent(parts[2]))} no funcionó.`);
        break;
      case '-immune':
        this.state.log.push(`   ✕ No afecta a ${formatName(nameFromIdent(parts[2]))}.`);
        break;
      case '-supereffective':
        this.state.log.push('   ↑ ¡Es supereficaz!');
        break;
      case '-resisted':
        this.state.log.push('   ↓ No es muy eficaz…');
        break;
      case '-crit':
        this.state.log.push('   ✦ ¡Un golpe crítico!');
        break;
      case '-boost':
      case '-unboost': {
        const name = formatName(nameFromIdent(parts[2]));
        const stat = STAT_ES[parts[3]] ?? parts[3];
        const amt = parseInt(parts[4] ?? '1', 10) || 1;
        const up = tag === '-boost';
        const much = amt >= 3 ? ' muchísimo' : amt === 2 ? ' mucho' : '';
        this.state.log.push(`   ${up ? '▲' : '▼'} ${stat} de ${name} ${up ? 'subió' : 'bajó'}${much}.`);
        // Acumula el cambio en el Pokémon afectado (para mostrarlo en su caja de PS).
        const t = parts[2].startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (t) {
          const b = t.boosts ?? (t.boosts = {});
          b[parts[3]] = Math.max(-6, Math.min(6, (b[parts[3]] ?? 0) + (up ? amt : -amt)));
          if (b[parts[3]] === 0) delete b[parts[3]];
        }
        break;
      }
      case '-setboost': {
        const t = parts[2].startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (t) { const b = t.boosts ?? (t.boosts = {}); const v = parseInt(parts[4] ?? '0', 10) || 0; if (v === 0) delete b[parts[3]]; else b[parts[3]] = Math.max(-6, Math.min(6, v)); }
        break;
      }
      case '-clearboost':
      case '-clearnegativeboost': {
        const t = parts[2].startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (t && t.boosts) {
          if (tag === '-clearboost') t.boosts = {};
          else for (const k of Object.keys(t.boosts)) if (t.boosts[k] < 0) delete t.boosts[k];
        }
        break;
      }
      case '-clearallboost': {
        if (this.state.myActive) this.state.myActive.boosts = {};
        if (this.state.oppActive) this.state.oppActive.boosts = {};
        break;
      }
      case '-status': {
        const key = parts[2].slice(0, 3);
        const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (target) target.status = parts[3];
        this.state.log.push(`   ● ${formatName(nameFromIdent(parts[2]))} quedó ${STATUS_FULL_ES[parts[3]] ?? (parts[3] ?? '').toUpperCase()}.`);
        break;
      }
      case '-curestatus': {
        const key = parts[2].slice(0, 3);
        const target = key.startsWith('p2') ? this.state.oppActive : this.state.myActive;
        if (target) target.status = undefined;
        break;
      }
      case 'cant':
        this.state.log.push(`   – ${formatName(nameFromIdent(parts[2]))} no pudo moverse.`);
        break;
      case 'win':
        this.state.ended = true;
        this.state.winner = parts[2];
        this.state.waiting = false;
        this.state.log.push(`🏆 Ganó ${parts[2]}.`);
        break;
      case 'tie':
        this.state.ended = true;
        this.state.log.push('Empate.');
        break;
      case 'error':
      case 'bigerror':
        // P. ej. equipo no válido para la generación elegida.
        this.state.log.push(`⚠ ${parts.slice(2).join('|')}`);
        this.state.waiting = false;
        break;
    }
  }

  private applyRequest(req: RawReq) {
    // Fase de "team preview": en el MVP mantenemos el orden del equipo (lead = slot 1).
    if (req.teamPreview) {
      void this.streams?.p1.write('default');
      return;
    }
    const mine = req.side.pokemon;
    this.state.myTeam = mine.map((p) => {
      const c = parseCondition(p.condition);
      return { name: nameFromDetails(p.details), hp: c.hp, maxhp: c.maxhp, status: c.status, fainted: c.fainted };
    });
    // myActive lo mantiene el stream omnisciente (única fuente para ambos activos).
    this.state.forceSwitch = !!req.forceSwitch?.[0];
    const a = req.active?.[0];
    if (a) {
      const maxMoves = a.maxMoves?.maxMoves;
      this.state.moves = a.moves.map((m, i) => {
        const mx = maxMoves?.[i]; // si está dinamaxizado, mostramos el mov Max de ese hueco
        const id = mx?.move ?? m.id;
        const name = mx ? this.movesData?.[mx.move]?.name ?? mx.move : m.move;
        return { name, id, pp: m.pp, maxpp: m.maxpp, disabled: !!m.disabled };
      });
      this.state.gimmick = a.canTerastallize
        ? { kind: 'tera', label: 'Tera' }
        : a.canDynamax
          ? { kind: 'dynamax', label: 'Dinamax' }
          : a.canMegaEvo
            ? { kind: 'mega', label: 'Mega' }
            : a.canZMove && a.canZMove.some(Boolean)
              ? { kind: 'zmove', label: 'Mov Z' }
              : null;
    } else {
      this.state.moves = [];
      this.state.gimmick = null;
    }
    // A qué se puede cambiar: cualquiera vivo que no sea el activo.
    this.state.canSwitch = mine
      .map((p, i) => ({ p, i: i + 1 }))
      .filter(({ p }) => !p.active && !parseCondition(p.condition).fainted)
      .map(({ i }) => i);

    this.state.waiting = false;
  }

  // --- Decisiones del jugador ---
  // useGimmick aplica el gimmick disponible (tera/dinamax/mega/z) al usar el movimiento.
  chooseMove(index1: number, useGimmick = false) {
    const g = this.state.gimmick;
    const suffix =
      useGimmick && g
        ? g.kind === 'tera'
          ? ' terastallize'
          : g.kind === 'dynamax'
            ? ' dynamax'
            : g.kind === 'mega'
              ? ' mega'
              : ' zmove'
        : '';
    this.state.waiting = true;
    this.emit();
    void this.streams?.p1.write(`move ${index1}${suffix}`);
  }
  chooseSwitch(slot1: number) {
    this.state.waiting = true;
    this.emit();
    void this.streams?.p1.write(`switch ${slot1}`);
  }

  destroy() {
    try {
      void this.streams?.omniscient.writeEnd?.();
    } catch {
      /* noop */
    }
    this.streams = null;
  }
}
