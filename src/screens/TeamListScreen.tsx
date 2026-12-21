import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from '../rn';
import { formatLabel } from '../api/competitive';
import { communityEnabled, getSavedAuthor, LIMIT_ERROR, SATURATED_ERROR, setSavedAuthor, TEAM_LIMIT_PER_FORMAT, uploadTeam } from '../api/community';
import PokeImage from '../components/PokeImage';
import ScreenBackground from '../components/ScreenBackground';
import type { TeamStackParamList } from '../navigation';
import { deleteTeam, loadTeams, newTeam, upsertTeam, type SavedTeam } from '../team';
import { colors } from '../theme';
import { spriteCandidates } from '../utils';

type Props = NativeStackScreenProps<TeamStackParamList, 'Team'>;

const hasMoves = (t: SavedTeam) => t.members.some((m) => (m.set?.moves ?? []).some(Boolean));

export default function TeamListScreen({ navigation }: Props) {
  const [teams, setTeams] = useState<SavedTeam[]>([]);
  const [pendingDelete, setPendingDelete] = useState<SavedTeam | null>(null);
  const [uploadFor, setUploadFor] = useState<SavedTeam | null>(null);
  const [author, setAuthor] = useState('');
  const [uploading, setUploading] = useState(false);
  const [authorError, setAuthorError] = useState(false);
  const [uploadResult, setUploadResult] = useState<{ ok: boolean; title: string; msg: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadTeams().then(setTeams);
    }, []),
  );
  useEffect(() => { getSavedAuthor().then(setAuthor); }, []);

  const doUpload = async () => {
    if (!uploadFor || uploading) return;
    const name = author.trim();
    if (!name) { setAuthorError(true); return; }
    setAuthorError(false);
    setUploading(true);
    try {
      await setSavedAuthor(name);
      await uploadTeam(uploadFor, name);
      setUploadFor(null);
      setUploadResult({ ok: true, title: '¡Equipo subido!', msg: 'Tu equipo ya está en la comunidad para que otros lo vean y copien.' });
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (msg.includes(LIMIT_ERROR)) {
        setUploadResult({
          ok: false,
          title: 'Límite alcanzado',
          msg: `Solo puedes tener ${TEAM_LIMIT_PER_FORMAT} equipos en ${formatLabel(uploadFor!.format)}. Borra uno tuyo en la Comunidad para subir otro.`,
        });
      } else if (msg.includes(SATURATED_ERROR)) {
        setUploadResult({
          ok: false,
          title: 'Comunidad saturada',
          msg: 'La Comunidad está saturada ahora mismo. Inténtalo de nuevo más tarde.',
        });
      } else {
        setUploadResult({ ok: false, title: 'No se pudo subir', msg });
      }
    } finally { setUploading(false); }
  };

  const create = async () => {
    const t = newTeam();
    await upsertTeam(t);
    navigation.navigate('TeamEdit', { teamId: t.id });
  };

  const doDelete = async () => {
    if (!pendingDelete) return;
    setTeams(await deleteTeam(pendingDelete.id));
    setPendingDelete(null);
  };

  return (
    <ScreenBackground>
      <View style={styles.headerRow}>
        <Pressable style={[styles.newBtn, { flex: 1, margin: 0 }]} onPress={create}>
          <Ionicons name="add" size={22} color="#fff" />
          <Text style={styles.newText}>Nuevo equipo</Text>
        </Pressable>
        <Pressable style={styles.commBtn} onPress={() => navigation.navigate('Community')}>
          <Ionicons name="people" size={19} color={colors.accent} />
          <Text style={styles.commTxt}>Comunidad</Text>
        </Pressable>
      </View>
      <FlatList
        data={teams}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <Text style={styles.empty}>Aún no tienes equipos. Crea uno con “Nuevo equipo”.</Text>
        }
        renderItem={({ item }) => (
          <Pressable
            style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
            onPress={() => navigation.navigate('TeamEdit', { teamId: item.id })}
            onLongPress={() => setPendingDelete(item)}
          >
            <View style={styles.cardHead}>
              <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
              <View style={styles.fmt}>
                <Text style={styles.fmtText}>{formatLabel(item.format)}</Text>
              </View>
            </View>
            <View style={styles.sprites}>
              {item.members.length ? (
                item.members.map((m) => (
                  <PokeImage key={m.id} sources={spriteCandidates(m.entry)} style={styles.sprite} />
                ))
              ) : (
                <Text style={styles.dim}>Equipo vacío</Text>
              )}
            </View>
            <View style={styles.actions}>
              {hasMoves(item) ? (
                <Pressable
                  style={({ pressed }) => [styles.battleBtn, { flex: 1 }, pressed && { opacity: 0.8 }]}
                  onPress={() => navigation.navigate('Battle', { teamId: item.id })}
                >
                  <Ionicons name="flash" size={17} color="#fff" />
                  <Text style={styles.battleTxt}>Combatir vs IA</Text>
                </Pressable>
              ) : null}
              {item.members.length > 0 && communityEnabled() ? (
                <Pressable style={styles.uploadBtn} onPress={() => setUploadFor(item)}>
                  <Ionicons name="cloud-upload" size={17} color={colors.accent} />
                  <Text style={styles.uploadTxt}>Subir</Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        )}
      />

      {/* Confirmación de borrado (estilo de la app) */}
      <Modal visible={!!pendingDelete} transparent animationType="fade" onRequestClose={() => setPendingDelete(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPendingDelete(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <View style={styles.dialogIcon}>
              <Ionicons name="trash" size={26} color={colors.accent} />
            </View>
            <Text style={styles.dialogTitle}>Borrar equipo</Text>
            <Text style={styles.dialogMsg}>
              ¿Seguro que quieres borrar “{pendingDelete?.name}”? Esta acción no se puede deshacer.
            </Text>
            <View style={styles.dialogBtns}>
              <Pressable style={[styles.dialogBtn, styles.cancelBtn]} onPress={() => setPendingDelete(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={[styles.dialogBtn, styles.deleteBtn]} onPress={doDelete}>
                <Text style={styles.deleteText}>Borrar</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Subir a la comunidad */}
      <Modal visible={!!uploadFor} transparent animationType="fade" onRequestClose={() => setUploadFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setUploadFor(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <View style={styles.dialogIcon}>
              <Ionicons name="cloud-upload" size={26} color={colors.accent} />
            </View>
            <Text style={styles.dialogTitle}>Subir a la comunidad</Text>
            <Text style={styles.dialogMsg}>Comparte “{uploadFor?.name}” para que otros lo vean y copien (EVs, naturaleza, objeto, habilidad y movimientos).</Text>
            <TextInput
              style={[styles.authorInput, authorError && styles.authorInputErr]}
              placeholder="Hecho por (tu nombre)"
              placeholderTextColor={colors.textDim}
              value={author}
              onChangeText={(t) => { setAuthor(t); if (authorError) setAuthorError(false); }}
              maxLength={24}
            />
            {authorError ? <Text style={styles.authorErrTxt}>Escribe quién hizo el equipo (“Hecho por”).</Text> : null}
            <View style={styles.dialogBtns}>
              <Pressable style={[styles.dialogBtn, styles.cancelBtn]} onPress={() => setUploadFor(null)}>
                <Text style={styles.cancelText}>Cancelar</Text>
              </Pressable>
              <Pressable style={[styles.dialogBtn, styles.deleteBtn]} onPress={doUpload} disabled={uploading}>
                {uploading ? <ActivityIndicator color="#fff" /> : <Text style={styles.deleteText}>Subir</Text>}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Resultado de la subida (estilo de la app) */}
      <Modal visible={!!uploadResult} transparent animationType="fade" onRequestClose={() => setUploadResult(null)}>
        <Pressable style={styles.backdrop} onPress={() => setUploadResult(null)}>
          <Pressable style={styles.dialog} onPress={() => {}}>
            <View style={[styles.dialogIcon, uploadResult?.ok ? styles.dialogIconOk : styles.dialogIconErr]}>
              <Ionicons name={uploadResult?.ok ? 'checkmark-circle' : 'alert-circle'} size={30} color={uploadResult?.ok ? '#2ecc71' : colors.accent} />
            </View>
            <Text style={styles.dialogTitle}>{uploadResult?.title}</Text>
            <Text style={styles.dialogMsg}>{uploadResult?.msg}</Text>
            <View style={styles.dialogBtns}>
              <Pressable style={[styles.dialogBtn, styles.okBtn]} onPress={() => setUploadResult(null)}>
                <Text style={styles.okText}>{uploadResult?.ok ? 'Genial' : 'Entendido'}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12 },
  commBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  commTxt: { color: colors.accent, fontWeight: '800', fontSize: 14 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  uploadBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 11 },
  uploadTxt: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  authorInput: { width: '100%', backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontSize: 15, marginBottom: 16 },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    margin: 12,
    paddingVertical: 12,
    borderRadius: 12,
  },
  newText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  empty: { color: colors.textDim, textAlign: 'center', marginTop: 30, paddingHorizontal: 24 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: 12,
    marginBottom: 10,
    padding: 12,
  },
  cardPressed: { opacity: 0.7 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  name: { color: colors.text, fontSize: 16, fontWeight: '800', flex: 1 },
  fmt: { backgroundColor: colors.cardAlt, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 },
  fmtText: { color: colors.textDim, fontSize: 11, fontWeight: '800' },
  sprites: { flexDirection: 'row', flexWrap: 'wrap' },
  sprite: { width: 44, height: 44 },
  dim: { color: colors.textDim, fontSize: 13, fontStyle: 'italic' },
  battleBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'stretch', marginTop: 12, backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 11 },
  battleTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },

  backdrop: { flex: 1, backgroundColor: '#000b', alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    alignItems: 'center',
  },
  dialogIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.accent + '22',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  dialogTitle: { color: colors.text, fontSize: 18, fontWeight: '900', marginBottom: 6 },
  dialogMsg: { color: colors.textDim, fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 18 },
  dialogBtns: { flexDirection: 'row', gap: 10, width: '100%' },
  dialogBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  cancelBtn: { backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.text, fontWeight: '800', fontSize: 15 },
  deleteBtn: { backgroundColor: colors.accent },
  deleteText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  dialogIconOk: { backgroundColor: '#2ecc7122' },
  dialogIconErr: { backgroundColor: colors.accent + '22' },
  okBtn: { backgroundColor: colors.accent },
  okText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  authorInputErr: { borderColor: colors.accent },
  authorErrTxt: { color: colors.accent, fontSize: 13, alignSelf: 'flex-start', marginTop: -10, marginBottom: 14, fontWeight: '700' },
});
