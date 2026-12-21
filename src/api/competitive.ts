// Capa de datos competitiva desde data.pkmn.cc (@pkmn): análisis, sets y estadísticas de uso.
// Todo cacheado por formato en memoria.

import type { DexEntry, StatKey } from '../types';
import { ALL_TYPES, defensiveMultipliers } from '../typeChart';
import { loadPokedex } from './dex';
import { loadFormArtIds } from './i18n';
import { cachedJson } from './offline';

const BASE = 'https://data.pkmn.cc';

// --- Formatos por generación (dinámicos desde el índice de data.pkmn.cc) ---
export interface FormatInfo {
  id: string;
  label: string;
}

export const GENS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

// Formatos principales a mostrar (orden) y su etiqueta.
const CORE_ORDER = ['ou', 'ubers', 'uu', 'ru', 'nu', 'pu', 'zu', 'lc', 'monotype', 'doublesou', 'nationaldex'];
const LABELS: Record<string, string> = {
  ou: 'OU', ubers: 'Ubers', uu: 'UU', ru: 'RU', nu: 'NU', pu: 'PU', zu: 'ZU',
  lc: 'LC', monotype: 'Monotype', doublesou: 'Dobles', nationaldex: 'Nat Dex',
};

// Índice de formatos con estadísticas disponibles (para no mostrar chips sin datos).
// También cacheado en disco con refresco diario (funciona offline).
function loadFormatIndex(): Promise<Set<string>> {
  return cachedJson<Record<string, unknown>>('stats/index', () =>
    fetch(`${BASE}/stats/index.json`).then((r) => {
      if (!r.ok) throw new Error(`index ${r.status}`);
      return r.json();
    }),
  ).then((obj) => new Set(Object.keys(obj).map((k) => k.replace(/\.json$/, ''))));
}

// Formatos disponibles para una generación: tiers principales + el VGC más reciente.
export async function getFormatsForGen(gen: number): Promise<FormatInfo[]> {
  const index = await loadFormatIndex().catch(() => new Set<string>());
  const has = (id: string) => index.size === 0 || index.has(id); // si falla el índice, asumimos que existen
  const out: FormatInfo[] = [];
  for (const suf of CORE_ORDER) {
    const id = `gen${gen}${suf}`;
    if (has(id)) out.push({ id, label: LABELS[suf] ?? suf.toUpperCase() });
  }
  // VGC de la temporada más reciente de la generación.
  let latest = 0;
  const re = new RegExp(`^gen${gen}vgc(\\d{4})$`);
  for (const id of index) {
    const m = id.match(re);
    if (m) latest = Math.max(latest, parseInt(m[1], 10));
  }
  if (!latest && gen === 9 && index.size === 0) latest = 2026; // fallback si no hay índice
  if (latest) out.push({ id: `gen${gen}vgc${latest}`, label: `VGC ${latest}` });
  return out;
}

// Tier (del pokedex o derivado del uso) -> formato de la generación indicada. Única tabla de
// verdad: la usan el formato por defecto del detalle competitivo y el análisis de la Pokédex.
// Los tiers "BL" (borderline) juegan en el tier superior. Devuelve null si no hay formato
// (Illegal, CAP, sin tier). NFE devuelve el formato nfe; si no tiene datos, las capas
// superiores lo tratan como "sin análisis".
const TIER_SUFFIX: Record<string, string> = {
  AG: 'anythinggoes', Uber: 'ubers', OU: 'ou', UUBL: 'ou', UU: 'uu', RUBL: 'uu', RU: 'ru',
  NUBL: 'ru', NU: 'nu', PUBL: 'nu', PU: 'pu', ZUBL: 'pu', ZU: 'zu', LC: 'lc', NFE: 'nfe',
};
export function tierToFormat(tier?: string, gen = 9): string | null {
  const suf = tier ? TIER_SUFFIX[tier] : undefined;
  return suf ? `gen${gen}${suf}` : null;
}
export function defaultFormatForTier(tier?: string): string {
  return tierToFormat(tier) ?? 'gen9ou';
}

