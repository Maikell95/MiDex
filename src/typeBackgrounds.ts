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
