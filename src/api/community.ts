// Comunidad de equipos (Supabase). Público sin login: cualquiera sube, explora, da like e importa.
// Usa la REST API de Supabase vía fetch (sin dependencias nuevas).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { SUPABASE_ANON, SUPABASE_URL } from '../supabaseConfig';
import { loadPokedex } from './dex';
import { newTeam, upsertTeam, type MemberSet, type MoveRef, type SavedTeam } from '../team';
import type { DexEntry, StatKey } from '../types';
import { abilityList, toId } from '../utils';

export interface SharedMember {
  species: string;
  ability?: string;
  item?: string;
  nature?: string;
  tera?: string;
  level?: number;
  evs?: Partial<Record<StatKey, number>>;
  ivs?: Partial<Record<StatKey, number>>;
  moves: MoveRef[];
}
export interface SharedTeam {
  id?: string;
  name: string;
  author: string;
  format: string;
  level: number;
  members: SharedMember[];
  likes?: number;
  created_at?: string;
  owner_token?: string;
}

// Límite de equipos por (dispositivo, formato) que también impone la base de datos.
export const TEAM_LIMIT_PER_FORMAT = 4;
// Error que lanza el trigger de la BD cuando se alcanza el límite.
export const LIMIT_ERROR = 'LIMIT_TIER';
// La BD frena la inundación con un tope global (inserts/min) y un tope total de filas.
// NOTA (a revisar): al ser topes globales, un abusador podría saturar la Comunidad y
// bloquear subidas de todos. Aceptable para una app de afición; mensaje aparte en la app.
export const SATURATED_ERROR = 'COMMUNITY_SATURATED';

export function communityEnabled(): boolean {
  return /^https?:\/\//.test(SUPABASE_URL) && SUPABASE_ANON.length > 20;
}
const headers = () => ({
  apikey: SUPABASE_ANON,
  Authorization: `Bearer ${SUPABASE_ANON}`,
  'Content-Type': 'application/json',
});

// Recuerda el último "Hecho por" para no reescribirlo cada vez.
const AUTHOR_KEY = 'pkdx.community.author';
export async function getSavedAuthor(): Promise<string> {
  try { return (await AsyncStorage.getItem(AUTHOR_KEY)) ?? ''; } catch { return ''; }
}
export async function setSavedAuthor(name: string): Promise<void> {
  try { await AsyncStorage.setItem(AUTHOR_KEY, name); } catch { /* ignora */ }
}

// --- Identidad de dispositivo (sin login) ---
// Como la comunidad es pública sin cuenta, el "dueño" de un equipo es el dispositivo:
// un token aleatorio guardado localmente. Se envía al subir (columna owner_token) y al
// borrar (cabecera x-owner-token); la BD solo deja borrar si coincide. El token NO es
// legible por la API, así que nadie puede borrar equipos ajenos.
const OWNER_KEY = 'pkdx.community.owner';
const MINE_KEY = 'pkdx.community.mine';

// Token secreto que autoriza el borrado: se genera con un CSPRNG (expo-crypto), no con
// Math.random, para que no sea predecible a partir de los IDs públicos.
export async function getOwnerToken(): Promise<string> {
  try {
    let t = await AsyncStorage.getItem(OWNER_KEY);
    if (!t) { t = Crypto.randomUUID(); await AsyncStorage.setItem(OWNER_KEY, t); }
    return t;
  } catch { return 'anon'; }
}

async function getMine(): Promise<string[]> {
  try { return JSON.parse((await AsyncStorage.getItem(MINE_KEY)) ?? '[]') as string[]; } catch { return []; }
}
async function setMine(ids: string[]): Promise<void> {
  try { await AsyncStorage.setItem(MINE_KEY, JSON.stringify(ids)); } catch { /* ignora */ }
}
// IDs de equipos a los que ESTE dispositivo ya dio like: se guardan en el móvil para que el
// corazón siga marcado al volver a entrar (la BD además deduplica por token, ver likeTeam).
const LIKED_KEY = 'pkdx.community.liked';
export async function getLikedIds(): Promise<Set<string>> {
  try { return new Set(JSON.parse((await AsyncStorage.getItem(LIKED_KEY)) ?? '[]') as string[]); } catch { return new Set(); }
}
async function addLikedId(id: string): Promise<void> {
  const ids = await getLikedIds();
  ids.add(id);
  try { await AsyncStorage.setItem(LIKED_KEY, JSON.stringify([...ids])); } catch { /* ignora */ }
}

// IDs de equipos subidos desde ESTE dispositivo (para mostrar el botón de borrar).
export async function getMyTeamIds(): Promise<Set<string>> {
  return new Set(await getMine());
}