// Escala de tiers singles de alto a bajo. Un Pokémon es LEGAL en un tier si juega en ese
// tier o en uno INFERIOR (nunca en uno superior/baneado). El fallback de sets solo baja por
// esta escala, para no ofrecer en OU un Pokémon de Ubers (Mewtwo, Kyogre…).
const TIER_LADDER = ['anythinggoes', 'ubers', 'ou', 'uu', 'ru', 'nu', 'pu', 'zu'];

// Etiqueta legible de un id de formato, p. ej. "gen9nationaldex" -> "Gen 9 · Nat Dex".
const SUFFIX_LABEL: Record<string, string> = {
  ou: 'OU', uu: 'UU', ru: 'RU', nu: 'NU', pu: 'PU', zu: 'ZU', ubers: 'Ubers', lc: 'LC',
  nfe: 'NFE', monotype: 'Monotype', doublesou: 'Dobles OU', nationaldex: 'Nat Dex',
  anythinggoes: 'AG', battlestadiumsingles: 'BSS', '1v1': '1v1',
};
export function formatLabel(id: string): string {
  const m = id.match(/^gen(\d+)(.+)$/);
  if (!m) return id;
  const suf = m[2];
  const base = SUFFIX_LABEL[suf] ?? (suf.startsWith('vgc') ? `VGC ${suf.slice(3)}` : suf.toUpperCase());
  return `Gen ${m[1]} · ${base}`;
}

// --- Tipos ---
export interface CompSet {
  moves: (string | string[])[];
  ability?: string;
  item?: string | string[];
  nature?: string | string[];
  // Smogon puede dar varias alternativas de EVs/IVs (array de spreads); usamos la primera.
  evs?: Partial<Record<StatKey, number>> | Partial<Record<StatKey, number>>[];
  ivs?: Partial<Record<StatKey, number>> | Partial<Record<StatKey, number>>[];
  teratypes?: string | string[];
  level?: number;
}
export type PokemonSets = Record<string, CompSet>;

export interface UsageStat {
  usage: { weighted: number; raw: number; real: number };
  count: number;
  viability?: number[];
  abilities: Record<string, number>;
  items: Record<string, number>;
  teraTypes: Record<string, number>;
  spreads: Record<string, number>;
  moves: Record<string, number>;
  teammates: Record<string, number>;
  counters: Record<string, number[]>;
}
export interface FormatStats {
  battles: number;
  pokemon: Record<string, UsageStat>;
}

// --- Fetch + cache por formato ---
// Caché persistente en disco con refresco diario automático (offline-friendly).
function loadJson<T>(kind: string, format: string): Promise<T> {
  const key = `${kind}/${format}`;
  return cachedJson<T>(key, () =>
    fetch(`${BASE}/${key}.json`).then((r) => {
      if (!r.ok) throw new Error(`${key} ${r.status}`);
      return r.json();
    }),
  );
}

export const loadAnalyses = (fmt: string) =>
  loadJson<Record<string, { overview?: string; comments?: string; sets?: Record<string, { description?: string }> }>>('analyses', fmt);
export const loadSets = (fmt: string) => loadJson<Record<string, PokemonSets>>('sets', fmt);
export const loadStats = (fmt: string) => loadJson<FormatStats>('stats', fmt);

const toId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const slugify = (s: string) =>
  s.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Asigna el artId (sprite propio) a las formas, para que regionales/megas no usen el del base.
// Formas de género: Showdown usa -F/-M; PokéAPI usa -female/-male (Basculegion-F, etc.).
const genderArtKey = (s: string): string =>
  s.replace(/(^|-)f(?=-|$)/, '$1female').replace(/(^|-)m(?=-|$)/, '$1male');

function withArt(entry: DexEntry, formArt: Map<string, number>): DexEntry {
  if (!entry.baseSpecies) return entry;
  const s = slugify(entry.name);
  const artId =
    formArt.get(s) ??
    formArt.get(genderArtKey(s)) ??
    formArt.get(`${s}-breed`) ??
    formArt.get(`${s}-standard`) ??
    formArt.get(`${s}-mask`);
  return { ...entry, artId };
}

