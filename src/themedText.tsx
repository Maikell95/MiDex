import React from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput } from 'react-native';
import type { TextInput as RNTextInputType, TextProps, TextInputProps, TextStyle } from 'react-native';

// Tipografía estándar de la app: Poppins para lo destacado (títulos, nombres, números)
// e Inter para el texto. Las claves coinciden con las de useFonts en App.tsx.
export const FONTS = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  extrabold: 'Poppins_800ExtraBold',
};

// Mapea el fontWeight de cada estilo a la familia con ese grosor ya incorporado (RN no
// sintetiza la negrita en fuentes personalizadas): negritas -> Poppins, normal/medio -> Inter.
function familyFor(weight?: TextStyle['fontWeight']): string {
  const w = String(weight ?? '400');
  if (w === '800' || w === '900') return FONTS.extrabold;
  if (w === '700' || w === 'bold') return FONTS.bold;
  if (w === '600') return FONTS.semibold;
  if (w === '500') return FONTS.medium;
  return FONTS.regular;
}

// Ponemos nuestra fontFamily PRIMERO y el estilo original DESPUÉS, así un estilo que fije su
// propia fontFamily (p. ej. los iconos) mantiene la suya.
export const Text = React.forwardRef<RNText, TextProps>(function Text(props, ref) {
  const flat = (StyleSheet.flatten(props.style) || {}) as TextStyle;
  return <RNText ref={ref} {...props} style={[{ fontFamily: familyFor(flat.fontWeight) }, props.style]} />;
});

export const TextInput = React.forwardRef<RNTextInputType, TextInputProps>(function TextInput(props, ref) {
  const flat = (StyleSheet.flatten(props.style) || {}) as TextStyle;
  return <RNTextInput ref={ref} {...props} style={[{ fontFamily: familyFor(flat.fontWeight) }, props.style]} />;
});

// Conservamos las propiedades estáticas del original (p. ej. TextInput.State, usado por el
// manejo del teclado/foco) para no romper nada que las lea.
function hoistStatics(target: object, source: object) {
  for (const key of Object.getOwnPropertyNames(source)) {
    if (key in target) continue;
    try {
      Object.defineProperty(target, key, Object.getOwnPropertyDescriptor(source, key)!);
    } catch {
      /* propiedad no copiable */
    }
  }
}
hoistStatics(Text, RNText);
hoistStatics(TextInput, RNTextInput);
