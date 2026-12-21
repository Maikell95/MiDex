// Genera assets/data/tiers-gen9.json: tier "real" de cada Pokémon derivado del USO ponderado
// en las estadísticas de Smogon (data.pkmn.cc, la misma fuente que usa la app).
// El tier estático de pokedex.json está desfasado (p. ej. Roaring Moon figura como Uber).
//
// Para refrescar:  node --dns-result-order=ipv4first scripts/build-tiers.mjs
// Se ejecuta solo cada mes con la GitHub Action .github/workflows/update-tiers.yml, que sube el
// fichero a main; la app lo descarga de ahí (src/api/dex.ts) sin necesidad de sacar otra versión.
// (--dns-result-order evita timeouts IPv6 de Node en algunas redes)
//
// Regla: el Pokémon se asigna al formato donde su uso ponderado es MÁS ALTO, ignorando usos
// por debajo del 0,5 %. LC solo cuenta si no aparece en ninguna tier "normal".

import { readFile, writeFile } from 'node:fs/promises';

const BASE = 'https://data.pkmn.cc/stats';
const MIN_USAGE = 0.005;
const FORMATS = [
  ['gen9ubers', 'Uber'], ['gen9ou', 'OU'], ['gen9uu', 'UU'], ['gen9ru', 'RU'],
  ['gen9nu', 'NU'], ['gen9pu', 'PU'], ['gen9zu', 'ZU'], ['gen9lc', 'LC'],
];

const best = new Map(); // nombre -> { tier, usage }
const meta = {};
for (const [fmt, tier] of FORMATS) {
  const r = await fetch(`${BASE}/${fmt}.json`);
  if (!r.ok) { console.warn(`sin datos: ${fmt} (${r.status})`); continue; }
  meta[fmt] = r.headers.get('last-modified') || null;
  const j = await r.json();
  const isLC = tier === 'LC';
  for (const [name, s] of Object.entries(j.pokemon)) {
    const u = s.usage?.weighted ?? 0;
    if (u < MIN_USAGE) continue;
    const cur = best.get(name);
    // LC solo se usa si no hay ninguna otra tier; el resto compite por mayor uso.
    if (isLC) { if (!cur) best.set(name, { tier, usage: u }); continue; }
    if (!cur || cur.tier === 'LC' || u > cur.usage) best.set(name, { tier, usage: u });
  }
}

const tiers = {};
for (const [name, v] of [...best].sort((a, b) => a[0].localeCompare(b[0]))) tiers[name] = v.tier;
const lastModified = Object.values(meta).filter(Boolean).sort().pop() || null;
const OUT = new URL('../assets/data/tiers-gen9.json', import.meta.url);

// Salvaguarda: si alguna descarga falló y salen muy pocos Pokémon, no se pisa el fichero bueno.
if (Object.keys(tiers).length < 200) {
  console.error(`Abortado: solo ${Object.keys(tiers).length} Pokémon (¿fallo de descarga?). No se escribe nada.`);
  process.exit(1);
}

// Si los tiers no han cambiado, no se reescribe (así la Action no hace commits vacíos).
try {
  const prev = JSON.parse(await readFile(OUT, 'utf8'));
  if (JSON.stringify(prev.tiers) === JSON.stringify(tiers)) {
    console.log(`Sin cambios: ${Object.keys(tiers).length} Pokémon (stats ${lastModified}).`);
    process.exit(0);
  }
} catch { /* no existía o ilegible: se escribe */ }

const out = { _meta: { source: BASE, generatedAt: new Date().toISOString(), lastModified, formats: meta, minUsage: MIN_USAGE }, tiers };
await writeFile(OUT, JSON.stringify(out, null, 1));
console.log(`OK: ${Object.keys(tiers).length} Pokémon, stats actualizadas ${lastModified}`);