// Resolver de Pokémon por nombre con su sprite correcto (artId). Carga pokedex + form art una vez.
export type EntryResolver = (name: string) => DexEntry | undefined;
export async function loadEntryResolver(): Promise<EntryResolver> {
  const [dex, formArt] = await Promise.all([
    loadPokedex(),
    loadFormArtIds().catch(() => new Map<string, number>()),
  ]);
  return (name: string) => {
    const e = dex[toId(name)];
    return e ? withArt(e, formArt) : undefined;
  };
}

// Pokémon (DexEntry) por su nombre de display, con sprite correcto.
export async function entryByName(name: string): Promise<DexEntry | undefined> {
  const resolve = await loadEntryResolver();
  return resolve(name);
}

// Ranking de uso de un formato: lista ordenada por uso descendente.
export interface RankedMon {
  name: string;
  usage: number; // 0..1 (weighted)
  entry?: DexEntry;
}
export async function getUsageRanking(format: string): Promise<RankedMon[]> {
  const [stats, resolve] = await Promise.all([loadStats(format), loadEntryResolver()]);
  const list: RankedMon[] = Object.entries(stats.pokemon).map(([name, s]) => ({
    name,
    usage: s.usage?.weighted ?? 0,
    entry: resolve(name),
  }));
  return list.sort((a, b) => b.usage - a.usage);
}

// --- Arquetipos (sol / lluvia / arena / trick room) ---
// Semilla para detectar el arquetipo desde los miembros ya elegidos (con su set).
export interface ArchSeed { name: string; ability?: string; moves?: string[]; tera?: string }

interface ArchDef {
  key: 'sun' | 'rain' | 'sand' | 'trickroom';
  label: string;
  setters: Set<string>; // habilidades que ACTIVAN la condición (ids)
  abusers: Set<string>; // habilidades que se benefician (ids)
  keyMoves: Set<string>; // movimientos clave (ids)
  defaultSetters: string[]; // especies invocadoras de respaldo
}
const S = (arr: string[]) => new Set(arr);
const ARCHETYPES: ArchDef[] = [
  {
    key: 'sun', label: 'Sol',
    setters: S(['drought', 'orichalcumpulse', 'desolateland']),
    abusers: S(['chlorophyll', 'solarpower', 'flowergift', 'leafguard', 'protosynthesis']),
    keyMoves: S(['solarbeam', 'solarblade', 'growth', 'morningsun', 'synthesis', 'weatherball']),
    defaultSetters: ['Torkoal', 'Ninetales', 'Groudon'],
  },
  {
    key: 'rain', label: 'Lluvia',
    setters: S(['drizzle', 'primordialsea']),
    abusers: S(['swiftswim', 'raindish', 'dryskin', 'hydration']),
    keyMoves: S(['thunder', 'hurricane', 'weatherball']),
    defaultSetters: ['Pelipper', 'Politoed', 'Kyogre'],
  },
  {
    key: 'sand', label: 'Arena',
    setters: S(['sandstream', 'sandspit']),
    abusers: S(['sandrush', 'sandforce', 'sandveil']),
    keyMoves: S([]),
    defaultSetters: ['Tyranitar', 'Hippowdon', 'Gigalith'],
  },
  {
    key: 'trickroom', label: 'Trick Room',
    setters: S([]),
    abusers: S([]),
    keyMoves: S(['trickroom']),
    defaultSetters: ['Cresselia', 'Hatterene', 'Porygon2', 'Indeedee', 'Dusclops'],
  },
];
const abilityIdsOf = (e?: DexEntry): string[] => Object.values(e?.abilities ?? {}).filter(Boolean).map(toId);

function detectArchetype(seeds: ArchSeed[]): ArchDef | null {
  const score = new Map<string, number>();
  for (const s of seeds) {
    const ab = toId(s.ability ?? '');
    const moves = (s.moves ?? []).map(toId);
    for (const a of ARCHETYPES) {
      let sc = 0;
      if (ab && a.setters.has(ab)) sc += 3;
      if (ab && a.abusers.has(ab)) sc += 2;
      for (const mv of moves) if (a.keyMoves.has(mv)) sc += a.key === 'trickroom' ? 3 : 1;
      if (sc) score.set(a.key, (score.get(a.key) ?? 0) + sc);
    }
  }
  let bestKey: string | null = null;
  let bestScore = 0;
  for (const [k, v] of score) if (v > bestScore) { bestScore = v; bestKey = k; }
  return bestKey ? ARCHETYPES.find((a) => a.key === bestKey) ?? null : null;
}

