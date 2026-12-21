import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from '../rn';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Application from 'expo-application';
import { checkForUpdate, isNewer, type UpdateInfo } from '../api/update';
import {
  getDownloadState,
  installReady,
  retryDownload,
  startDownload,
  subscribeDownload,
  type DlState,
} from '../api/updateDownload';
import { colors } from '../theme';

// Banner de actualización. La descarga la lleva un gestor persistente (updateDownload):
// sigue aunque cambies de pantalla y se reanuda tras cortes o al reabrir la app.
export default function UpdateBanner() {
  const insets = useSafeAreaInsets();
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [dl, setDl] = useState<DlState>(getDownloadState());

  useEffect(() => {
    checkForUpdate().then(setInfo).catch(() => {});
    return subscribeDownload(setDl);
  }, []);

  const version = info?.version ?? dl.version;
  // 'active' solo cuenta si la descarga es de una versión REALMENTE más nueva que la instalada;
  // así un resto 'ready'/'downloading' de una versión ya instalada no muestra el banner.
  const native = Application.nativeApplicationVersion ?? '0.0.0';
  const active = dl.status !== 'idle' && !!dl.version && isNewer(dl.version, native);
  // Se muestra si hay actualización disponible o una descarga en marcha.
  if ((!info || dismissed) && !active) return null;
  if (!version) return null;

  const pct = Math.round(dl.progress * 100);

  const sub =
    dl.status === 'downloading' ? `Descargando… ${pct}%`
    : dl.status === 'ready' ? 'Descarga lista'
    : dl.status === 'error' ? 'Sin conexión — reanudando…'
    : 'Toca para actualizar';

  return (
    <View style={[styles.wrap, { bottom: insets.bottom + 70 }]} pointerEvents="box-none">
      <View style={styles.card}>
        <Ionicons name="rocket" size={22} color={colors.accent} />
        <View style={styles.body}>
          <Text style={styles.title}>Nueva versión {version}</Text>
          <Text style={styles.sub} numberOfLines={1}>{sub}</Text>
          {dl.status === 'downloading' || dl.status === 'error' ? (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct}%` }]} />
            </View>
          ) : null}
        </View>

        {dl.status === 'downloading' ? (
          <ActivityIndicator color={colors.accent} />
        ) : dl.status === 'ready' ? (
          <Pressable style={styles.btn} onPress={installReady}>
            <Text style={styles.btnTxt}>Instalar</Text>
          </Pressable>
        ) : dl.status === 'error' ? (
          <Pressable style={styles.btn} onPress={retryDownload}>
            <Text style={styles.btnTxt}>Reintentar</Text>
          </Pressable>
        ) : (
          <>
            <Pressable style={styles.btn} onPress={() => info && startDownload(info.url, info.version)}>
              <Text style={styles.btnTxt}>Actualizar</Text>
            </Pressable>
            <Pressable hitSlop={10} onPress={() => setDismissed(true)}>
              <Ionicons name="close" size={20} color={colors.textDim} />
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'stretch' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: 12,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  body: { flex: 1 },
  title: { color: colors.text, fontSize: 14, fontWeight: '900' },
  sub: { color: colors.textDim, fontSize: 12, marginTop: 1 },
  track: { height: 5, borderRadius: 3, backgroundColor: colors.cardAlt, marginTop: 6, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent, borderRadius: 3 },
  btn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  btnTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
