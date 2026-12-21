// Capa competitiva (para el resumen de la Pokédex): análisis de Smogon vía data.pkmn.cc.
// Busca un overview en el formato del propio Pokémon (su tier) y, si no hay, en otros tiers de la
// MISMA generación (el más cercano primero), luego National Dex y por último generaciones anteriores.

import type { DexEntry, SmogonAnalysis, SmogonFormatAnalyses } from '../types';
import { formatLabel, loadAnalyses, tierToFormat } from './competitive';

export const formatForTier = (tier?: string) => tierToFormat(tier);

// Escala singles de la generación, de mayor a menor tier.
const SAME_GEN_LADDER = ['anythinggoes', 'ubers', 'ou', 'uu', 'ru', 'nu', 'pu', 'zu'];
// Formatos de generaciones anteriores a probar (por orden) como último recurso.
const OLDER_SUFFIXES = ['ou'];

export interface AnalysisResult {
  label: string; // "Gen 9 · OU", "Gen 5 · OU", "Gen 9 · Nat Dex"...
  summary: string; // párrafo resumen (overview, o descripción del primer set)
  format: string; // id del formato donde se encontró (para el análisis completo)
  name: string; // nombre con el que se encontró (base para megas)
  ownFormat: string | null; // formato propio del Pokémon según su tier (null = sin formato)
  notice?: string; // aviso cuando NO es el formato propio: "Sin análisis en RU; mostrando Gen 9 · UU"
}

// Un párrafo resumen: overview si existe; si no, la descripción del primer set; si no, comments.
function pickSummary(a: SmogonAnalysis): string | null {
  if (a.overview) return a.overview;
  if (a.sets) {
    const first = Object.values(a.sets)[0];
    if (first?.description) return first.description;
  }
  if (a.comments) return a.comments;
  return null;
}

// Formatos candidatos en orden de preferencia para un Pokémon.
function candidateFormats(own: string | null): string[] {
  const out: string[] = [];
  const m = own?.match(/^gen(\d+)(.+)$/);
  const suffix = m?.[2];
  // LC / NFE: solo su propio formato (un OU no tiene sentido como contexto de un Pichu).
  if (own && (suffix === 'lc' || suffix === 'nfe')) return [own];
  if (own && m) {
    out.push(own);
    // Otros tiers de la misma generación, el más cercano primero (primero el inferior, que es legal).
    const i = SAME_GEN_LADDER.indexOf(suffix!);
    if (i >= 0) {
      for (let d = 1; d < SAME_GEN_LADDER.length; d++) {
        for (const j of [i + d, i - d]) {
          if (j >= 0 && j < SAME_GEN_LADDER.length) out.push(`gen${m[1]}${SAME_GEN_LADDER[j]}`);
        }
      }
    }
  }
  out.push('gen9nationaldex');
  for (let g = 8; g >= 1; g--) for (const s of OLDER_SUFFIXES) out.push(`gen${g}${s}`);
  return [...new Set(out)];
}

// Busca un resumen del Pokémon. Para formas (megas/primal) usa también la especie base.
export async function getAnalysis(entry: DexEntry): Promise<AnalysisResult | null> {
  const names = entry.baseSpecies ? [entry.name, entry.baseSpecies] : [entry.name];
  const own = tierToFormat(entry.tier);

  for (const fmt of candidateFormats(own)) {
    try {
      const data = (await loadAnalyses(fmt)) as SmogonFormatAnalyses;
      for (const nm of names) {
        const a = data[nm];
        const summary = a ? pickSummary(a) : null;
        if (!summary) continue;
        let notice: string | undefined;
        if (fmt !== own) {
          const target = formatLabel(fmt);
          notice = own
            ? `Sin análisis en ${formatLabel(own).replace(/^Gen \d+ · /, '')}; mostrando ${target}`
            : `Sin análisis en la generación actual; mostrando ${target}`;
        }
        return { label: formatLabel(fmt), summary, format: fmt, name: nm, ownFormat: own, notice };
      }
    } catch {
      /* formato no disponible */
    }
  }
  return null;
}