// Arma un equipo competitivo analizando los ~50 Pokémon más usados del tier. En cada paso
// elige el que mejor CUBRE las amenazas del meta (counters), suma sinergia (teammates),
// penaliza debilidades de tipo apiladas y favorece el uso. Además detecta el ARQUETIPO de
// los Pokémon ya elegidos (sol/lluvia/arena/trick room por habilidad/movs): garantiza un
// invocador y prioriza a los abusadores más usados de ese arquetipo.
export async function autoTeam(format: string, current: ArchSeed[]): Promise<string[]> {
  const [stats, resolve] = await Promise.all([loadStats(format), loadEntryResolver()]);
  const pokes = stats.pokemon;

  const usageOf = (n: string) => pokes[n]?.usage?.weighted ?? 0;
  const countersOf = (n: string) => Object.keys(pokes[n]?.counters ?? {}); // Pokémon que lo vencen
  const teammatesOf = (n: string) => pokes[n]?.teammates ?? {};
  const typesOf = (n: string) => resolve(n)?.types ?? [];

  // Pool: los 50 más usados que resuelven a una entrada (necesitamos sus tipos).
  const sorted = Object.entries(pokes).sort((a, b) => (b[1].usage?.weighted ?? 0) - (a[1].usage?.weighted ?? 0));
  const pool = sorted.filter(([n]) => resolve(n)).slice(0, 50).map(([n]) => n);

  const team = current.map((s) => s.name).filter((n) => resolve(n));

  // Arquetipo detectado en los miembros ya elegidos (por habilidad/tera/movs).
  const arch = detectArchetype(current);
  if (arch) {
    const hasSetter =
      arch.key === 'trickroom'
        ? current.some((s) => (s.moves ?? []).map(toId).includes('trickroom'))
        : current.some((s) => arch.setters.has(toId(s.ability ?? '')));
    if (!hasSetter && team.length < 6) {
      // Busca el invocador MÁS USADO del meta con la habilidad correspondiente; si no, uno por defecto.
      let setter: string | undefined;
      if (arch.setters.size) {
        for (const [n] of sorted) {
          if (team.includes(n)) continue;
          const e = resolve(n);
          if (e && abilityIdsOf(e).some((ab) => arch.setters.has(ab))) { setter = n; break; }
        }
      }
      if (!setter) setter = arch.defaultSetters.find((d) => !team.includes(d) && resolve(d));
      if (setter) team.push(setter);
    }
  }

  // Amenazas a cubrir: top 20 por uso (peso = uso). Se ampliará con los counters de cada pick.
  const threats = new Map<string, number>();
  for (const [n] of sorted.slice(0, 20)) threats.set(n, usageOf(n));
  const covered = new Set<string>();

  const onAdd = (mon: string) => {
    // Marca como cubiertas las amenazas que este Pokémon vence.
    for (const T of threats.keys()) if (!covered.has(T) && countersOf(T).includes(mon)) covered.add(T);
    // Sus propios counters se vuelven nuevas amenazas (counters sobre counters).
    for (const K of countersOf(mon)) if (!threats.has(K)) threats.set(K, usageOf(K) || 0.03);
  };
  team.forEach(onAdd);

  // Cuenta cuántos miembros son débiles a cada tipo (para no apilar debilidades).
  const weakCounts = () => {
    const c: Record<string, number> = {};
    for (const m of team) {
      const mult = defensiveMultipliers(typesOf(m));
      for (const t of ALL_TYPES) if (mult[t] >= 2) c[t] = (c[t] ?? 0) + 1;
    }
    return c;
  };

  while (team.length < 6) {
    const wc = weakCounts();
    let best: string | null = null;
    let bestScore = -Infinity;
    for (const C of pool) {
      if (team.includes(C)) continue;
      let score = usageOf(C) * 10; // viabilidad base
      for (const [T, w] of threats) if (!covered.has(T) && countersOf(T).includes(C)) score += w * 120;
      for (const m of team) score += (teammatesOf(m)[C] ?? 0) * 20; // sinergia
      const mult = defensiveMultipliers(typesOf(C));
      for (const t of ALL_TYPES) if (mult[t] >= 2) score -= (wc[t] ?? 0) * 8; // penaliza apilar debilidad
      // Sesgo de arquetipo: prioriza abusadores (Clorofila, Nado Rápido, etc.) más usados.
      if (arch && abilityIdsOf(resolve(C)).some((ab) => arch.abusers.has(ab))) score += 150 + usageOf(C) * 40;
      if (score > bestScore) {
        bestScore = score;
        best = C;
      }
    }
    if (!best) break;
    team.push(best);
    onAdd(best);
  }

  // Equilibrio: garantiza un ponedor de Trampa Rocas en formatos singles (si ninguno la lleva).
  // Sustituye al miembro de MENOR uso por el mejor ponedor del pool, sin romper el arquetipo.
  const isSingles = /^gen\d+(ou|ubers|uu|ru|nu|pu|zu|anythinggoes|nationaldex|monotype)$/.test(format);
  const canSR = (n: string) => Object.keys(pokes[n]?.moves ?? {}).some((m) => toId(m) === 'stealthrock');
  if (isSingles && team.length >= 6 && !team.some(canSR)) {
    const srUser = pool.find((n) => !team.includes(n) && canSR(n));
    if (srUser) {
      const isAbuser = (n: string) => !!arch && abilityIdsOf(resolve(n)).some((ab) => arch.abusers.has(ab));
      let worst = -1;
      let wu = Infinity;
      for (let i = 0; i < team.length; i++) {
        if (isAbuser(team[i])) continue; // no quites un abusador del clima
        const u = usageOf(team[i]);
        if (u < wu) { wu = u; worst = i; }
      }
      if (worst >= 0) team[worst] = srUser;
    }
  }
  return team;
}

