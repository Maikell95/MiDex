import React, { useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from '../rn';
import { colors, typeColor } from '../theme';
import type { DexEntry } from '../types';
import { typeBackground, typeBackgroundFocus } from '../typeBackgrounds';
import { animatedSpriteCandidates, dexNumber, formatName } from '../utils';
import PokeImage from './PokeImage';
import TierBadge from './TierBadge';
import TypeBadge from './TypeBadge';
import TypeEmojiFloat from './TypeEmojiFloat';

interface Props {
  id: string;
  entry: DexEntry;
  onPress: (id: string, entry: DexEntry) => void;
}

// Tarjeta memoizada: solo se re-renderiza si cambia el id (mejora el rendimiento
// de la lista de ~1025 Pokémon).
function PokemonCard({ id, entry, onPress }: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const bg = typeBackground(entry.types[0]);
  const focus = typeBackgroundFocus(entry.types[0]);
  const tint = typeColor(entry.types[0]);
  // Tamaño real de la tarjeta (cambia en las tarjetas estiradas a ancho completo).
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  const pressIn = () =>
    Animated.spring(scale, { toValue: 0.95, useNativeDriver: true, speed: 50, bounciness: 0 }).start();
  const pressOut = () =>
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 40, bounciness: 6 }).start();

  return (
    <Pressable
      style={styles.pressable}
      onPress={() => onPress(id, entry)}
      onPressIn={pressIn}
      onPressOut={pressOut}
    >
      <Animated.View
        style={[styles.card, { transform: [{ scale }] }]}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          if (!box || box.w !== w || box.h !== h) setBox({ w, h });
        }}
      >
        {/* Fondo pixel-art según el tipo primario (volcán, costa, prado…) */}
        {/* Mientras no se conoce el tamaño de la tarjeta se pinta centrado (cover), para que el
            fondo aparezca desde el primer fotograma y no haya parpadeo. */}
        {bg ? (
          <Image
            source={bg}
            style={box ? bgFrame(box.w, box.h, focus?.zoom) : StyleSheet.absoluteFill}
            resizeMode={box ? 'stretch' : 'cover'}
            fadeDuration={0}
          />
        ) : null}
        {/* Emojis del tipo flotando suavemente sobre el fondo */}
        <TypeEmojiFloat type={entry.types[0]} />

        <View style={styles.cardHeader}>
          <Text style={styles.num}>{dexNumber(entry.num)}</Text>
          <TierBadge tier={entry.tier} />
        </View>
        <PokeImage sources={animatedSpriteCandidates(entry)} style={styles.sprite} hdStyle={styles.spriteHd} />

        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={1}>{formatName(entry.name)}</Text>
          <View style={styles.types}>
            {entry.types.map((t) => (
              <TypeBadge key={t} type={t} small />
            ))}
          </View>
        </View>
        <View style={[styles.accent, { backgroundColor: tint }]} />
      </Animated.View>
    </Pressable>
  );
}

const RADIUS = 18;
const BG_W = 256; // tamaño nativo de los fondos pixel-art
const BG_H = 288;

// Encuadre del fondo: escala tipo "cover" (sin huecos) y posición vertical según el tipo.
// - Tarjeta normal (~cuadrada) con `zoom`: se amplía y se encuadra la parte baja (suelo).
// - Tarjeta ancha (estirada): solo cover, centrado algo por debajo de la mitad para no
//   quedarse con la franja más oscura del borde inferior ni con el cielo vacío.
function bgFrame(w: number, h: number, zoom?: number) {
  const wide = w / h > 1.5;
  let scale = Math.max(w / BG_W, h / BG_H);
  if (zoom && !wide) scale = Math.max(scale, (w * zoom) / BG_H);
  const iw = BG_W * scale;
  const ih = BG_H * scale;
  const focusY = zoom ? (wide ? 0.62 : 1) : 0.5; // fracción de la imagen que queda en el centro
  const top = Math.min(0, Math.max(h - ih, h / 2 - focusY * ih));
  return { position: 'absolute' as const, width: iw, height: ih, left: (w - iw) / 2, top };
}

const styles = StyleSheet.create({
  pressable: { flex: 1 },
  card: {
    flex: 1,
    backgroundColor: colors.card,
    // Dos esquinas redondeadas (sup-izq e inf-der) y dos rectas.
    borderTopLeftRadius: RADIUS,
    borderBottomRightRadius: RADIUS,
    borderTopRightRadius: 0,
    borderBottomLeftRadius: 0,
    paddingTop: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12 },
  num: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  sprite: { width: '100%', height: 80, marginVertical: 6 },
  // Las fuentes HD (dex/artwork, p. ej. varias de 9.ª gen) se ven más pequeñas: se agrandan un poco.
  spriteHd: { height: 100, marginVertical: -4 },
  body: { paddingHorizontal: 12, paddingBottom: 12 },
  types: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  accent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  name: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});

// React.memo con comparación por id: evita re-renderizar tarjetas que no cambian.
export default React.memo(PokemonCard, (a, b) => a.id === b.id);
