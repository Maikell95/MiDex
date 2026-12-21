import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, ImageBackground, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from '../rn';
import {
  BattleController,
  battleSpriteCandidates,
  packShowdown,
  SAMPLE_OPPONENT,
  teamToPacked,
  type BattleMon,
  type BattleState,
} from '../api/battle';
import { loadMoveList } from '../api/dex';
import PokeImage from '../components/PokeImage';
import ScreenBackground from '../components/ScreenBackground';
import { typeEs } from '../localize';
import type { TeamStackParamList } from '../navigation';
import { getTeam, loadTeams, type SavedTeam } from '../team';
import { colors, typeColor } from '../theme';
import { formatName, STAT_ABBR, toId } from '../utils';

type Props = NativeStackScreenProps<TeamStackParamList, 'Battle'>;

const STATUS_ES: Record<string, string> = { brn: 'QUE', par: 'PAR', psn: 'ENV', tox: 'TOX', slp: 'DOR', frz: 'CON' };
const hasMoves = (t: SavedTeam) => t.members.some((m) => (m.set?.moves ?? []).some(Boolean));
const GIMMICK_FORMATS = [
  { id: 'gen9customgame', label: 'Tera (Gen 9)' },
  { id: 'gen8customgame', label: 'Dinamax (Gen 8)' },
  { id: 'gen7customgame', label: 'Megas + Z (Gen 7)' },
];

const FIELD_BG = require('../../assets/battlebg/arena-ia.jpg');

// Barra de PS animada (estilo caja de combate).
function HpFill({ pct }: { pct: number }) {
  const target = Math.max(0, Math.min(100, pct));
  const color = pct > 50 ? '#58d977' : pct > 20 ? '#f6c744' : '#e35442';
  const w = useRef(new Animated.Value(target)).current;
  useEffect(() => {
    Animated.timing(w, { toValue: target, duration: 500, useNativeDriver: false }).start();
  }, [target, w]);
  return (
    <View style={styles.hpTrack}>
      <Animated.View
        style={[styles.hpFill, { width: w.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }), backgroundColor: color }]}
      />
    </View>
  );
}

