import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '../theme';
import PokeballIcon from './PokeballIcon';

// Fondo GLOBAL de la app: se renderiza una sola vez en la raíz, detrás de toda la
// navegación. Al ser único y fijo, no se "reinicia" al cambiar de vista/pestaña —
// el contenido se desliza por encima y el fondo permanece continuo.
export default function AppBackground() {
  return (
    <LinearGradient colors={['#1a1e2b', colors.bg]} style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={styles.watermarkTop}>
        <PokeballIcon size={300} color={colors.text} opacity={0.04} />
      </View>
      <View style={styles.watermarkBottom}>
        <PokeballIcon size={260} color={colors.text} opacity={0.04} />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  watermarkTop: { position: 'absolute', top: -60, right: -70 },
  watermarkBottom: { position: 'absolute', bottom: -60, left: -70 },
});
