import { AuthConfig, DEFAULT_INSTRUMENTS, JournalData, TIMEFRAMES } from '../types';
import { createSeedData } from './seed';

const DATA_KEY = 'lembar_journal_data_v3';
const AUTH_KEY = 'lembar_auth_v1';
const UNLOCK_SESSION_KEY = 'lembar_unlocked_session_v1';
const UNLOCK_LOCAL_KEY = 'lembar_unlocked_local_v1';

export const API_MODE = (import.meta.env.VITE_API_MODE || 'local') as 'local' | 'api';
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export function loadAuth(): AuthConfig | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (raw) return JSON.parse(raw) as AuthConfig;
  } catch {
    // ignore storage read error
  }
  return null;
}

export function saveAuth(auth: AuthConfig): void {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  } catch {
    // ignore storage write error
  }
}

export function clearAuth(): void {
  try {
    localStorage.removeItem(AUTH_KEY);
    sessionStorage.removeItem(UNLOCK_SESSION_KEY);
    localStorage.removeItem(UNLOCK_LOCAL_KEY);
  } catch {
    // ignore
  }
}

export function isSessionUnlocked(auth: AuthConfig | null): boolean {
  if (!auth || !auth.hash) return false;
  const requireOnReload = auth.requireOnReload !== false;
  if (requireOnReload) {
    return sessionStorage.getItem(UNLOCK_SESSION_KEY) === '1';
  }
  return (
    sessionStorage.getItem(UNLOCK_SESSION_KEY) === '1' ||
    localStorage.getItem(UNLOCK_LOCAL_KEY) === '1'
  );
}

export function markSessionUnlocked(auth: AuthConfig | null): void {
  sessionStorage.setItem(UNLOCK_SESSION_KEY, '1');
  if (auth && auth.requireOnReload === false) {
    localStorage.setItem(UNLOCK_LOCAL_KEY, '1');
  } else {
    localStorage.removeItem(UNLOCK_LOCAL_KEY);
  }
}

export function markSessionLocked(): void {
  sessionStorage.removeItem(UNLOCK_SESSION_KEY);
  localStorage.removeItem(UNLOCK_LOCAL_KEY);
}

export function normalizeJournalData(parsed: unknown): JournalData | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Partial<JournalData>;
  if (!Array.isArray(obj.trades) || !Array.isArray(obj.rules)) return null;
  const ruleIdSet = new Set(obj.rules.map((r) => r.id));
  const rawPresets = Array.isArray(obj.presets) ? obj.presets : null;
  const presets = rawPresets
    ? rawPresets.map((p) => ({
        ...p,
        id: String(p.id || 'P-01'),
        name: String(p.name || 'Preset aturan'),
        ruleIds: Array.isArray(p.ruleIds) ? p.ruleIds.filter((id) => ruleIdSet.has(id)) : [],
      }))
    : obj.rules.length > 0
      ? [
          {
            id: 'P-01',
            name: 'London Sweep H1+',
            description: 'Setup utama sesi London di H1 ke atas dengan RR minimal 1.50',
            ruleIds: obj.rules.map((r) => r.id),
          },
        ]
      : [];

  // Ensure every rule has a valid owning presetId if presets exist
  const presetIdSet = new Set(presets.map((p) => p.id));
  const fallbackPresetId = presets[0]?.id || '';
  const rules = obj.rules.map((r) => {
    const existing = r.presetId && presetIdSet.has(r.presetId) ? r.presetId : '';
    if (existing) return { ...r, presetId: existing };
    const owner = presets.find((p) => p.ruleIds.includes(r.id));
    return { ...r, presetId: owner?.id || fallbackPresetId };
  });

  // Sync preset.ruleIds with owning rules so presets always reflect their contained rules
  const syncedPresets = presets.map((p) => ({
    ...p,
    ruleIds: rules.filter((r) => r.presetId === p.id).map((r) => r.id),
  }));

  const rawPairs = Array.isArray(obj.pairs) ? obj.pairs : [];
  const pairSet = new Set<string>(DEFAULT_INSTRUMENTS);
  rawPairs.forEach((p) => {
    const clean = String(p || '').trim().toUpperCase();
    if (clean) pairSet.add(clean);
  });

  const trades = obj.trades.map((t) => {
    const inst = String(t.instrument || 'XAUUSD').toUpperCase();
    if (inst) pairSet.add(inst);
    return {
      ...t,
      kind: t.kind === 'backtest' ? ('backtest' as const) : ('live' as const),
      images: Array.isArray(t.images) ? t.images : [],
      rules: t.rules && typeof t.rules === 'object' ? t.rules : {},
      presetIds: Array.isArray(t.presetIds)
        ? t.presetIds.filter((id) => presetIdSet.has(id))
        : [],
      timeframe: t.timeframe && TIMEFRAMES.includes(t.timeframe) ? t.timeframe : 'H1',
      instrument: inst,
    };
  });
  return { rules, presets: syncedPresets, pairs: Array.from(pairSet), trades };
}

export function loadData(): JournalData {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) {
      const normalized = normalizeJournalData(JSON.parse(raw));
      if (normalized) return normalized;
    }
  } catch {
    // ignore corrupt storage
  }
  const seed = createSeedData();
  saveData(seed);
  return seed;
}

export function saveData(data: JournalData): boolean {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function resetAllLocalData(): JournalData {
  clearAuth();
  try {
    localStorage.removeItem(DATA_KEY);
  } catch {
    // ignore
  }
  const seed = createSeedData();
  saveData(seed);
  return seed;
}