// Datos competitivos completos de un Pokémon en un formato.
export interface CompetitiveData {
  overview?: string;
  setDescriptions?: Record<string, string>;
  sets?: PokemonSets;
  stat?: UsageStat;
  setsFormat?: string; // formato del que salieron los sets (≠ al pedido si hubo fallback legal)
  synthesized?: boolean; // true si el set se generó a partir de las estadísticas de uso
}

export const SKIP_VALUES = new Set(['', 'Nothing', 'Other', 'No Item', 'No Ability', 'Nothing/Other']);
const EV_KEYS: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

// Clave más frecuente de un histograma de uso (abilities/items/teraTypes…), ignorando ruido.
function topKey(hist?: Record<string, number>, skip: Set<string> = SKIP_VALUES): string | undefined {
  let best: string | undefined;
  let bv = -Infinity;
  for (const [k, v] of Object.entries(hist ?? {})) {
    if (skip.has(k)) continue;
    if (v > bv) { bv = v; best = k; }
  }
  return best;
}

// Parsea un spread de Smogon "Naturaleza:HP/Atq/Def/AtE/DfE/Vel" (p. ej. "Jolly:0/252/0/0/4/252").
function parseSpread(spread?: string): { nature?: string; evs?: Partial<Record<StatKey, number>> } {
  if (!spread) return {};
  const [nature, evstr] = spread.split(':');
  if (!evstr) return { nature };
  const parts = evstr.split('/').map((n) => parseInt(n, 10) || 0);
  const evs: Partial<Record<StatKey, number>> = {};
  EV_KEYS.forEach((k, i) => { if (parts[i]) evs[k] = parts[i]; });
  return { nature: nature || undefined, evs };
}

