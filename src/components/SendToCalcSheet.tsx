import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from '../rn';
import { sendMemberToCalc, useCalcValue, type CalcRole } from '../calcStore';
import type { TeamMember } from '../team';
import { colors } from '../theme';
import { formatName, spriteCandidates } from '../utils';
import BottomSheet from './BottomSheet';
import PokeImage from './PokeImage';

// Hoja para mandar un miembro del equipo a la calculadora de daño, eligiendo el puesto.
// Muestra quién ocupa ya cada puesto, para combinar Pokémon del mismo equipo sin rellenar
// nada otra vez (el otro puesto se conserva).
export default function SendToCalcSheet({
  member,
  teamLevel,
  onClose,
  onSent,
}: {
  member: TeamMember | null;
  teamLevel: number;
  onClose: () => void;
  onSent: () => void; // tras cargarlo (normalmente: navegar a la calculadora)
}) {
  const [attacker] = useCalcValue('attacker');
  const [defender] = useCalcValue('defender');
  const [busy, setBusy] = useState<CalcRole | null>(null);

  const send = async (role: CalcRole) => {
    if (!member || busy) return;
    setBusy(role);
    try {
      await sendMemberToCalc(member, role, teamLevel);
      onClose();
      onSent();
    } finally {
      setBusy(null);
    }
  };

  const Option = ({ role, title, icon }: { role: CalcRole; title: string; icon: 'flash' | 'shield' }) => {
    const current = role === 'attacker' ? attacker : defender;
    return (
      <Pressable style={({ pressed }) => [styles.opt, pressed && styles.optPressed]} onPress={() => send(role)}>
        <Ionicons name={icon} size={22} color={colors.accent} />
        <View style={styles.optBody}>
          <Text style={styles.optTitle}>{title}</Text>
          <Text style={styles.optSub} numberOfLines={1}>
            {current.entry ? `Ahora: ${formatName(current.name)} (se sustituye)` : 'Puesto vacío'}
          </Text>
        </View>
        {current.entry ? <PokeImage sources={spriteCandidates(current.entry)} style={styles.optSprite} /> : null}
        {busy === role ? <ActivityIndicator color={colors.accent} /> : null}
      </Pressable>
    );
  };

  return (
    <BottomSheet visible={!!member} onClose={onClose}>
      {member ? (
        <View style={styles.wrap}>
          <View style={styles.head}>
            <PokeImage sources={spriteCandidates(member.entry)} style={styles.headSprite} />
            <Text style={styles.title} numberOfLines={1}>
              Enviar {formatName(member.entry.name)} a la calculadora
            </Text>
          </View>
          <Text style={styles.hint}>Con su set: naturaleza, EVs, IVs, objeto, habilidad y movimientos.</Text>
          <Option role="attacker" title="Como atacante" icon="flash" />
          <Option role="defender" title="Como defensor" icon="shield" />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  headSprite: { width: 40, height: 40 },
  title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '800' },
  hint: { color: colors.textDim, fontSize: 12, paddingHorizontal: 4, marginTop: 4, marginBottom: 10 },
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopLeftRadius: 14,
    borderBottomRightRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  optPressed: { borderColor: colors.accent },
  optBody: { flex: 1 },
  optTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  optSub: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  optSprite: { width: 36, height: 36 },
});
