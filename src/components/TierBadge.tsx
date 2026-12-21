import { FontAwesome5, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text } from '../rn';
import { tierColor } from '../theme';

// Icono con "personalidad" para cada tier competitivo.
type IconDef = { lib: 'ion' | 'fa5'; name: string };
const TIER_ICON: Record<string, IconDef> = {
  AG: { lib: 'fa5', name: 'crown' }, // Anything Goes: la cima
  Uber: { lib: 'fa5', name: 'crown' },
  OU: { lib: 'ion', name: 'trophy' },
  UU: { lib: 'ion', name: 'medal' },
  RU: { lib: 'ion', name: 'ribbon' },
  NU: { lib: 'ion', name: 'star' },
  PU: { lib: 'ion', name: 'star-half' },
  ZU: { lib: 'ion', name: 'leaf' },
  LC: { lib: 'ion', name: 'egg' }, // Little Cup: Pokémon bebé
  NFE: { lib: 'ion', name: 'trending-up' }, // aún no ha evolucionado del todo
};
// Las "banlist" (UUBL, RUBL…) son frontera entre dos tiers: escudo.
const BL_ICON: IconDef = { lib: 'ion', name: 'shield-half' };

// Oscurece un color #rrggbb (factor 0–1) para el degradado.
function shade(hex: string, factor: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.round(v * factor).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

// Etiqueta de tier: degradado del color del tier, icono temático y el mismo corte de
// esquinas que las tarjetas (sup-izq e inf-der redondeadas, las otras rectas).
export default function TierBadge({ tier, large }: { tier?: string; large?: boolean }) {
  if (!tier || tier === 'Illegal') return null;
  const color = tierColor(tier);
  const icon = TIER_ICON[tier] ?? (tier.endsWith('BL') ? BL_ICON : null);
  const size = large ? 12 : 10;

  return (
    <LinearGradient
      colors={[color, shade(color, 0.62)]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.badge, large && styles.badgeLarge]}
    >
      {icon ? (
        icon.lib === 'fa5' ? (
          <FontAwesome5 name={icon.name as any} size={size - 1} color="#fff" solid style={styles.icon} />
        ) : (
          <Ionicons name={icon.name as any} size={size} color="#fff" style={styles.icon} />
        )
      ) : null}
      <Text style={[styles.text, large && styles.textLarge]}>{tier}</Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderTopLeftRadius: 8,
    borderBottomRightRadius: 8,
    borderTopRightRadius: 2,
    borderBottomLeftRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    // Sombra suave para que despegue del fondo pixel-art.
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  badgeLarge: { paddingHorizontal: 10, paddingVertical: 3 },
  icon: { marginRight: 4 },
  text: {
    color: '#fff',
    fontWeight: '900',
    fontSize: 11,
    letterSpacing: 0.5,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  textLarge: { fontSize: 13 },
});
