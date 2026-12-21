import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from '../rn';
import { formatLabel } from '../api/competitive';
import { importShared, type SharedMember } from '../api/community';
import { loadPokedex } from '../api/dex';
import { loadItemIndex, resolveItem, type ItemIndex } from '../api/itemIndex';
import ItemIcon from '../components/ItemIcon';
import PokeImage from '../components/PokeImage';
import ScreenBackground from '../components/ScreenBackground';
import TypeBadge from '../components/TypeBadge';
import { typeEs } from '../localize';
import type { TeamStackParamList } from '../navigation';
import { natureEs } from '../natures';
import { colors } from '../theme';
import type { DexEntry, StatKey } from '../types';
import { abilityList, formatName, spriteCandidates, STAT_ABBR, toId } from '../utils';

type Props = NativeStackScreenProps<TeamStackParamList, 'CommunityDetail'>;

const EV_LBL = STAT_ABBR;
const EV_ORDER: StatKey[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const evText = (evs?: Partial<Record<StatKey, number>>) => {
  if (!evs) return '—';
  const parts = EV_ORDER.filter((k) => (evs[k] ?? 0) > 0).map((k) => `${evs[k]} ${EV_LBL[k]}`);
  return parts.length ? parts.join(' / ') : 'Sin EVs';
};

export default function CommunityDetailScreen({ route, navigation }: Props) {
  const { team } = route.params;
  const [byId, setById] = useState<Record<string, DexEntry>>({});
  const [itemIdx, setItemIdx] = useState<ItemIndex | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    loadPokedex().then((dex) => {
      const m: Record<string, DexEntry> = {};
      for (const e of Object.values(dex) as DexEntry[]) m[toId(e.name)] = e;
      setById(m);
    });
    loadItemIndex().then(setItemIdx).catch(() => {});
  }, []);

  const doImport = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const local = await importShared(team);
      navigation.navigate('TeamEdit', { teamId: local.id });
    } catch {
      Alert.alert('No se pudo importar', 'Inténtalo de nuevo.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 90 }}>
        <View style={styles.head}>
          <Text style={styles.name}>{team.name}</Text>
          <View style={styles.fmt}><Text style={styles.fmtTxt}>{formatLabel(team.format)}</Text></View>
        </View>
        <Text style={styles.author}>Hecho por {team.author || 'Anónimo'} · {team.members.length} Pokémon · Nv {team.level}</Text>

        {team.members.map((m: SharedMember, i) => {
          const e = byId[toId(m.species)];
          return (
            <View key={i} style={styles.member}>
              <View style={styles.mHead}>
                {e ? <PokeImage sources={spriteCandidates(e)} style={styles.sprite} /> : <View style={styles.sprite} />}
                <View style={{ flex: 1 }}>
                  <Text style={styles.mName}>{formatName(m.species)}</Text>
                  <View style={styles.badges}>
                    {e?.types.map((t) => <TypeBadge key={t} type={t} small />)}
                    {m.tera ? (
                      <View style={styles.tera}><Ionicons name="diamond" size={9} color="#fff" /><Text style={styles.teraTxt}>{typeEs(m.tera)}</Text></View>
                    ) : null}
                  </View>
                </View>
              </View>
              <View style={styles.rows}>
                <View style={styles.row}>
                  <Text style={styles.rowK}>Objeto</Text>
                  {m.item ? (
                    <View style={styles.rowItemV}>
                      {(() => { const it = resolveItem(itemIdx, m.item); return it ? <ItemIcon spritenum={it.spritenum} slug={it.slug} size={18} /> : null; })()}
                      <Text style={styles.rowItemName} numberOfLines={1}>{m.item}</Text>
                    </View>
                  ) : <Text style={styles.rowV} numberOfLines={1}>—</Text>}
                </View>
                <Row k="Habilidad" v={m.ability || (e ? abilityList(e)[0]?.name : undefined) || '—'} />
                <Row k="Naturaleza" v={natureEs(m.nature)} />
                <Row k="EVs" v={evText(m.evs)} />
              </View>
              <View style={styles.moves}>
                {(m.moves ?? []).filter(Boolean).map((mv, k) => (
                  <View key={k} style={styles.moveChip}>
                    <TypeBadge type={mv.type || 'normal'} small bare />
                    <Text style={styles.moveTxt} numberOfLines={1}>{mv.name}</Text>
                  </View>
                ))}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={styles.importBtn} onPress={doImport} disabled={importing}>
          {importing ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="download" size={18} color="#fff" />
              <Text style={styles.importTxt}>Importar a mis equipos</Text>
            </>
          )}
        </Pressable>
      </View>
    </ScreenBackground>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowK}>{k}</Text>
      <Text style={styles.rowV} numberOfLines={1}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: colors.text, fontSize: 20, fontWeight: '900', flex: 1 },
  fmt: { backgroundColor: colors.cardAlt, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  fmtTxt: { color: colors.textDim, fontSize: 11, fontWeight: '800' },
  author: { color: colors.accent, fontSize: 13, fontWeight: '700', marginTop: 4, marginBottom: 10 },

  member: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 10, marginBottom: 10 },
  mHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sprite: { width: 52, height: 52 },
  mName: { color: colors.text, fontSize: 15, fontWeight: '800' },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, flexWrap: 'wrap' },
  tera: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.accent, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  teraTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
  rows: { marginTop: 8, gap: 2 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  rowK: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  rowV: { color: colors.text, fontSize: 12, fontWeight: '700', flex: 1, textAlign: 'right' },
  rowItemV: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5, flex: 1 },
  rowItemName: { color: colors.text, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  moves: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  moveChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.cardAlt, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, width: '48%' },
  moveTxt: { color: colors.text, fontSize: 12, fontWeight: '700', flex: 1 },

  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 12, backgroundColor: colors.bg + 'ee', borderTopWidth: 1, borderColor: colors.border },
  importBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 13 },
  importTxt: { color: '#fff', fontWeight: '900', fontSize: 15 },
});
