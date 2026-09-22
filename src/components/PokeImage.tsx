import React, { useEffect, useState } from 'react';
import { Image, ImageStyle, StyleProp } from '../rn';

// Los GIF animados (gen5ani) se ven a un tamaño; el resto (sprites estáticos: gen5, dex,
// artwork…) se ven más pequeños dentro de la casilla, así que se agrandan un poco.
const isGif = (uri: string) => /\.gif(\?|$)/i.test(uri);

// Imagen con cadena de fallbacks: si una URL falla (404), prueba la siguiente.
// Garantiza que siempre se muestre algo (la última suele ser el artwork oficial).
// `hdStyle` (opcional) se fusiona cuando la fuente que carga NO es un GIF, para agrandar
// un poco los sprites estáticos respecto a los animados.
export default function PokeImage({
  sources,
  style,
  hdStyle,
}: {
  sources: string[];
  style: StyleProp<ImageStyle>;
  hdStyle?: StyleProp<ImageStyle>;
}) {
  const [i, setI] = useState(0);

  // Si cambian las fuentes (otro Pokémon reciclado en la lista), reiniciamos.
  useEffect(() => {
    setI(0);
  }, [sources[0]]);

  const uri = sources[Math.min(i, sources.length - 1)];
  const enlarge = hdStyle && !isGif(uri);

  return (
    <Image
      source={{ uri }}
      style={enlarge ? [style, hdStyle] : style}
      resizeMode="contain"
      onError={() => setI((x) => (x < sources.length - 1 ? x + 1 : x))}
    />
  );
}
