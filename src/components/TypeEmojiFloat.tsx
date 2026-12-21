import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from '../rn';
import { typeColor } from '../theme';
import { TYPE_ICON, type TypeIconDef } from '../typeIcons';

// Posición horizontal (%), tamaño y desfase de cada partícula: fijos para que todas
// las tarjetas del mismo tipo se vean igual y no haya saltos al reciclar la lista.
const PARTICLES = [
  { left: '10%', size: 14, delay: 0 },
  { left: '72%', size: 18, delay: 1500 },
  { left: '42%', size: 12, delay: 3000 },
] as const;

const DURATION = 4500; // ms que tarda una partícula en subir de abajo arriba

// Icono del tipo en color sólido, igual que en la ficha del Pokémon.
function SolidIcon({ def, size, color }: { def: TypeIconDef; size: number; color: string }) {
  return def.lib === 'fa5' ? (
    <FontAwesome5 name={def.name as any} size={size} color={color} solid />
  ) : (
    <Ionicons name={def.name as any} size={size} color={color} />
  );
}

function Particle({ def, color, left, size, delay }: { def: TypeIconDef; color: string; left: string; size: number; delay: number }) {
  const t = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(t, { toValue: 1, duration: DURATION, easing: Easing.linear, useNativeDriver: true }),
    );
    const timer = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [t, delay]);

  // Sube unos 120 px con un leve vaivén, aparece y se desvanece en los extremos (bucle sin corte).
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -120] });
  const translateX = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 4, 0, -4, 0] });
  const opacity = t.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 0.7, 0.7, 0] });

  return (
    <Animated.View style={[styles.particle, { left: left as `${number}%`, opacity, transform: [{ translateY }, { translateX }] }]}>
      <SolidIcon def={def} size={size} color={color} />
    </Animated.View>
  );
}

// Capa decorativa: iconos del tipo (color sólido) flotando suavemente sobre el fondo de la tarjeta.
// No intercepta toques y va por debajo del sprite y del texto.
export default function TypeEmojiFloat({ type }: { type: string }) {
  const key = type?.toLowerCase();
  const def = TYPE_ICON[key];
  if (!def) return null;
  const color = typeColor(key);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {PARTICLES.map((p, i) => (
        <Particle key={i} def={def} color={color} left={p.left} size={p.size} delay={p.delay} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  particle: { position: 'absolute', bottom: 30 },
});