// Genera un set a partir de las estadísticas de uso: lo más usado en habilidad, objeto,
// naturaleza, EVs, tera y los 4 movimientos más frecuentes. Para Pokémon que se juegan en el
// tier pero aún no tienen un análisis escrito en Smogon (p. ej. Roaring Moon en OU).
function synthFromStats(stat: UsageStat): CompSet | undefined {
  const moves = Object.entries(stat.moves ?? {})
    .filter(([k]) => k && !SKIP_VALUES.has(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([k]) => k);
  if (!moves.length) return undefined;
  const { nature, evs } = parseSpread(topKey(stat.spreads, new Set()));
  return {
    moves,
    ability: topKey(stat.abilities, new Set()),
    item: topKey(stat.items),
    nature,
    evs,
    teratypes: topKey(stat.teraTypes),
  };
}

// Resuelve los sets de un Pokémon para un formato, de forma coherente con el USO (fuente
// primaria) y respetando la legalidad del tier:
//   1. Set publicado por Smogon en el formato pedido.
//   2. Si no hay pero el Pokémon se JUEGA en ese formato (aparece en las estadísticas de uso),
//      se sintetiza un set desde el uso. Así el uso manda sobre el "tier" del pokedex.
//   3. Si no, se baja por tiers INFERIORES (legales en este tier): set publicado o sintetizado.
//      Nunca sube a tiers superiores, para no ofrecer Pokémon baneados.
// loadSets/loadStats cachean cada formato, así que el coste es acotado globalmente.
async function resolveSets(
  name: string,
  format: string,
  primaryStats: FormatStats,
): Promise<{ sets?: PokemonSets; from: string; synthesized: boolean }> {
  const published = (await loadSets(format).catch(() => ({})) as Record<string, PokemonSets>)[name];
  if (published) return { sets: published, from: format, synthesized: false };

  const own = primaryStats.pokemon?.[name];
  if (own) {
    const s = synthFromStats(own);
    if (s) return { sets: { 'Más usado': s }, from: format, synthesized: true };
  }

  // Fallback solo hacia tiers inferiores (legales). Si el formato no está en la escala singles
  // (VGC, dobles, nat dex, monotype…), no se hace fallback cruzado.
  const gm = format.match(/^(gen\d+)(.*)$/);
  const idx = gm ? TIER_LADDER.indexOf(gm[2]) : -1;
  if (gm && idx >= 0) {
    for (const suf of TIER_LADDER.slice(idx + 1)) {
      const lf = gm[1] + suf;
      const pub = (await loadSets(lf).catch(() => ({})) as Record<string, PokemonSets>)[name];
      if (pub) return { sets: pub, from: lf, synthesized: false };
      const ls = (await loadStats(lf).catch(() => ({ battles: 0, pokemon: {} } as FormatStats))).pokemon?.[name];
      if (ls) { const s = synthFromStats(ls); if (s) return { sets: { 'Más usado': s }, from: lf, synthesized: true }; }
    }
  }
  return { from: format, synthesized: false };
}

export async function getCompetitive(name: string, format: string): Promise<CompetitiveData> {
  const data = await getCompetitiveRaw(name, format);
  if (data.overview || data.sets || data.stat) return data;
  // Megas/formas sin datos propios: probamos con la especie base (Gengar-Mega -> Gengar).
  const base = (await loadPokedex().catch(() => null))?.[toId(name)]?.baseSpecies;
  if (base && base !== name) {
    const b = await getCompetitiveRaw(base, format);
    if (b.overview || b.sets || b.stat) return b;
  }
  return data;
}

async function getCompetitiveRaw(name: string, format: string): Promise<CompetitiveData> {
  const [analyses, stats] = await Promise.all([
    loadAnalyses(format).catch(() => ({})),
    loadStats(format).catch(() => ({ battles: 0, pokemon: {} } as FormatStats)),
  ]);
  const resolved = await resolveSets(name, format, stats as FormatStats);
  const a = (analyses as Record<string, { overview?: string; sets?: Record<string, { description?: string }> }>)[name];
  const setDescriptions: Record<string, string> = {};
  if (a?.sets) for (const [k, v] of Object.entries(a.sets)) if (v.description) setDescriptions[k] = v.description;
  return {
    overview: a?.overview,
    setDescriptions,
    sets: resolved.sets,
    stat: (stats as FormatStats).pokemon?.[name],
    setsFormat: resolved.from,
    synthesized: resolved.synthesized,
  };
}
