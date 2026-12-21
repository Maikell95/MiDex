// Genera assets/data/namesEn.json: nombres EN de objetos y habilidades (id -> nombre) desde
// Pokémon Showdown. Los usa src/api/translate.ts para proteger nombres propios al traducir
// el texto de Smogon y restaurarlos con su nombre oficial en español.
// Ejecutar: node --dns-result-order=ipv4first scripts/build-names-en.mjs

import { writeFile } from 'node:fs/promises';

const SD = 'https://play.pokemonshowdown.com/data';
const toId = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

async function names(file) {
  const r = await fetch(`${SD}/${file}`);
  if (!r.ok) throw new Error(`${file} ${r.status}`);
  const t = await r.text();
  const out = {};
  // Solo extraemos `name:"..."` con regex (no se ejecuta código descargado).
  for (const m of t.matchAll(/\bname:"([^"]+)"/g)) out[toId(m[1])] = m[1];
  return out;
}

const [items, abilities] = await Promise.all([names('items.js'), names('abilities.js')]);
await writeFile(
  new URL('../assets/data/namesEn.json', import.meta.url),
  JSON.stringify({ items, abilities }),
);
console.log(`OK: ${Object.keys(items).length} objetos, ${Object.keys(abilities).length} habilidades`);