// Caja de datos del Pokémon (nombre + PS), como en los juegos.
function HpBox({ mon, side }: { mon?: BattleMon; side: 'top' | 'bottom' }) {
  if (!mon) return null;
  const pct = mon.maxhp ? Math.round((mon.hp / mon.maxhp) * 100) : mon.hp;
  const teraColor = mon.tera ? typeColor(mon.tera) : undefined;
  return (
    <View style={[styles.hpBox, side === 'top' ? styles.hpBoxTop : styles.hpBoxBottom]}>
      <View style={styles.hpBoxHead}>
        <Text style={styles.hpBoxName} numberOfLines={1}>{formatName(mon.name)}</Text>
        {mon.status ? <Text style={styles.statusBadge}>{STATUS_ES[mon.status] ?? mon.status.toUpperCase()}</Text> : null}
      </View>
      {mon.tera || mon.dynamax ? (
        <View style={styles.boxBadges}>
          {mon.dynamax ? <Text style={styles.dynaBadge}>DINAMAX</Text> : null}
          {mon.tera ? (
            <View style={[styles.teraBadge, { backgroundColor: teraColor }]}>
              <Ionicons name="diamond" size={8} color="#fff" />
              <Text style={styles.teraBadgeTxt}>{typeEs(mon.tera)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.hpBarRow}>
        <Text style={styles.hpLabel}>PS</Text>
        <HpFill pct={pct} />
      </View>
      {side === 'bottom' ? <Text style={styles.hpNums}>{mon.hp}/{mon.maxhp}</Text> : null}
      <BoostRow boosts={mon.boosts} />
    </View>
  );
}

// Etiquetas discretas de los cambios de estadística activos (solo las modificadas).
const BOOST_ABBR = STAT_ABBR;
const BOOST_ORDER = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion'];
function BoostRow({ boosts }: { boosts?: Record<string, number> }) {
  if (!boosts) return null;
  const items = BOOST_ORDER.filter((k) => boosts[k]);
  if (!items.length) return null;
  return (
    <View style={styles.boostRow}>
      {items.map((k) => {
        const n = boosts[k];
        const up = n > 0;
        return (
          <View key={k} style={[styles.boostChip, up ? styles.boostUp : styles.boostDown]}>
            <Text style={[styles.boostTxt, { color: up ? '#8EF2B0' : '#FF9C9C' }]}>{BOOST_ABBR[k] ?? k} {up ? '+' : '−'}{Math.abs(n)}</Text>
          </View>
        );
      })}
    </View>
  );
}

// Pokémon colocado sobre la plataforma del fondo (rival arriba-derecha, tú abajo-izquierda).
function Combatant({ mon, side }: { mon?: BattleMon; side: 'top' | 'bottom' }) {
  const back = side === 'bottom';
  const teraColor = mon?.tera ? typeColor(mon.tera) : undefined;
  if (!mon) return null;
  return (
    <View style={back ? styles.combatantPlayer : styles.combatantOpp}>
      <View style={[teraColor ? { borderColor: teraColor, borderWidth: 2, borderRadius: 60 } : null, mon.dynamax && styles.spriteDyna]}>
        <PokeImage
          sources={battleSpriteCandidates(mon.name, back, mon.dynamax)}
          style={[back ? styles.spritePlayer : styles.spriteOpp, mon.fainted && styles.spriteFaint]}
        />
        {mon.tera ? (
          <View style={[styles.teraGem, { backgroundColor: teraColor }]}><Ionicons name="diamond" size={11} color="#fff" /></View>
        ) : null}
      </View>
    </View>
  );
}

// Campo de combate estilo 4.ª/5.ª gen: fondo, plataformas y las dos cajas de PS.
function BattleField({ state }: { state: BattleState | null }) {
  const { width } = useWindowDimensions();
  // El campo ocupa TODO el ancho; el alto un poco mayor que 4:3 para una caja más grande
  // (el fondo con `cover` recorta un pelín arriba/abajo).
  return (
    <ImageBackground source={FIELD_BG} resizeMode="cover" style={[styles.field, { width, height: width * 0.82 }]}>
      <Combatant mon={state?.oppActive} side="top" />
      <Combatant mon={state?.myActive} side="bottom" />
      <HpBox mon={state?.oppActive} side="top" />
      <HpBox mon={state?.myActive} side="bottom" />
    </ImageBackground>
  );
}

export default function BattleScreen({ route, navigation }: Props) {
  const { teamId } = route.params;
  const [phase, setPhase] = useState<'setup' | 'battle'>('setup');
  const [myTeam, setMyTeam] = useState<SavedTeam | null>(null);
  const [teams, setTeams] = useState<SavedTeam[]>([]);
  const [state, setState] = useState<BattleState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [format, setFormat] = useState('gen9customgame');
  const [gimmickOn, setGimmickOn] = useState(false);
  const [switching, setSwitching] = useState(false);
  const moveEs = useRef<Record<string, string>>({});
  const moveType = useRef<Record<string, string>>({});
  const ctrl = useRef<BattleController | null>(null);
  const logRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    loadMoveList().then((list) => {
      const es: Record<string, string> = {};
      const ty: Record<string, string> = {};
      for (const m of list) { es[m.id] = m.nameEs; ty[m.id] = m.type; }
      moveEs.current = es;
      moveType.current = ty;
    });
    Promise.all([getTeam(teamId), loadTeams()])
      .then(([t, all]) => {
        if (!t) return setError('Equipo no encontrado.');
        if (!hasMoves(t)) return setError('Tu equipo no tiene movimientos asignados. Complétalo antes de combatir.');
        setMyTeam(t);
        setTeams(all.filter(hasMoves));
      })
      .catch((e) => setError(String(e?.message ?? e)));
    return () => ctrl.current?.destroy();
  }, [teamId]);

  useEffect(() => {
    logRef.current?.scrollToEnd({ animated: true });
  }, [state?.log.length]);

  const beginBattle = async (opp: SavedTeam | 'sample') => {
    if (!myTeam || starting) return;
    setStarting(true);
    try {
      const mine = await teamToPacked(myTeam);
      if (!mine.playable) return setError('Tu equipo no tiene movimientos.');
      const oppPacked = opp === 'sample' ? packShowdown(SAMPLE_OPPONENT) : (await teamToPacked(opp)).packed;
      const oppName = opp === 'sample' ? 'Rival' : opp.name;
      const c = new BattleController();
      c.translateMove = (en) => moveEs.current[toId(en)] ?? en;
      c.onUpdate = (s) => setState(s);
      ctrl.current = c;
      setPhase('battle');
      void c.start(mine.packed, oppPacked, format, 'Tú', oppName);
    } finally {
      setStarting(false);
    }
  };

  const onMove = (i1: number) => {
    ctrl.current?.chooseMove(i1, gimmickOn && !!state?.gimmick);
    setGimmickOn(false);
  };
  const onSwitch = (slot1: number) => {
    ctrl.current?.chooseSwitch(slot1);
    setSwitching(false);
  };

  if (error) {
    return (
      <ScreenBackground>
        <View style={styles.center}>
          <Ionicons name="alert-circle" size={40} color={colors.accent} />
          <Text style={styles.errorTxt}>{error}</Text>
          <Pressable style={styles.backBtn} onPress={() => navigation.goBack()}><Text style={styles.backTxt}>Volver</Text></Pressable>
        </View>
      </ScreenBackground>
    );
  }

  // --- Fase 1: elegir rival ---
  if (phase === 'setup') {
    return (
      <ScreenBackground>
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 30 }}>
          <Text style={styles.setupTitle}>Elige rival</Text>
          <Text style={styles.setupSub}>Combatirás con “{myTeam?.name ?? '…'}” contra el equipo que elijas.</Text>

          <Text style={styles.setupLabel}>Mecánica del combate</Text>
          <View style={styles.gimRow}>
            {GIMMICK_FORMATS.map((g) => (
              <Pressable key={g.id} style={[styles.gimChip, format === g.id && styles.gimChipOn]} onPress={() => setFormat(g.id)}>
                <Text style={[styles.gimTxt, format === g.id && styles.gimTxtOn]}>{g.label}</Text>
              </Pressable>
            ))}
          </View>
          {format !== 'gen9customgame' ? (
            <Text style={styles.gimNote}>⚠ Gen 7/8 usan Pokémon/movimientos de esa generación. Equipos con Pokémon modernos (gen 9) pueden no ser válidos.</Text>
          ) : null}

          <Text style={styles.setupLabel}>Rival</Text>
          <Pressable style={styles.oppCard} disabled={starting} onPress={() => beginBattle('sample')}>
            <View style={styles.oppIcon}><Ionicons name="hardware-chip" size={22} color={colors.accent} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.oppName}>Rival de muestra</Text>
              <Text style={styles.oppMeta}>Kingambit · Great Tusk · Dragapult</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
          </Pressable>

          <Text style={styles.setupLabel}>Tus equipos guardados</Text>
          {teams.length === 0 ? (
            <Text style={styles.setupSub}>No tienes otros equipos con movimientos. Crea uno para enfrentarlo.</Text>
          ) : (
            teams.map((t) => (
              <Pressable key={t.id} style={styles.oppCard} disabled={starting} onPress={() => beginBattle(t)}>
                <View style={styles.oppSprites}>
                  {t.members.slice(0, 3).map((m) => (
                    <PokeImage key={m.id} sources={battleSpriteCandidates(m.entry.name)} style={styles.oppMini} />
                  ))}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.oppName} numberOfLines={1}>{t.name}{t.id === teamId ? '  (mismo equipo)' : ''}</Text>
                  <Text style={styles.oppMeta}>{t.members.length} Pokémon</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
              </Pressable>
            ))
          )}
          {starting ? <ActivityIndicator style={{ marginTop: 16 }} color={colors.accent} /> : null}
        </ScrollView>
      </ScreenBackground>
    );
  }

  // --- Fase 2: combate ---
  const busy = !state || state.waiting;
  const showSwitchPanel = switching || state?.forceSwitch;

  return (
    <ScreenBackground>
      <BattleField state={state} />

      <ScrollView ref={logRef} style={styles.log} contentContainerStyle={{ padding: 8 }}>
        {(state?.log ?? []).map((l, i) => (
          <Text
            key={i}
            style={[
              styles.logLine,
              l.startsWith('—') && styles.logTurn,
              l.startsWith('🏆') && styles.logWin,
              l.includes('↳') && styles.logDmg,
              (l.includes('supereficaz') || l.includes('crítico')) && styles.logGood,
              l.includes('No es muy eficaz') && styles.logWeak,
              (l.includes('No afecta') || l.includes('falló') || l.includes('no funcionó') || l.includes('no pudo')) && styles.logMiss,
              l.includes('▲') && styles.logUp,
              l.includes('▼') && styles.logDown,
            ]}
          >
            {l}
          </Text>
        ))}
        {!state ? <Text style={styles.logLine}>Preparando el combate…</Text> : null}
      </ScrollView>

      <View style={styles.actions}>
        {state?.ended ? (
          <View style={styles.resultBox}>
            <Text style={styles.resultTxt}>{state.winner === 'Tú' ? '🏆 ¡Victoria!' : `Derrota — ganó ${state.winner}`}</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable style={styles.backBtn} onPress={() => { setState(null); setPhase('setup'); }}><Text style={styles.backTxt}>Otro combate</Text></Pressable>
              <Pressable style={styles.ghostBtn} onPress={() => navigation.goBack()}><Text style={styles.ghostTxt}>Salir</Text></Pressable>
            </View>
          </View>
        ) : showSwitchPanel ? (
          <View style={styles.switchPanel}>
            <Text style={styles.panelTitle}>{state?.forceSwitch ? 'Elige tu próximo Pokémon' : 'Cambiar a…'}</Text>
            <View style={styles.switchGrid}>
              {(state?.myTeam ?? []).map((m, i) => {
                const slot = i + 1;
                const can = state?.canSwitch.includes(slot);
                return (
                  <Pressable key={i} disabled={!can} style={[styles.switchBtn, !can && styles.switchDisabled]} onPress={() => onSwitch(slot)}>
                    <PokeImage sources={battleSpriteCandidates(m.name)} style={styles.switchMini} />
                    <Text style={styles.switchName} numberOfLines={1}>{formatName(m.name)}</Text>
                    <Text style={styles.switchHp}>{m.fainted ? 'debilitado' : `${m.hp}/${m.maxhp}`}</Text>
                  </Pressable>
                );
              })}
            </View>
            {!state?.forceSwitch ? <Pressable style={styles.cancelBtn} onPress={() => setSwitching(false)}><Text style={styles.cancelTxt}>Cancelar</Text></Pressable> : null}
          </View>
        ) : (
          <>
            <View style={styles.moveGrid}>
              {(state?.moves ?? []).map((mv, i) => {
                const ty = moveType.current[mv.id];
                return (
                  <Pressable
                    key={i}
                    disabled={mv.disabled || busy}
                    style={[styles.moveBtn, { backgroundColor: ty ? typeColor(ty) : colors.card }, (mv.disabled || busy) && styles.moveDisabled]}
                    onPress={() => onMove(i + 1)}
                  >
                    <Text style={styles.moveName} numberOfLines={1}>{moveEs.current[mv.id] ?? mv.name}</Text>
                    <Text style={styles.movePp}>PP {mv.pp}/{mv.maxpp}</Text>
                  </Pressable>
                );
              })}
              {busy && !state?.ended ? <View style={styles.waitOverlay}><ActivityIndicator color={colors.accent} /></View> : null}
            </View>
            <View style={styles.bottomRow}>
              {state?.gimmick ? (
                <Pressable style={[styles.teraBtn, gimmickOn && styles.teraOn]} onPress={() => setGimmickOn((v) => !v)}>
                  <Ionicons name="diamond" size={14} color={gimmickOn ? '#fff' : colors.accent} />
                  <Text style={[styles.teraTxt, gimmickOn && { color: '#fff' }]}>{state.gimmick.label}</Text>
                </Pressable>
              ) : <View />}
              <Pressable style={styles.switchToggle} disabled={busy} onPress={() => setSwitching(true)}>
                <Ionicons name="swap-horizontal" size={16} color={colors.text} />
                <Text style={styles.switchToggleTxt}>Cambiar</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  errorTxt: { color: colors.text, fontSize: 15, textAlign: 'center', fontWeight: '600' },

  // Setup
  setupTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  setupSub: { color: colors.textDim, fontSize: 13, marginTop: 4, marginBottom: 8 },
  setupLabel: { color: colors.text, fontSize: 14, fontWeight: '800', marginTop: 18, marginBottom: 8 },
  oppCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 10 },
  oppIcon: { width: 44, height: 44, borderRadius: 10, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center' },
  oppSprites: { flexDirection: 'row' },
  oppMini: { width: 40, height: 40, marginRight: -8 },
  oppName: { color: colors.text, fontSize: 15, fontWeight: '800' },
  oppMeta: { color: colors.textDim, fontSize: 12, marginTop: 2 },

  // Gimmick selector
  gimRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gimChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  gimChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  gimTxt: { color: colors.text, fontWeight: '800', fontSize: 12 },
  gimTxtOn: { color: '#fff' },
  gimNote: { color: colors.textDim, fontSize: 11, marginTop: 8, fontStyle: 'italic' },

  // Campo de combate (imagen 4:3 con las plataformas ya incluidas). El tamaño lo fija
  // BattleField según el ancho de pantalla; aquí solo el recorte.
  field: { alignSelf: 'center', position: 'relative', overflow: 'hidden' },
  // Posiciones en % del campo: rival recolocado hacia el centro y sobre el campo (no las
  // gradas); jugador en su posición original abajo-izquierda.
  combatantOpp: { position: 'absolute', top: '22%', right: '14%', alignItems: 'center' },
  // Sprite propio en su posición original (a Maikel le gustaba más abajo-izquierda).
  combatantPlayer: { position: 'absolute', bottom: '10%', left: '18%', alignItems: 'center' },
  spriteOpp: { width: 94, height: 94 },
  spritePlayer: { width: 118, height: 118 },
  spriteFaint: { opacity: 0.3 },
  spriteDyna: { borderWidth: 2, borderColor: '#E3350D', borderRadius: 60 },
  teraGem: { position: 'absolute', top: 2, right: 2, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#fff' },

  // Cajas de PS
  hpBox: { position: 'absolute', backgroundColor: 'rgba(20,24,34,0.86)', borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.22)', paddingHorizontal: 10, paddingVertical: 6, minWidth: '44%', maxWidth: '54%' },
  hpBoxTop: { top: 10, left: 10 },
  hpBoxBottom: { bottom: 10, right: 10 },
  hpBoxHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hpBoxName: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '800' },
  boxBadges: { flexDirection: 'row', gap: 4, marginTop: 3 },
  dynaBadge: { color: '#fff', backgroundColor: '#E3350D', fontSize: 8, fontWeight: '900', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
  teraBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5 },
  teraBadgeTxt: { color: '#fff', fontSize: 9, fontWeight: '800' },
  statusBadge: { color: '#fff', backgroundColor: colors.accent, fontSize: 9, fontWeight: '800', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
  hpBarRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  hpLabel: { color: '#f6c744', fontSize: 10, fontWeight: '900' },
  hpTrack: { flex: 1, height: 7, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.55)', overflow: 'hidden' },
  hpFill: { height: '100%', borderRadius: 4 },
  hpNums: { color: '#e8ecf3', fontSize: 10, fontWeight: '800', textAlign: 'right', marginTop: 2 },
  boostRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  boostChip: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, borderWidth: 1 },
  boostUp: { backgroundColor: 'rgba(46,204,113,0.16)', borderColor: 'rgba(46,204,113,0.5)' },
  boostDown: { backgroundColor: 'rgba(227,53,13,0.16)', borderColor: 'rgba(227,53,13,0.5)' },
  boostTxt: { fontSize: 10, fontWeight: '900' },

  log: { flex: 1, marginHorizontal: 12, marginTop: 8, backgroundColor: colors.card + 'cc', borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  logLine: { color: colors.textDim, fontSize: 11.5, lineHeight: 15 },
  logTurn: { color: colors.accent, fontWeight: '900', marginTop: 3, fontSize: 12 },
  logWin: { color: '#3FBF6F', fontWeight: '900', fontSize: 14 },
  logDmg: { color: '#e35442', fontWeight: '700' },
  logGood: { color: '#58d977', fontWeight: '800' },
  logWeak: { color: '#9aa3b2', fontWeight: '700' },
  logMiss: { color: '#c7cdd8', fontWeight: '700' },
  logUp: { color: '#5aa9f0', fontWeight: '800' },
  logDown: { color: '#f0a35a', fontWeight: '800' },

  actions: { padding: 12, gap: 10 },
  moveGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moveBtn: { width: '48%', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12, minHeight: 56, justifyContent: 'center' },
  moveDisabled: { opacity: 0.4 },
  moveName: { color: '#fff', fontWeight: '900', fontSize: 14 },
  movePp: { color: '#ffffffcc', fontSize: 11, fontWeight: '700', marginTop: 2 },
  waitOverlay: { position: 'absolute', right: 8, top: 8 },

  bottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  teraBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: colors.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  teraOn: { backgroundColor: colors.accent },
  teraTxt: { color: colors.accent, fontWeight: '800' },
  switchToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  switchToggleTxt: { color: colors.text, fontWeight: '800' },

  switchPanel: { gap: 8 },
  panelTitle: { color: colors.text, fontWeight: '800', fontSize: 14 },
  switchGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchBtn: { width: '31%', alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 6 },
  switchDisabled: { opacity: 0.4 },
  switchMini: { width: 44, height: 44 },
  switchName: { color: colors.text, fontWeight: '700', fontSize: 11, textAlign: 'center' },
  switchHp: { color: colors.textDim, fontSize: 10, marginTop: 1 },
  cancelBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelTxt: { color: colors.accent, fontWeight: '800' },

  resultBox: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  resultTxt: { color: colors.text, fontSize: 18, fontWeight: '900' },
  backBtn: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  backTxt: { color: '#fff', fontWeight: '800' },
  ghostBtn: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  ghostTxt: { color: colors.text, fontWeight: '800' },
});
