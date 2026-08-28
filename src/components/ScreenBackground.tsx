import React from 'react';
import { StyleSheet, View } from 'react-native';

// Antes dibujaba el degradado + Poké Ball por pantalla. Ahora el fondo es GLOBAL
// (ver AppBackground, montado en la raíz), así que esto es un contenedor transparente
// para que el fondo único se vea de forma continua al cambiar de vista.
export default function ScreenBackground({ children }: { children: React.ReactNode }) {
  return <View style={styles.fill}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
