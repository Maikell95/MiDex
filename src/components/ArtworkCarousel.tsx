import React, { useRef, useState } from 'react';
import {
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  View,
} from '../rn';
import { colors } from '../theme';
import type { DexEntry } from '../types';
import { artworkUrl } from '../utils';

const SIZE = 220; // mismo tamaño que la imagen original

// Slug estilo Showdown para formas: "Baxcalibur-Mega" -> "baxcalibur-mega".
const sdSlug = (name: string) => name.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// URLs candidatas para la foto grande: artwork oficial y, si falla (p. ej. megas de gen 9
// que aún no tienen arte en PokéAPI), el sprite de Showdown de la forma, y por último el
// artwork de la especie base, para que nunca quede rota.
function artCandidates(entry: DexEntry, shiny: boolean): string[] {
  const out = [artworkUrl(entry, shiny)];
  if (entry.baseSpecies && entry.artId == null) {
    out.push(`https://play.pokemonshowdown.com/sprites/${shiny ? 'gen5-shiny' : 'gen5'}/${sdSlug(entry.name)}.png`);
  }
  out.push(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${shiny ? 'shiny/' : ''}${entry.num}.png`);
  return [...new Set(out)];
}

// Imagen que va probando candidatas al fallar (onError), hasta la última.
function FallbackImage({ uris }: { uris: string[] }) {
  const [i, setI] = useState(0);
  return (
    <Image
      source={{ uri: uris[Math.min(i, uris.length - 1)] }}
      style={styles.img}
      resizeMode="contain"
      onError={() => setI((n) => Math.min(n + 1, uris.length - 1))}
    />
  );
}

// Cabecera con artwork de tamaño fijo. Desliza a la izquierda para ver el shiny,
// a la derecha para volver al normal.
//
// Usamos un ScrollView horizontal con paginado en lugar de un PanResponder: el
// ScrollView coordina el gesto a nivel nativo (pide a los contenedores padre —incluido
// el PagerView de las pestañas— que no intercepten el toque), así el deslizamiento
// funciona de forma fiable dentro del dashboard con swipe entre vistas.
export default function ArtworkCarousel({ entry }: { entry: DexEntry }) {
  const [shiny, setShiny] = useState(false);
  const ref = useRef<ScrollView>(null);

  function onEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const page = Math.round(e.nativeEvent.contentOffset.x / SIZE);
    setShiny(page === 1);
  }

  return (
    <View style={styles.wrap}>
      {/* Contenedor de tamaño fijo: acota la altura del ScrollView (en Fabric el
          height en el propio ScrollView no siempre se respeta). */}
      <View style={styles.box}>
        <ScrollView
          ref={ref}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onEnd}
          onScrollEndDrag={onEnd}
          // Evita que un padre vertical/pager robe el gesto horizontal.
          directionalLockEnabled
        >
          <FallbackImage key={`${entry.num}-${entry.name}-n`} uris={artCandidates(entry, false)} />
          <FallbackImage key={`${entry.num}-${entry.name}-s`} uris={artCandidates(entry, true)} />
        </ScrollView>
      </View>

      <View style={styles.dots}>
        <View style={[styles.dot, !shiny && styles.dotActive]} />
        <View style={[styles.dot, shiny && styles.dotActive]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  box: { width: SIZE, height: SIZE, overflow: 'hidden' },
  img: { width: SIZE, height: SIZE },
  dots: { flexDirection: 'row', marginTop: 10 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.border, marginHorizontal: 4 },
  dotActive: { backgroundColor: colors.accent, width: 18 },
});
