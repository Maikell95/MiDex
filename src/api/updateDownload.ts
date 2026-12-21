// Gestor de descarga de actualizaciones PERSISTENTE y reanudable.
//
// Objetivos:
//  - Vive a nivel de módulo (no dentro de un componente): al salir de una pantalla o cambiar
//    de pestaña la descarga NO se cancela.
//  - Guarda el progreso en disco (documentDirectory, no cache) + estado en AsyncStorage, así
//    puede reanudarse tras un corte de conexión o tras reabrir la app (no reinicia desde 0).
//  - Reintenta solo (backoff) y reanuda al volver la app a primer plano.
//  - Cuando termina, lanza el instalador de Android (requiere la app en primer plano; si está
//    en segundo plano, queda "listo" y se instala al volver).
//
// Nota: Android no permite a una app normal mantener una descarga con la app CERRADA sin un
// servicio en primer plano nativo. Este gestor cubre: seguir descargando aunque cambies de
// pantalla, y reanudar automáticamente tras cortes o al reabrir la app.

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { AppState, Platform } from '../rn';
import { isNewer } from './update';

const KEY = 'update.download.v1';
const FILE = `${FileSystem.documentDirectory}midex-update.apk`; // persiste entre arranques

export type DlStatus = 'idle' | 'downloading' | 'error' | 'ready';
export interface DlState {
  status: DlStatus;
  progress: number; // 0..1
  version: string | null;
}

let state: DlState = { status: 'idle', progress: 0, version: null };
let target: { url: string; version: string } | null = null;
let current: FileSystem.DownloadResumable | null = null;
let running = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(s: DlState) => void>();

function emit(patch: Partial<DlState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}
export function getDownloadState(): DlState {
  return state;
}
export function subscribeDownload(fn: (s: DlState) => void): () => void {
  listeners.add(fn);
  fn(state);
  return () => { listeners.delete(fn); };
}

function clearRetry() {
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
}
async function save(data: Record<string, unknown>) {
  try { await AsyncStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ }
}
async function load(): Promise<Record<string, unknown> | null> {
  try { const raw = await AsyncStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

// ¿La versión guardada ya NO es más nueva que la instalada? (p. ej. un APK que se descargó
// con una versión anterior y que ya se instaló). En ese caso es un resto obsoleto.
function isStaleVersion(version: unknown): boolean {
  if (typeof version !== 'string' || !version) return true;
  return !isNewer(version, Application.nativeApplicationVersion ?? '0.0.0');
}

// Borra el APK descargado, limpia el estado persistido y vuelve a 'idle' sin emitir "ready".
// Evita que un resto de una actualización ya instalada relance el instalador o deje el banner.
async function discardStale() {
  clearRetry();
  target = null;
  running = false;
  try { await FileSystem.deleteAsync(FILE, { idempotent: true }); } catch { /* ignore */ }
  try { await AsyncStorage.removeItem(KEY); } catch { /* ignore */ }
  emit({ status: 'idle', progress: 0, version: null });
}

// Lanza el instalador si hay un APK listo y la app está en primer plano.
async function maybeInstall() {
  if (state.status !== 'ready' || AppState.currentState !== 'active') return;
  const saved = await load();
  // Nunca lances el instalador de una versión que ya no es más nueva que la instalada.
  if (isStaleVersion((saved?.version as string) ?? state.version)) { await discardStale(); return; }
  try {
    const uri = (saved?.fileUri as string) ?? FILE;
    const contentUri = await FileSystem.getContentUriAsync(uri);
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: contentUri,
      flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
      type: 'application/vnd.android.package-archive',
    });
  } catch { /* el usuario puede reintentar desde el banner */ }
}

function scheduleRetry(resumeData?: string) {
  clearRetry();
  retryTimer = setTimeout(() => {
    if (target && state.status !== 'ready') void runFrom(resumeData);
  }, 8000);
}

// Descarga/reanuda hasta terminar; ante cualquier corte guarda el punto y reintenta.
async function runFrom(resumeData?: string) {
  if (!target || running) return;
  running = true;
  clearRetry();
  emit({ status: 'downloading', version: target.version });
  const cb = (p: FileSystem.DownloadProgressData) => {
    if (p.totalBytesExpectedToWrite > 0) emit({ progress: p.totalBytesWritten / p.totalBytesExpectedToWrite });
  };
  current = FileSystem.createDownloadResumable(target.url, FILE, {}, cb, resumeData);
  try {
    const res = resumeData ? await current.resumeAsync() : await current.downloadAsync();
    if (!res?.uri) throw new Error('sin uri');
    emit({ status: 'ready', progress: 1 });
    await save({ url: target.url, version: target.version, ready: true, fileUri: res.uri });
    running = false;
    await maybeInstall();
  } catch {
    // Corte de red / app suspendida: capturamos el punto de reanudación y reintentamos.
    let rd: string | undefined;
    try { const s = await current?.pauseAsync(); rd = s?.resumeData; } catch { /* ignore */ }
    await save({ url: target.url, version: target.version, resumeData: rd });
    running = false;
    emit({ status: 'error' });
    scheduleRetry(rd);
  }
}

// Inicia la descarga de una versión (desde 0, limpiando restos de otra versión).
export async function startDownload(url: string, version: string) {
  if (Platform.OS !== 'android') return;
  const saved = await load();
  if (saved && saved.version !== version) {
    try { await FileSystem.deleteAsync(FILE, { idempotent: true }); } catch { /* ignore */ }
  }
  target = { url, version };
  emit({ status: 'downloading', progress: saved?.version === version ? state.progress : 0, version });
  await save({ url, version });
  // Si había un parcial de ESTA versión, reanuda; si no, empieza.
  void runFrom(saved?.version === version ? (saved?.resumeData as string | undefined) : undefined);
}

// Reintento manual (p. ej. botón del banner tras un error).
export function retryDownload() {
  if (!target) return;
  void load().then((s) => runFrom(s?.resumeData as string | undefined));
}

// Lanza el instalador cuando el APK ya está descargado (botón "Instalar").
export function installReady() {
  void maybeInstall();
}

// Al arrancar la app: si quedó una descarga a medias o lista, la retoma automáticamente.
export async function resumePendingDownload() {
  if (Platform.OS !== 'android') return;
  const saved = await load();
  if (!saved?.url || !saved?.version) return;
  // Si lo guardado corresponde a una versión que ya está instalada (o más vieja), es un
  // resto: bórralo y no muestres el banner ni relances el instalador.
  if (isStaleVersion(saved.version)) { await discardStale(); return; }
  target = { url: saved.url as string, version: saved.version as string };
  if (saved.ready) {
    emit({ status: 'ready', progress: 1, version: target.version });
    await maybeInstall();
    return;
  }
  emit({ status: 'downloading', progress: 0, version: target.version });
  void runFrom(saved.resumeData as string | undefined);
}

// Al volver a primer plano: reanuda si había error/parcial, o instala si ya estaba listo.
let appStateHooked = false;
export function initDownloadManager() {
  if (appStateHooked) return;
  appStateHooked = true;
  AppState.addEventListener('change', (st) => {
    if (st !== 'active' || !target) return;
    if (state.status === 'ready') void maybeInstall();
    else if (state.status === 'error' || state.status === 'downloading') retryDownload();
  });
}
