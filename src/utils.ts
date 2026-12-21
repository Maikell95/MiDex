import type { DexEntry, StatKey } from './types';

// Abreviaturas cortas de estadísticas, unificadas para TODA la UI (EVs, stats, cambios
// de combate). Mantener en español y coherentes en todas las pantallas. OJO: esto es solo
// para mostrar; el formato Showdown/Smogon (Atk/SpA/SpD…) va aparte y NO usa este mapa.
export const STAT_ABBR: Record<string, string> = {
  hp: 'PS', atk: 'Atq', def: 'Def', spa: 'AtE', spd: 'DfE', spe: 'Vel',
  accuracy: 'Prec', evasion: 'Eva',
};

// URL del artwork oficial (repo público de sprites de PokéAPI). Usa `artId` si está
// (megaevoluciones tienen su propio id); si no, el número de Pokédex.
// Con `shiny` devuelve la versión variocolor.
export function artworkUrl(entry: DexEntry, shiny = false): string {
  // Formas sin arte propio en PokéAPI (tipos de Arceus, etc.): usamos el sprite de
  // Showdown por slug, que sí existe por forma (dex y dex-shiny).
  if (entry.baseSpecies && entry.artId == null) {
    const dir = shiny ? 'dex-shiny' : 'dex';
    return `https://play.pokemonshowdown.com/sprites/${dir}/${spriteSlug(entry.name)}.png`;
  }
  const id = entry.artId ?? entry.num;
  const base = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork';
  return shiny ? `${base}/shiny/${id}.png` : `${base}/${id}.png`;
}

// Sprite pequeño para las tarjetas de la lista.
export function spriteUrl(entry: DexEntry): string {
  const id = entry.artId ?? entry.num;
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
}

// Minisprite oficial tipo "icono de caja" (gen 8). No existe para gen 9 -> usar fallback.
export function iconUrl(num: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-viii/icons/${num}.png`;
}

// Lista ordenada de URLs candidatas para el sprite. Si una falla (404) se prueba la
// siguiente; termina en el artwork oficial, que existe prácticamente para todo Pokémon
// (incluidas megas de Z-A y formas). Así ninguno queda sin minisprite.
export function spriteCandidates(entry: DexEntry, boxIcon = false): string[] {
  const repo = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';
  const front = (n: number) => `${repo}/${n}.png`;
  const art = (n: number) => `${repo}/other/official-artwork/${n}.png`;
  const icon = (n: number) => `${repo}/versions/generation-viii/icons/${n}.png`;

  const id = entry.artId ?? entry.num;
  const isForm = entry.artId != null && entry.artId !== entry.num;

  const out: string[] = [];
  if (boxIcon && !isForm) out.push(icon(entry.num)); // icono de caja para especies base
  // Formas sin arte propio en PokéAPI (p. ej. los tipos de Arceus): PokéAPI solo tiene el
  // sprite de la especie base, así que usamos el de Showdown por slug (correcto por forma).
  if (entry.baseSpecies && entry.artId == null) {
    const slug = spriteSlug(entry.name);
    out.push(`https://play.pokemonshowdown.com/sprites/dex/${slug}.png`);
    // Formas nuevas (p. ej. megas de gen 9) que aún no están en `dex/` sí existen en `gen5/`.
    // Así se ve la forma correcta en vez del sprite de la especie base.
    out.push(`https://play.pokemonshowdown.com/sprites/gen5/${slug}.png`);
  }
  // Preferimos SIEMPRE el sprite pixel pequeño (`front`); el artwork HD queda como respaldo.
  // Así la Pokédex y las miniaturas se ven en pixel-art (el HD se reserva para la foto grande).
  out.push(front(id), art(id));
  if (id !== entry.num) out.push(front(entry.num), art(entry.num)); // último recurso: base
  return out;
}

// Slug estilo Showdown para sprites de forma: "Arceus-Ground" -> "arceus-ground".
function spriteSlug(name: string): string {
  return name.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Candidatas para la Pokédex: SIEMPRE en pixel-art. Primero el GIF animado (gen5ani de
// Showdown); si no existe, el estático `gen5` (mismo estilo pixel, cubre gen 6+ y formas); y
// luego los sprites pequeños de PokéAPI (también pixel) vía spriteCandidates. El artwork HD
// queda solo como último recurso (para que nunca falte imagen), no como opción principal: el
// HD se reserva para la foto grande deslizable del detalle.
// Slug estilo Showdown: especie base -> sin guiones; forma -> base + '-' + resto (sin guiones).
export function animatedSpriteCandidates(entry: DexEntry): string[] {
  let slug: string;
  if (entry.baseSpecies) {
    const suffix = entry.name.slice(entry.baseSpecies.length);
    slug = suffix ? `${toId(entry.baseSpecies)}-${toId(suffix)}` : toId(entry.name);
  } else {
    slug = toId(entry.name);
  }
  const SD = 'https://play.pokemonshowdown.com/sprites';
  return [
    `${SD}/gen5ani/${slug}.gif`,
    `${SD}/gen5/${slug}.png`,
    ...spriteCandidates(entry),
  ];
}

// #001, #025, #150...
export function dexNumber(num: number): string {
  return `#${String(num).padStart(3, '0')}`;
}

// Nombre para MOSTRAR: cambia los guiones de forma por espacios ("Charizard-Mega-X" ->
// "Charizard Mega X"). No se usa para lógica interna (combate/calc esperan el guion).
// Se conservan las especies cuyo nombre real lleva guion.
const KEEP_HYPHEN = new Set(['Ho-Oh', 'Porygon-Z', 'Jangmo-o', 'Hakamo-o', 'Kommo-o']);
export function formatName(name: string): string {
  if (!name || KEEP_HYPHEN.has(name)) return name;
  return name.replace(/-/g, ' ');
}

export const STAT_ORDER: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];

export function statTotal(entry: DexEntry): number {
  return STAT_ORDER.reduce((sum, k) => sum + entry.baseStats[k], 0);
}

// Lista de habilidades (normal, oculta) a partir del objeto abilities.
export function abilityList(entry: DexEntry): Array<{ name: string; hidden: boolean }> {
  const out: Array<{ name: string; hidden: boolean }> = [];
  for (const [slot, name] of Object.entries(entry.abilities)) {
    if (name) out.push({ name, hidden: slot === 'H' });
  }
  return out;
}

// Convierte un nombre de habilidad/movimiento a su id de Showdown (minúsculas, sin símbolos).
export function toId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Entidades HTML frecuentes en los textos de Smogon.
const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#039;': "'",
  '&apos;': "'", '&nbsp;': ' ', '&mdash;': '—', '&ndash;': '–', '&hellip;': '…',
};

// Limpia el texto de análisis de Smogon: quita etiquetas HTML, decodifica entidades
// (incluidas las numéricas &#123;) y normaliza los espacios.
export function stripHtml(html?: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&[a-z]+;/gi, (e) => HTML_ENTITIES[e.toLowerCase()] ?? e)
    .replace(/\s+/g, ' ')
    .trim();
}