export function teamToShared(t: SavedTeam, author: string): SharedTeam {
  return {
    name: t.name,
    author,
    format: t.format,
    level: t.level,
    members: t.members
      .filter((m) => m.entry)
      .map((m) => ({
        species: m.entry.name,
        ability: m.set?.ability,
        item: m.set?.item,
        nature: m.set?.nature,
        tera: m.set?.tera,
        level: m.set?.level ?? t.level,
        evs: m.set?.evs,
        ivs: m.set?.ivs,
        moves: (m.set?.moves ?? []).filter(Boolean) as MoveRef[],
      })),
  };
}

export async function uploadTeam(t: SavedTeam, author: string): Promise<void> {
  if (!communityEnabled()) throw new Error('Supabase no está configurado.');
  const id = Crypto.randomUUID();
  const token = await getOwnerToken();
  const body = { id, ...teamToShared(t, author), owner_token: token };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/shared_teams`, {
    method: 'POST',
    headers: { ...headers(), Prefer: 'return=minimal' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    if (txt.includes(LIMIT_ERROR)) throw new Error(LIMIT_ERROR);
    // Topes globales de la BD (freno a la inundación): saturación temporal.
    if (txt.includes('RATE_GLOBAL') || txt.includes('DB_FULL')) throw new Error(SATURATED_ERROR);
    throw new Error(`Error ${res.status} al subir el equipo.`);
  }
  // Recuerda que este equipo es propio (para poder borrarlo luego).
  const mine = await getMine();
  if (!mine.includes(id)) await setMine([...mine, id]);
}

// Borra un equipo propio mediante una función RPC que comprueba el token del dispositivo
// en el servidor. Devuelve true solo si el equipo era de este dispositivo.
export async function deleteShared(id: string): Promise<void> {
  if (!communityEnabled()) return;
  const token = await getOwnerToken();
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/delete_team`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ team_id: id, token }),
  });
  if (!res.ok) throw new Error(`Error ${res.status} al borrar.`);
  const ok = await res.json().catch(() => false);
  await setMine((await getMine()).filter((x) => x !== id));
  if (ok !== true) throw new Error('No se pudo borrar: no eres el dueño o el equipo ya no existe.');
}

export async function listShared(
  opts: { q?: string; format?: string; sort?: 'recent' | 'likes' } = {},
): Promise<SharedTeam[]> {
  if (!communityEnabled()) return [];
  const p = new URLSearchParams();
  p.set('select', '*');
  if (opts.q?.trim()) p.set('name', `ilike.*${opts.q.trim()}*`);
  if (opts.format) p.set('format', `eq.${opts.format}`);
  p.set('order', opts.sort === 'likes' ? 'likes.desc.nullslast' : 'created_at.desc');
  p.set('limit', '100');
  // Lee de la vista pública (sin owner_token).
  const res = await fetch(`${SUPABASE_URL}/rest/v1/shared_teams_public?${p.toString()}`, { headers: headers() });
  if (!res.ok) throw new Error(`Error ${res.status} al cargar la comunidad.`);
  return (await res.json()) as SharedTeam[];
}

export async function likeTeam(id: string): Promise<void> {
  if (!communityEnabled()) return;
  await addLikedId(id);
  // Pasa el token de dispositivo como "voter_token": la BD deduplica el like
  // (tabla team_likes con UNIQUE), así que repetir no infla el contador.
  const token = await getOwnerToken();
  await fetch(`${SUPABASE_URL}/rest/v1/rpc/like_team`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ team_id: id, token }),
  }).catch(() => {});
}

// Reconstruye un equipo local a partir de uno compartido (resuelve especies por el dex).
export async function importShared(team: SharedTeam): Promise<SavedTeam> {
  const dex = await loadPokedex();
  const byId: Record<string, DexEntry> = {};
  for (const e of Object.values(dex) as DexEntry[]) byId[toId(e.name)] = e;

  const local = newTeam(team.format);
  local.name = team.name;
  local.level = team.level ?? 100;
  local.members = team.members
    .map((m, i) => {
      const entry = byId[toId(m.species)];
      if (!entry) return null;
      const set: MemberSet = {
        moves: [0, 1, 2, 3].map((k) => m.moves[k] ?? null),
        evs: m.evs ?? {},
        ivs: m.ivs ?? {},
        nature: m.nature ?? 'Hardy',
        item: m.item,
        // Si el equipo se subió sin habilidad (Smogon la omite en mons de una sola),
        // al importarlo se asigna la habilidad principal del Pokémon.
        ability: m.ability ?? abilityList(entry)[0]?.name,
        tera: m.tera,
        level: m.level ?? team.level ?? 100,
      };
      return { id: `${Date.now().toString(36)}${i}`, entry, set };
    })
    .filter((mm): mm is NonNullable<typeof mm> => mm !== null);
  await upsertTeam(local);
  return local;
}
