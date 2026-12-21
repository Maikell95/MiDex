// Fondos pixel-art por tipo (PNG generados en assets/typebg, editables en LibreSprite).
// require estático: Metro los empaqueta en el build.
import type { ImageSourcePropType } from './rn';

const BG: Record<string, ImageSourcePropType> = {
  normal: require('../assets/typebg/normal.png'),
  fire: require('../assets/typebg/fire.png'),
  water: require('../assets/typebg/water.png'),
  electric: require('../assets/typebg/electric.png'),
  grass: require('../assets/typebg/grass.png'),
  ice: require('../assets/typebg/ice.png'),
  fighting: require('../assets/typebg/fighting.png'),
  poison: require('../assets/typebg/poison.png'),
  ground: require('../assets/typebg/ground.png'),
  flying: require('../assets/typebg/flying.png'),
  psychic: require('../assets/typebg/psychic.png'),
  bug: require('../assets/typebg/bug.png'),
  rock: require('../assets/typebg/rock.png'),
  ghost: require('../assets/typebg/ghost.png'),
  dragon: require('../assets/typebg/dragon.png'),
  dark: require('../assets/typebg/dark.png'),
  steel: require('../assets/typebg/steel.png'),
  fairy: require('../assets/typebg/fairy.png'),
};

export function typeBackground(type: string): ImageSourcePropType | undefined {
  return BG[type?.toLowerCase()];
}

// Encuadre por tipo: por defecto el fondo se centra (cover). Para escenas cuyo motivo está
// abajo (la pradera de Planta), se amplía y se ancla al borde inferior para que se vea el suelo
// y no solo el cielo. `zoom` = alto de la imagen respecto al ancho de la tarjeta (1.125 = proporción original 256×288).
export const BG_FOCUS: Record<string, { zoom: number }> = {
  grass: { zoom: 1.45 },
  water: { zoom: 1.25 },
  bug: { zoom: 1.25 },
  poison: { zoom: 1.25 },
  fairy: { zoom: 1.25 },
  ice: { zoom: 1.25 },
  ground: { zoom: 1.25 },
  steel: { zoom: 1.25 },
  fighting: { zoom: 1.25 },
  psychic: { zoom: 1.25 },
  ghost: { zoom: 1.25 },
  dragon: { zoom: 1.25 },
  dark: { zoom: 1.25 },
  normal: { zoom: 1.25 },
};

export function typeBackgroundFocus(type: string): { zoom: number } | undefined {
  return BG_FOCUS[type?.toLowerCase()];
}
