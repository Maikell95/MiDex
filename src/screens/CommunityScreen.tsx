import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from '../rn';
import { formatLabel } from '../api/competitive';
import { communityEnabled, deleteShared, getLikedIds, getMyTeamIds, likeTeam, listShared, type SharedTeam } from '../api/community';
import { loadPokedex } from '../api/dex';
import PokeImage from '../components/PokeImage';
import ScreenBackground from '../components/ScreenBackground';
import type { TeamStackParamList } from '../navigation';
import { colors } from '../theme';
import type { DexEntry } from '../types';
import { spriteCandidates, toId } from '../utils';

type Props = NativeStackScreenProps<TeamStackParamList, 'Community'>;

export default function CommunityScreen({ navigation }: Props) {
  const [items, setItems] = useState<SharedTeam[]>([]);
  const [byId, setById] = useState<Record<string, DexEntry>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<string | null>(null);
  const [sort, setSort] = useState<'recent' | 'likes'>('recent');
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [pendingDel, setPendingDel] = useState<SharedTeam | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    loadPokedex().then((dex) => {
      const m: Record<string, DexEntry> = {};
      for (const e of Object.values(dex) as DexEntry[]) m[toId(e.name)] = e;
      setById(m);
    });
    getMyTeamIds().then(setMine).catch(() => {});
    getLikedIds().then(setLiked).catch(() => {});
  }, []);

  const doDelete = async () => {
    if (!pendingDel?.id || deleting) return;
    const id = pendingDel.id;
    setDeleting(true);
    try {
      await deleteShared(id);
      setItems((arr) => arr.filter((x) => x.id !== id));
      setMine((s) => { const n = new Set(s); n.delete(id); return n; });
      setPendingDel(null);
    } catch {
      setPendingDel(null);
      void load(false); // recarga por si el estado quedó desincronizado
    } finally { setDeleting(false); }
  };

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      setItems(await listShared({ q: query, format: format ?? undefined, sort }));
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setLoading(false); setRefreshing(false);
    }
  }, [query, format, sort]);

  useEffect(() => { if (communityEnabled()) void load(); else setLoading(false); }, [load]);

  const formats = useMemo(() => Array.from(new Set(items.map((t) => t.format))).sort(), [items]);

  const onLike = async (t: SharedTeam) => {
    if (!t.id || liked.has(t.id)) return;
    setLiked((s) => new Set(s).add(t.id!));
    setItems((arr) => arr.map((x) => (x.id === t.id ? { ...x, likes: (x.likes ?? 0) + 1 } : x)));
    await likeTeam(t.id);
  };

  if (!communityEnabled()) {
    return (
      <ScreenBackground>
        <View style={styles.center}>
          <Ionicons name="cloud-offline" size={40} color={colors.textDim} />
          <Text style={styles.cfgTitle}>Comunidad sin configurar</Text>
          <Text style={styles.cfgTxt}>
            Añade tu Project URL y la anon key en{'\n'}<Text style={styles.code}>src/supabaseConfig.ts</Text> y corre el SQL de la tabla
            <Text style={styles.code}> shared_teams</Text> en Supabase.
          </Text>
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.search}
          placeholder="Buscar equipo…"
          placeholderTextColor={colors.textDim}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => load()}
          returnKeyType="search"
        />
        <Pressable style={styles.sortBtn} onPress={() => setSort((s) => (s === 'recent' ? 'likes' : 'recent'))}>
          <Ionicons name={sort === 'likes' ? 'flame' : 'time'} size={18} color={colors.accent} />
          <Text style={styles.sortTxt}>{sort === 'likes' ? 'Populares' : 'Recientes'}</Text>
        </Pressable>
      </View>

      {formats.length > 1 ? (
        <View style={styles.chipsRow}>
          <Chip label="Todos" on={!format} onPress={() => setFormat(null)} />
          {formats.map((f) => <Chip key={f} label={formatLabel(f)} on={format === f} onPress={() => setFormat(f)} />)}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.accent} /></View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.err}>No se pudo cargar la comunidad.</Text>
          <Text style={styles.cfgTxt}>{error}</Text>
          <Pressable style={styles.retry} onPress={() => load()}><Text style={styles.retryTxt}>Reintentar</Text></Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.id ?? t.name}
          contentContainerStyle={{ padding: 12, paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(false); }} tintColor={colors.accent} />}
          ListEmptyComponent={<Text style={styles.empty}>Aún no hay equipos. ¡Sé el primero en subir uno!</Text>}
          renderItem={({ item }) => (
            <Pressable style={styles.card} onPress={() => navigation.navigate('CommunityDetail', { team: item })}>
              <View style={styles.cardHead}>
                <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                <View style={styles.fmt}><Text style={styles.fmtTxt}>{formatLabel(item.format)}</Text></View>
              </View>
              <Text style={styles.author}>Hecho por {item.author || 'Anónimo'}</Text>
              <View style={styles.sprites}>
                {item.members.slice(0, 6).map((m, i) => {
                  const e = byId[toId(m.species)];
                  return e ? <PokeImage key={i} sources={spriteCandidates(e)} style={styles.sprite} />
                    : <View key={i} style={styles.sprite} />;
                })}
              </View>
              <View style={styles.cardFoot}>
                <Pressable style={styles.likeBtn} hitSlop={8} onPress={() => onLike(item)}>
                  <Ionicons name={item.id && liked.has(item.id) ? 'heart' : 'heart-outline'} size={18} color={colors.accent} />
                  <Text style={styles.likeTxt}>{item.likes ?? 0}</Text>
                </Pressable>
                <View style={styles.footRight}>
                  {item.id && mine.has(item.id) ? (
                    <Pressable style={styles.delBtn} hitSlop={8} onPress={() => setPendingDel(item)}>
                      <Ionicons name="trash-outline" size={16} color={colors.accent} />
                      <Text style={styles.delTxt}>Borrar</Text>
                    </Pressable>
                  ) : null}
                  <Text style={styles.openTxt}>Ver e importar ›</Text>
                </View>
              </View>
            </Pressable>
          )}
        />
      )}

      {/* Confirmar borrado de un equipo propio */}
      <Modal visible={!!pendingDel} transparent animationType="fade" onRequestClose={() => setPendingDel(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPendingDel(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <View style={styles.dialogIcon}><Ionicons name="trash" size={26} color={colors.accent} /></View>
            <Text style={styles.dialogTitle}>Borrar de la comunidad</Text>
            <Text style={styles.dialogMsg}>¿Seguro que quieres quitar “{pendingDel?.name}” de la comunidad? Esta acción no se puede deshacer.</Text>
            <View style={styles.dialogBtns}>
              <Pressable style={[styles.dialogBtn, styles.cancelBtn]} onPress={() => setPendingDel(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={[styles.dialogBtn, styles.deleteBtn]} onPress={doDelete} disabled={deleting}>
                {deleting ? <ActivityIndicator color="#fff" /> : <Text style={styles.deleteText}>Borrar</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenBackground>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.chip, on && styles.chipOn]} onPress={onPress}>
      <Text style={[styles.chipT, on && styles.chipTOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  cfgTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  cfgTxt: { color: colors.textDim, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  code: { color: colors.accent, fontWeight: '800' },
  err: { color: colors.accent, fontWeight: '800', fontSize: 15 },
  retry: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 9, marginTop: 6 },
  retryTxt: { color: '#fff', fontWeight: '800' },

  searchRow: { flexDirection: 'row', gap: 8, marginHorizontal: 12, marginTop: 12, marginBottom: 6, alignItems: 'center' },
  search: { flex: 1, backgroundColor: colors.card, color: colors.text, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, fontSize: 15 },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  sortTxt: { color: colors.accent, fontWeight: '800', fontSize: 12 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingBottom: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipT: { color: colors.text, fontWeight: '700', fontSize: 12 },
  chipTOn: { color: '#fff' },

  empty: { color: colors.textDim, textAlign: 'center', marginTop: 40, paddingHorizontal: 24 },
  card: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.text, fontSize: 16, fontWeight: '800', flex: 1 },
  fmt: { backgroundColor: colors.cardAlt, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  fmtTxt: { color: colors.textDim, fontSize: 11, fontWeight: '800' },
  author: { color: colors.accent, fontSize: 12, fontWeight: '700', marginTop: 2 },
  sprites: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 },
  sprite: { width: 42, height: 42 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  likeBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 2 },
  likeTxt: { color: colors.text, fontWeight: '800', fontSize: 13 },
  footRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  delBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  delTxt: { color: colors.accent, fontSize: 12, fontWeight: '800' },
  openTxt: { color: colors.textDim, fontSize: 12, fontWeight: '700' },

  backdrop: { flex: 1, backgroundColor: '#000a', alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', maxWidth: 360, backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 20, alignItems: 'center' },
  dialogIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent + '22', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  dialogTitle: { color: colors.text, fontSize: 18, fontWeight: '900', marginBottom: 6 },
  dialogMsg: { color: colors.textDim, fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 18 },
  dialogBtns: { flexDirection: 'row', gap: 10, width: '100%' },
  dialogBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  cancelBtn: { backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.text, fontWeight: '800', fontSize: 15 },
  deleteBtn: { backgroundColor: colors.accent },
  deleteText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
