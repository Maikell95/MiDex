// Traducción automática EN->ES para el texto competitivo de Smogon (solo existe en inglés).
// Usa el endpoint gratuito de Google (sin clave). Cachea en memoria y en disco; si falla la red
// devuelve el original en inglés marcado como NO traducido para que la UI lo diga y ofrezca
// reintentar.
//
// Los nombres propios (movimientos, objetos, habilidades, Pokémon) se sustituyen por marcadores
// ⟦n⟧ antes de traducir y se restauran después con el nombre OFICIAL en español de los datos
// empaquetados (los Pokémon se quedan igual). Así "Swords Dance" no sale "Danza de espadas".

import { loadCompetitiveLocale } from '../localize';
import { STAT_ABBR } from '../utils';
import { loadMoves, loadPokedex } from './dex';
import { cachedJson, saveCachedJson } from './offline';

const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const STORE_KEY = 'translations'; // caché en disco (clave -> traducción)
const STORE_VERSION = 'v1';

export interface TranslateResult {
  text: string; // traducción, o el original en inglés si falló
  translated: boolean; // false = no se pudo traducir (texto original)
}

// ---------- Caché (memoria + disco) ----------
const mem = new Map<string, string>();
let store: Record<string, string> | null = null;
let storePromise: Promise<Record<string, string>> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function loadStore(): Promise<Record<string, string>> {
  if (store) return Promise.resolve(store);
  if (!storePromise) {
    // fetchFresh devuelve el propio almacén en memoria: el refresco diario de cachedJson no lo borra.
    storePromise = cachedJson<Record<string, string>>(STORE_KEY, async () => store ?? {})
      .catch(() => ({} as Record<string, string>))
      .then((s) => (store = s && typeof s === 'object' ? s : {}));
  }
  return storePromise;
}

