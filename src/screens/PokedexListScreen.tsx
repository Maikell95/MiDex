import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from '../rn';
import { loadMoveLearners, loadMoveList, loadSpeciesList, type MoveListItem } from '../api/dex';
import BottomSheet from '../components/BottomSheet';
import PokemonCard from '../components/PokemonCard';
import ScreenBackground from '../components/ScreenBackground';
import TypeBadge from '../components/TypeBadge';
import type { RootStackParamList } from '../navigation';
import { colors } from '../theme';
import type { DexEntry } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'Pokedex'>;
type Species = [string, DexEntry];

// Generación de una especie: la del propio dato si lo trae (formas nuevas, megas Z-A…),
// si no, por el rango de su número de Pokédex nacional.
const GEN_LAST_NUM = [151, 251, 386, 493, 649, 721, 809, 905, 1025];
function genOf(e: DexEntry): number {
  if (e.gen) return e.gen;
  const i = GEN_LAST_NUM.findIndex((last) => e.num <= last);
  return i === -1 ? 9 : i + 1;
}
const GENS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export default function PokedexListScreen({ navigation }: Props) {
  const [species, setSpecies] = useState<Species[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // Filtro por movimiento: qué especies lo aprenden.
  const [moveFilter, setMoveFilter] = useState<MoveListItem | null>(null);
  const [learners, setLearners] = useState<Map<string, Set<string>> | null>(null);
  const [moveList, setMoveList] = useState<MoveListItem[]>([]);
  const [pickingMove, setPickingMove] = useState(false);
  const [moveQuery, setMoveQuery] = useState('');
  // Filtro por generación (null = todas).
  const [genFilter, setGenFilter] = useState<number | null>(null);

  useEffect(() => {
    loadSpeciesList()
      .then(setSpecies)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    // Índice inverso mov→especies y lista de movs (en segundo plano; se cachean).
    loadMoveLearners().then(setLearners).catch(() => {});
    loadMoveList().then(setMoveList).catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    let list = species;
    if (genFilter) list = list.filter(([, e]) => genOf(e) === genFilter);
    if (moveFilter && learners) {
      const set = learners.get(moveFilter.id);
      list = set ? list.filter(([id]) => set.has(id)) : [];
    }
    const q = query.trim().toLowerCase();
    if (!q) return list;
    const isNum = /^\d+$/.test(q);
    return list.filter(([, e]) =>
      isNum ? String(e.num).includes(q) : e.name.toLowerCase().includes(q),
    );
  }, [species, query, moveFilter, learners, genFilter]);
  const anyFilter = !!moveFilter || genFilter !== null;

  const filteredMoves = useMemo(() => {
    const q = moveQuery.trim().toLowerCase();
    return q ? moveList.filter((m) => m.nameEs.toLowerCase().includes(q) || m.id.includes(q)) : moveList;
  }, [moveList, moveQuery]);

  const handlePress = useCallback(
    (id: string, entry: DexEntry) => navigation.navigate('Detalle', { id, entry }),
    [navigation],
  );

  const renderItem = useCallback(
    ({ item: [id, e] }: { item: Species }) => (
      <PokemonCard id={id} entry={e} onPress={handlePress} />
    ),
    [handlePress],
  );

  if (loading) {
    return (
      <ScreenBackground>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.dim}>Cargando Pokédex (todas las generaciones)…</Text>
        </View>
      </ScreenBackground>
    );
  }

  if (error) {
    return (
      <ScreenBackground>
        <View style={styles.center}>
          <Text style={styles.error}>No se pudo cargar la Pokédex.</Text>
          <Text style={styles.dim}>{error}</Text>
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <View style={styles.searchRow}>
        <TextInput
          style={[styles.search, { flex: 1 }]}
          placeholder="Buscar por nombre o número…"
          placeholderTextColor={colors.textDim}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
        <Pressable
          style={[styles.filterBtn, anyFilter && styles.filterBtnOn]}
          onPress={() => { setMoveQuery(''); setPickingMove(true); }}
        >
          <Ionicons name="options" size={20} color={anyFilter ? '#fff' : colors.accent} />
        </Pressable>
      </View>

      {anyFilter ? (
        <View style={styles.filterChipRow}>
          {genFilter !== null ? (
            <View style={styles.filterChip}>
              <Text style={styles.filterChipText}>Generación {genFilter}</Text>
              {!moveFilter ? <Text style={styles.filterCount}>{filtered.length}</Text> : <View style={{ marginLeft: 'auto' }} />}
              <Pressable hitSlop={8} onPress={() => setGenFilter(null)}>
                <Ionicons name="close-circle" size={18} color={colors.accent} />
              </Pressable>
            </View>
          ) : null}
          {moveFilter ? (
            <View style={styles.filterChip}>
              <Text style={styles.filterChipText}>Aprenden: {moveFilter.nameEs}</Text>
              <TypeBadge type={moveFilter.type} bare />
              <Text style={styles.filterCount}>{filtered.length}</Text>
              <Pressable hitSlop={8} onPress={() => setMoveFilter(null)}>
                <Ionicons name="close-circle" size={18} color={colors.accent} />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={styles.tierNote}>
          Los tiers reflejan los últimos cambios del competitivo (Smogon/plataformas oficiales).
        </Text>
      )}

      <FlatList
        data={filtered}
        keyExtractor={([id]) => id}
        numColumns={2}
        contentContainerStyle={styles.list}
        columnWrapperStyle={styles.column}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={50}
        windowSize={10}
        renderItem={renderItem}
        ListEmptyComponent={
          <Text style={[styles.dim, { textAlign: 'center', marginTop: 40 }]}>
            {moveFilter
              ? `Ningún Pokémon${genFilter ? ` de la ${genFilter}.ª generación` : ''} aprende ${moveFilter.nameEs}${query ? ` que coincida con “${query}”` : ''}.`
              : query ? `Sin resultados para “${query}”.` : 'Sin resultados.'}
          </Text>
        }
      />

      {/* Hoja de filtros: generación + movimiento */}
      <BottomSheet visible={pickingMove} onClose={() => setPickingMove(false)}>
        {(scroll) => (
          <>
            <Text style={styles.sheetTitle}>Filtrar por generación</Text>
            <View style={styles.genRow}>
              <Pressable style={[styles.genChip, genFilter === null && styles.genChipOn]} onPress={() => setGenFilter(null)}>
                <Text style={[styles.genChipText, genFilter === null && styles.genChipTextOn]}>Todas</Text>
              </Pressable>
              {GENS.map((g) => (
                <Pressable
                  key={g}
                  style={[styles.genChip, genFilter === g && styles.genChipOn]}
                  onPress={() => setGenFilter(genFilter === g ? null : g)}
                >
                  <Text style={[styles.genChipText, genFilter === g && styles.genChipTextOn]}>{g}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.sheetTitle}>Filtrar por movimiento</Text>
            <TextInput
              style={styles.moveSearch}
              placeholder="Buscar movimiento…"
              placeholderTextColor={colors.textDim}
              value={moveQuery}
              onChangeText={setMoveQuery}
            />
            <FlatList
              data={filteredMoves}
              keyExtractor={(m) => m.id}
              initialNumToRender={20}
              keyboardShouldPersistTaps="handled"
              {...scroll}
              renderItem={({ item }) => (
                <Pressable style={styles.moveOpt} onPress={() => { setMoveFilter(item); setPickingMove(false); }}>
                  <Text style={styles.moveOptName} numberOfLines={1}>{item.nameEs}</Text>
                  <TypeBadge type={item.type} small />
                  <Text style={styles.moveOptBp}>{item.category === 'Status' ? '—' : item.basePower || '—'}</Text>
                </Pressable>
              )}
            />
          </>
        )}
      </BottomSheet>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  center: { flex: 1, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dim: { color: colors.textDim, marginTop: 12, textAlign: 'center' },
  error: { color: colors.accent, fontWeight: '700', fontSize: 16 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginTop: 12, marginBottom: 6 },
  search: {
    backgroundColor: colors.card,
    color: colors.text,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 15,
  },
  filterBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  filterBtnOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterChipRow: { paddingHorizontal: 12, paddingBottom: 8, gap: 6 },
  filterChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, paddingLeft: 12, paddingRight: 8, paddingVertical: 8 },
  filterChipText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  filterCount: { color: colors.accent, fontWeight: '900', fontSize: 13, marginLeft: 'auto' },
  tierNote: { color: colors.textDim, fontSize: 11, paddingHorizontal: 16, paddingBottom: 8, fontStyle: 'italic' },
  list: { padding: 8 },
  column: { gap: 10, paddingHorizontal: 4 },

  genRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 2, paddingBottom: 12 },
  genChip: { minWidth: 34, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center' },
  genChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  genChipText: { color: colors.text, fontWeight: '800', fontSize: 13 },
  genChipTextOn: { color: '#fff' },
  sheetTitle: { color: colors.text, fontSize: 16, fontWeight: '800', paddingHorizontal: 4, paddingBottom: 8 },
  moveSearch: { backgroundColor: colors.card, color: colors.text, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  moveOpt: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 6, borderBottomWidth: 1, borderColor: colors.border },
  moveOptName: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  moveOptBp: { color: colors.textDim, fontSize: 12, width: 34, textAlign: 'right' },
});