// Clave corta y estable (djb2 + longitud) para no guardar el texto inglés entero.
function keyOf(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${STORE_VERSION}:${text.length}:${h.toString(36)}`;
}

function persist(key: string, es: string) {
  if (!store) return;
  store[key] = es;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (store) saveCachedJson(STORE_KEY, store);
  }, 1500);
}

// ---------- Troceado ----------
// Divide texto largo en trozos por debajo del límite práctico de la URL, sin partir una
// etiqueta HTML, un marcador ⟦n⟧ ni una palabra.
export function chunk(text: string, max = 1800): string[] {
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    // Preferimos cortar tras un final de frase; si no, en el último espacio.
    let cut = -1;
    for (const sep of ['. ', '! ', '? ', '\n']) {
      const i = rest.lastIndexOf(sep, max - 1);
      if (i > cut) cut = i + sep.length - 1;
    }
    if (cut < max * 0.5) {
      const sp = rest.lastIndexOf(' ', max - 1);
      if (sp > cut) cut = sp;
    }
    if (cut <= 0) cut = max - 1; // palabra gigante sin espacios: corte duro
    // No cortar dentro de una etiqueta <...>: retroceder hasta antes del '<'.
    const lt = rest.lastIndexOf('<', cut);
    if (lt > 0 && rest.indexOf('>', lt) > cut) cut = lt - 1;
    parts.push(rest.slice(0, cut + 1));
    rest = rest.slice(cut + 1);
  }
  if (rest) parts.push(rest);
  return parts;
}

// ---------- Glosario de nombres propios ----------
interface GlossEntry { en: string; es: string; single: boolean }
type Glossary = Map<string, GlossEntry[]>; // primeros 4 caracteres -> candidatos (más largos primero)

let glossaryPromise: Promise<Glossary | null> | null = null;

function loadGlossary(): Promise<Glossary | null> {
  if (!glossaryPromise) {
    glossaryPromise = (async () => {
      const [loc, moves, dex] = await Promise.all([loadCompetitiveLocale(), loadMoves(), loadPokedex()]);
      const namesEn = require('../../assets/data/namesEn.json') as {
        items: Record<string, string>;
        abilities: Record<string, string>;
      };
      const seen = new Map<string, GlossEntry>();
      const add = (en: string, es: string) => {
        if (!en || en.length < 3 || seen.has(en)) return; // el primero (movimiento) gana
        seen.set(en, { en, es, single: !/[\s-]/.test(en) });
      };
      for (const m of Object.values(moves)) if (m.name) add(m.name, loc.move(m.name));
      for (const n of Object.values(namesEn.items)) add(n, loc.item(n));
      for (const n of Object.values(namesEn.abilities)) add(n, loc.ability(n));
      for (const e of Object.values(dex)) {
        if (e.name && e.isNonstandard !== 'CAP' && e.isNonstandard !== 'Custom') add(e.name, e.name); // Pokémon: igual
      }
      const g: Glossary = new Map();
      for (const ent of seen.values()) {
        const k = ent.en.slice(0, 4);
        const list = g.get(k);
        if (list) list.push(ent); else g.set(k, [ent]);
      }
      for (const list of g.values()) list.sort((a, b) => b.en.length - a.en.length);
      return g;
    })().catch(() => null); // sin glosario seguimos traduciendo normal
  }
  return glossaryPromise;
}

const isWordChar = (c: string | undefined) => !!c && /[A-Za-z0-9]/.test(c);

// Sustituye nombres conocidos por ⟦n⟧. Coincidencia sensible a mayúsculas; los nombres de una
// sola palabra no se protegen al inicio de frase (podrían ser una palabra normal: "Rest of…").
function protectNames(text: string, g: Glossary): { text: string; names: string[] } {
  const names: string[] = [];
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/[A-Z0-9]/.test(c) && !isWordChar(text[i - 1])) {
      const cands = g.get(text.slice(i, i + 4));
      let hit: GlossEntry | undefined;
      if (cands) {
        for (const ent of cands) {
          if (!text.startsWith(ent.en, i) || isWordChar(text[i + ent.en.length])) continue;
          if (ent.single) {
            // ¿inicio de frase? (texto previo vacío o tras . ! ? : o salto de línea)
            const prev = out.replace(/\s+$/, '').slice(-1);
            if (prev === '' || '.!?:\n'.includes(prev)) continue;
          }
          hit = ent;
          break;
        }
      }
      if (hit) {
        let idx = names.indexOf(hit.es);
        if (idx < 0) { names.push(hit.es); idx = names.length - 1; }
        out += `⟦${idx}⟧`;
        i += hit.en.length;
        continue;
      }
    }
    out += c;
    i++;
  }
  return { text: out, names };
}

// ---------- Traducción ----------
async function translateChunk(text: string): Promise<string> {
  const url = `${ENDPOINT}?client=gtx&sl=en&tl=es&dt=t&q=` + encodeURIComponent(text);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`translate ${res.status}`);
  const data = (await res.json()) as [Array<[string, string]>, ...unknown[]];
  return data[0].map((seg) => seg[0]).join('');
}

async function translateAll(text: string): Promise<string> {
  const out: string[] = [];
  for (const p of chunk(text)) out.push(await translateChunk(p));
  return out.join('');
}

// Abreviaturas de estadísticas inglesas -> las de la app (STAT_ABBR: PS, Atq, Def, AtE, DfE, Vel).
const STAT_FIXES: Array<[RegExp, string]> = [
  [/\bHP\b/g, STAT_ABBR.hp],
  [/\bAtk\b/g, STAT_ABBR.atk],
  [/\bDef\b/g, STAT_ABBR.def],
  [/\b(?:SpA|SpAtk|Sp\. ?Atk)\b/g, STAT_ABBR.spa],
  [/\b(?:SpD|SpDef|Sp\. ?Def)\b/g, STAT_ABBR.spd],
  [/\bSpe\b/g, STAT_ABBR.spe],
];

// Ajusta la traducción a la terminología oficial de Pokémon en español: HP -> PS, Atk -> Atq…,
// noquear/noqueado -> debilitar/debilitado, y limpia espacios.
function tidy(es: string): string {
  let s = es.replace(/\s{2,}/g, ' ');
  for (const [re, rep] of STAT_FIXES) s = s.replace(re, rep);
  return s
    .replace(/noquead([oa]s?)/gi, 'debilitad$1')
    .replace(/noquear/gi, 'debilitar')
    .replace(/noquea/gi, 'debilita')
    .trim();
}

const PH = /⟦\s*(\d+)\s*⟧/g;

// Traduce un texto EN->ES. Si algo falla devuelve el original con translated=false.
export async function translateEs(text?: string): Promise<TranslateResult> {
  const key = text?.trim();
  if (!key) return { text: '', translated: true };

  const ck = keyOf(key);
  const hit = mem.get(ck);
  if (hit != null) return { text: hit, translated: true };
  const st = await loadStore();
  if (st[ck]) {
    mem.set(ck, st[ck]);
    return { text: st[ck], translated: true };
  }

  try {
    let result: string | null = null;
    const g = await loadGlossary();
    if (g) {
      const { text: prot, names } = protectNames(key, g);
      if (names.length) {
        const tr = await translateAll(prot);
        const present = new Set<number>();
        for (const m of tr.matchAll(PH)) present.add(Number(m[1]));
        // Si Google se comió algún marcador, descartamos este intento y traducimos sin proteger.
        if (names.every((_, i) => present.has(i))) {
          result = tidy(tr).replace(PH, (_, n) => names[Number(n)] ?? '');
        }
      }
    }
    if (result == null) result = tidy(await translateAll(key));
    mem.set(ck, result);
    persist(ck, result);
    return { text: result, translated: true };
  } catch {
    return { text: key, translated: false }; // sin red: inglés, y la UI lo avisa
  }
}
