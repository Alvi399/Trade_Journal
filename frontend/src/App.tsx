import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveView,
  AuthConfig,
  BacktestTab,
  DEFAULT_INSTRUMENTS,
  JournalData,
  LogicMode,
  ProofImage,
  Rule,
  RulePreset,
  Trade,
  TradeKind,
  UnitMode,
} from './types';
import { calcStats, getTodayIso, nextPresetCode, nextRuleCode } from './lib/metrics';
import {
  API_MODE,
  isSessionUnlocked,
  loadAuth,
  loadData,
  markSessionLocked,
  markSessionUnlocked,
  normalizeJournalData,
  resetAllLocalData,
  saveAuth,
  saveData,
} from './lib/storage';
import { api } from './lib/api';
import { LockScreen } from './components/LockScreen';
import { AppNavigation } from './components/AppNavigation';
import { KalenderView } from './components/KalenderView';
import { BacktestView } from './components/BacktestView';
import { JurnalView } from './components/JurnalView';
import { TradeModal } from './components/TradeModal';
import { Lightbox } from './components/Lightbox';
import { SecurityModal } from './components/SecurityModal';
import { PairsModal } from './components/PairsModal';

export const App: React.FC = () => {
  const isApi = API_MODE === 'api';
  const [authLoading, setAuthLoading] = useState<boolean>(isApi);
  const [auth, setAuth] = useState<AuthConfig | null>(() => (isApi ? null : loadAuth()));
  const [unlocked, setUnlocked] = useState<boolean>(() => (isApi ? false : isSessionUnlocked(loadAuth())));
  const [data, setData] = useState<JournalData>(() =>
    isApi ? { rules: [], presets: [], pairs: [...DEFAULT_INSTRUMENTS], trades: [] } : loadData()
  );

  const [activeView, setActiveView] = useState<ActiveView>('kalender');
  const [mobileOpen, setMobileOpen] = useState(false);

  // Kalender state (default selalu ke hari ini)
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const [selectedDate, setSelectedDate] = useState(() => getTodayIso());
  const [calInstrument, setCalInstrument] = useState('ALL');
  const [calTimeframe, setCalTimeframe] = useState('ALL');
  const [calUnit, setCalUnit] = useState<UnitMode>('USD');

  // Backtest state
  const [btLogic, setBtLogic] = useState<LogicMode>('AND');
  const [btInst, setBtInst] = useState('ALL');
  const [btSession, setBtSession] = useState('ALL');
  const [btPresetIds, setBtPresetIds] = useState<string[]>([]);
  const [btTab, setBtTab] = useState<BacktestTab>('samples');

  // Jurnal state
  const [jSearch, setJSearch] = useState('');
  const [jStatus, setJStatus] = useState('ALL');
  const [jInstrument, setJInstrument] = useState('ALL');
  const [jTimeframe, setJTimeframe] = useState('ALL');
  const [jProof, setJProof] = useState('ALL');
  const [jRule, setJRule] = useState('ALL');
  const [jPreset, setJPreset] = useState('ALL');
  const [selectedJournalId, setSelectedJournalId] = useState<string | null>(
    () => data.trades.find((t) => t.date === getTodayIso())?.id || data.trades[0]?.id || null
  );

  // Modals / overlays
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [modalDefaultKind, setModalDefaultKind] = useState<TradeKind>('live');
  const [editTrade, setEditTrade] = useState<Trade | null>(null);
  const [presetDate, setPresetDate] = useState<string | null>(null);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [pairsOpen, setPairsOpen] = useState(false);
  const [lightboxTradeId, setLightboxTradeId] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const idleTimer = useRef<number | null>(null);
  const journalSearchRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const persistData = useCallback(
    (next: JournalData) => {
      setData(next);
      if (!isApi && !saveData(next)) {
        notify('Penyimpanan penuh, kurangi jumlah gambar bukti');
      }
    },
    [isApi, notify]
  );

  const loadRemoteData = useCallback(async () => {
    const remote = await api.bootstrap();
    const normalized = normalizeJournalData(remote);
    if (normalized) {
      setData(normalized);
      const firstLive = normalized.trades.find((t) => t.kind !== 'backtest');
      setSelectedJournalId(firstLive?.id || null);
    }
  }, []);

  useEffect(() => {
    if (!isApi) return;
    let active = true;
    (async () => {
      try {
        const status = await api.getAuthStatus();
        if (!active) return;
        if (status.initialized) {
          setAuth({
            hash: 'server-auth',
            hint: status.hint || '',
            idleMinutes: status.idleMinutes ?? 15,
            requireOnReload: status.requireOnReload ?? true,
          });
          if (status.unlocked) {
            await loadRemoteData();
            if (!active) return;
            setUnlocked(true);
          } else {
            setUnlocked(false);
          }
        } else {
          setAuth(null);
          setUnlocked(false);
        }
      } catch (err) {
        if (active) notify(err instanceof Error ? err.message : 'Gagal terhubung ke server API');
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [isApi, loadRemoteData, notify]);

  const lockApp = useCallback(
    (withToast = true) => {
      if (isApi) {
        void api.logout().catch(() => {});
      }
      setUnlocked(false);
      markSessionLocked();
      setTradeModalOpen(false);
      setSecurityOpen(false);
      setPairsOpen(false);
      setLightboxTradeId(null);
      setMobileOpen(false);
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      if (withToast) notify('Layar dikunci');
    },
    [isApi, notify]
  );

  const resetIdle = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    if (!unlocked || !auth || !auth.idleMinutes || auth.idleMinutes <= 0) return;
    idleTimer.current = window.setTimeout(() => {
      lockApp(true);
    }, auth.idleMinutes * 60 * 1000);
  }, [unlocked, auth, lockApp]);

  useEffect(() => {
    if (!unlocked) return;
    resetIdle();
    const onActivity = () => resetIdle();
    const events: (keyof DocumentEventMap)[] = ['mousemove', 'keydown', 'click', 'touchstart'];
    events.forEach((ev) => document.addEventListener(ev, onActivity, { passive: true }));
    return () => {
      events.forEach((ev) => document.removeEventListener(ev, onActivity));
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
  }, [unlocked, resetIdle]);

  // Quiet keyboard shortcuts: 1, 2, 3, N, L, /, Esc
  useEffect(() => {
    if (!unlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (lightboxTradeId) setLightboxTradeId(null);
        else if (tradeModalOpen) setTradeModalOpen(false);
        else if (pairsOpen) setPairsOpen(false);
        else if (securityOpen) setSecurityOpen(false);
        else if (mobileOpen) setMobileOpen(false);
        return;
      }

      if (inField || e.ctrlKey || e.metaKey || e.altKey || lightboxTradeId || tradeModalOpen || pairsOpen || securityOpen) {
        return;
      }

      if (e.key === '1') setActiveView('kalender');
      else if (e.key === '2') setActiveView('backtest');
      else if (e.key === '3') setActiveView('jurnal');
      else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setEditTrade(null);
        setModalDefaultKind(activeView === 'backtest' ? 'backtest' : 'live');
        setPresetDate(getTodayIso());
        setTradeModalOpen(true);
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        lockApp(true);
      } else if (e.key === '/') {
        e.preventDefault();
        setActiveView('jurnal');
        window.setTimeout(() => journalSearchRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unlocked, lightboxTradeId, tradeModalOpen, pairsOpen, securityOpen, mobileOpen, selectedDate, activeView, lockApp]);

  const usedPairs = useMemo(() => {
    const set = new Set<string>();
    data.trades.forEach((t) => {
      if (t.instrument) set.add(t.instrument);
    });
    return set;
  }, [data.trades]);

  const instruments = useMemo(() => {
    const set = new Set<string>(data.pairs && data.pairs.length > 0 ? data.pairs : DEFAULT_INSTRUMENTS);
    data.trades.forEach((t) => {
      if (t.instrument) set.add(t.instrument);
    });
    return Array.from(set);
  }, [data.pairs, data.trades]);

  const liveTrades = useMemo(
    () => data.trades.filter((t) => t.kind !== 'backtest'),
    [data.trades]
  );
  const backtestCount = useMemo(
    () => data.trades.filter((t) => t.kind === 'backtest').length,
    [data.trades]
  );

  const totalStats = useMemo(() => calcStats(liveTrades), [liveTrades]);

  // Trade actions
  const handleSaveTrade = async (trade: Trade, isEdit: boolean) => {
    const savedKind: TradeKind = trade.kind === 'backtest' ? 'backtest' : 'live';
    let nextTrade: Trade = { ...trade, kind: savedKind };
    if (isApi) {
      try {
        const res = isEdit
          ? await api.updateTrade(nextTrade)
          : await api.createTrade(nextTrade);
        // Use returned normalized proof URLs directly (eliminates ~3.5s GET /api/bootstrap refetch!)
        if (Array.isArray(res.images)) {
          nextTrade = { ...nextTrade, images: res.images };
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Gagal menyimpan trade ke server');
        return;
      }
    }
    const nextTrades = isEdit
      ? data.trades.map((t) => (t.id === nextTrade.id ? nextTrade : t))
      : [...data.trades, nextTrade];
    const nextPairs =
      data.pairs && !data.pairs.includes(nextTrade.instrument)
        ? [...data.pairs, nextTrade.instrument]
        : data.pairs;
    persistData({ ...data, pairs: nextPairs, trades: nextTrades });
    if (savedKind === 'live') {
      setSelectedDate(nextTrade.date);
      setSelectedJournalId(nextTrade.id);
      const [y, m] = nextTrade.date.split('-').map(Number);
      if (!Number.isNaN(y) && !Number.isNaN(m)) {
        setCalYear(y);
        setCalMonth(m - 1);
      }
    }
    setTradeModalOpen(false);
    setEditTrade(null);
    notify(
      isEdit
        ? 'Perubahan disimpan'
        : savedKind === 'backtest'
          ? 'Sampel backtest dicatat'
          : 'Trade harian dicatat'
    );
  };

  const handleFlipStatus = (tradeId: string) => {
    const current = data.trades.find((t) => t.id === tradeId);
    if (!current) return;
    const nextStatus = current.status === 'Win' ? ('Lose' as const) : ('Win' as const);
    const nextTrades = data.trades.map((t) =>
      t.id === tradeId ? { ...t, status: nextStatus } : t
    );
    persistData({ ...data, trades: nextTrades });
    if (isApi) {
      void api.flipTradeStatus(tradeId, nextStatus).catch((err) => {
        notify(err instanceof Error ? err.message : 'Gagal memperbarui status');
      });
    }
  };

  const handleToggleTradeRule = (tradeId: string, ruleId: string) => {
    const current = data.trades.find((t) => t.id === tradeId);
    const nextMet = !Boolean(current?.rules && current.rules[ruleId]);
    const nextTrades = data.trades.map((t) => {
      if (t.id !== tradeId) return t;
      return { ...t, rules: { ...t.rules, [ruleId]: nextMet } };
    });
    persistData({ ...data, trades: nextTrades });
    if (isApi) {
      void api.toggleTradeRule(tradeId, ruleId, nextMet).catch((err) => {
        notify(err instanceof Error ? err.message : 'Gagal memperbarui aturan');
      });
    }
  };

  const handleDeleteTrade = (tradeId: string) => {
    const nextTrades = data.trades.filter((t) => t.id !== tradeId);
    persistData({ ...data, trades: nextTrades });
    if (selectedJournalId === tradeId) {
      setSelectedJournalId(nextTrades[0]?.id || null);
    }
    if (isApi) {
      void api.deleteTrade(tradeId).catch((err) => {
        notify(err instanceof Error ? err.message : 'Gagal menghapus trade');
      });
    }
    notify('Trade dihapus');
  };

  const handleAddProof = (tradeId: string, img: ProofImage) => {
    const target = data.trades.find((t) => t.id === tradeId);
    if (!target) return;
    const updated: Trade = { ...target, images: [...target.images, img] };
    // Optimistic update so thumbnail shows immediately
    persistData({ ...data, trades: data.trades.map((t) => (t.id === tradeId ? updated : t)) });
    if (isApi) {
      void api
        .updateTrade(updated)
        .then((res) => {
          if (Array.isArray(res.images)) {
            setData((prev) => ({
              ...prev,
              trades: prev.trades.map((t) => (t.id === tradeId ? { ...t, images: res.images! } : t)),
            }));
          }
          notify('Bukti gambar ditambahkan');
        })
        .catch((err) => {
          setData((prev) => ({
            ...prev,
            trades: prev.trades.map((t) => (t.id === tradeId ? target : t)),
          }));
          notify(err instanceof Error ? err.message : 'Gagal mengunggah bukti');
        });
      return;
    }
    notify('Bukti gambar ditambahkan');
  };

  const handleRemoveProof = (tradeId: string, imgId: string) => {
    const target = data.trades.find((t) => t.id === tradeId);
    if (!target) return;
    const updated: Trade = { ...target, images: target.images.filter((i) => i.id !== imgId) };
    // Optimistic update so removal feels instant
    persistData({ ...data, trades: data.trades.map((t) => (t.id === tradeId ? updated : t)) });
    if (isApi) {
      void api
        .updateTrade(updated)
        .then(() => notify('Bukti gambar dihapus'))
        .catch((err) => {
          setData((prev) => ({
            ...prev,
            trades: prev.trades.map((t) => (t.id === tradeId ? target : t)),
          }));
          notify(err instanceof Error ? err.message : 'Gagal menghapus bukti');
        });
      return;
    }
    notify('Bukti gambar dihapus');
  };

  // Rule actions (setiap rule wajib dimiliki oleh satu preset)
  const handleAddRule = (partial: Omit<Rule, 'id' | 'filterActive'>) => {
    const owner = data.presets.find((p) => p.id === partial.presetId);
    if (!owner) {
      notify('Buat atau pilih preset terlebih dahulu sebelum menambah aturan');
      return;
    }
    if (isApi) {
      void api
        .addRule(partial)
        .then((created) => {
          const nextPresets = data.presets.map((p) =>
            p.id === created.presetId ? { ...p, ruleIds: [...p.ruleIds, created.id] } : p
          );
          setData((prev) => ({
            ...prev,
            rules: [...prev.rules, created],
            presets: nextPresets,
          }));
          notify(`Aturan ${created.id} ditambahkan ke ${created.presetId}`);
        })
        .catch((err) => notify(err instanceof Error ? err.message : 'Gagal menambah aturan'));
      return;
    }
    const newRule: Rule = {
      ...partial,
      presetId: owner.id,
      id: nextRuleCode(data.rules),
      filterActive: false,
    };
    const nextPresets = data.presets.map((p) =>
      p.id === owner.id ? { ...p, ruleIds: [...p.ruleIds, newRule.id] } : p
    );
    persistData({ ...data, rules: [...data.rules, newRule], presets: nextPresets });
    notify(`Aturan ${newRule.id} ditambahkan ke ${owner.id}`);
  };

  const handleToggleRuleFilter = (ruleId: string) => {
    const target = data.rules.find((r) => r.id === ruleId);
    const nextActive = !Boolean(target?.filterActive);
    const nextRules = data.rules.map((r) =>
      r.id === ruleId ? { ...r, filterActive: nextActive } : r
    );
    persistData({ ...data, rules: nextRules });
    if (isApi) {
      void api.patchRule(ruleId, { filterActive: nextActive }).catch(() => {});
    }
  };

  const handleResetRuleFilters = () => {
    persistData({
      ...data,
      rules: data.rules.map((r) => ({ ...r, filterActive: false })),
    });
    if (isApi) {
      void api.resetRuleFilters().catch(() => {});
    }
    notify('Filter aturan direset');
  };

  const handleDeleteRule = (ruleId: string) => {
    const nextRules = data.rules.filter((r) => r.id !== ruleId);
    const nextPresets = data.presets.map((p) => ({
      ...p,
      ruleIds: p.ruleIds.filter((id) => id !== ruleId),
    }));
    const nextTrades = data.trades.map((t) => {
      if (!t.rules || !(ruleId in t.rules)) return t;
      const copy = { ...t.rules };
      delete copy[ruleId];
      return { ...t, rules: copy };
    });
    persistData({ ...data, rules: nextRules, presets: nextPresets, trades: nextTrades });
    if (isApi) {
      void api.deleteRule(ruleId).catch(() => {});
    }
    if (jRule === ruleId) setJRule('ALL');
    notify(`Aturan ${ruleId} dihapus`);
  };

  // Preset actions
  const handleAddPreset = (partial: Omit<RulePreset, 'id'>) => {
    if (isApi) {
      void api
        .addPreset(partial)
        .then((created) => {
          setData((prev) => ({ ...prev, presets: [...prev.presets, created] }));
          notify(`Preset ${created.id} ditambahkan`);
        })
        .catch((err) => notify(err instanceof Error ? err.message : 'Gagal menambah preset'));
      return;
    }
    const newPreset: RulePreset = {
      ...partial,
      id: nextPresetCode(data.presets),
    };
    persistData({ ...data, presets: [...data.presets, newPreset] });
    notify(`Preset ${newPreset.id} ditambahkan`);
  };

  const handleUpdatePreset = (updated: RulePreset) => {
    const nextPresets = data.presets.map((p) => (p.id === updated.id ? updated : p));
    persistData({ ...data, presets: nextPresets });
    if (isApi) {
      void api.updatePreset(updated).catch(() => {});
    }
    notify(`Preset ${updated.id} diperbarui`);
  };

  const handleDeletePreset = (presetId: string) => {
    const removedRuleIds = new Set(
      data.rules.filter((r) => r.presetId === presetId).map((r) => r.id)
    );
    const nextPresets = data.presets.filter((p) => p.id !== presetId);
    const nextRules = data.rules.filter((r) => r.presetId !== presetId);
    const nextTrades = data.trades.map((t) => {
      const nextRulesMap = { ...(t.rules || {}) };
      removedRuleIds.forEach((rid) => delete nextRulesMap[rid]);
      return {
        ...t,
        rules: nextRulesMap,
        presetIds: (t.presetIds || []).filter((id) => id !== presetId),
      };
    });
    persistData({ ...data, rules: nextRules, presets: nextPresets, trades: nextTrades });
    if (isApi) {
      void api.deletePreset(presetId).catch(() => {});
    }
    setBtPresetIds((prev) => prev.filter((id) => id !== presetId));
    if (jPreset === presetId) setJPreset('ALL');
    if (removedRuleIds.has(jRule)) setJRule('ALL');
    notify(
      removedRuleIds.size > 0
        ? `Preset ${presetId} dan ${removedRuleIds.size} aturan di dalamnya dihapus`
        : `Preset ${presetId} dihapus`
    );
  };

  const handleToggleBtPreset = (presetId: string) => {
    setBtPresetIds((prev) =>
      prev.includes(presetId) ? prev.filter((id) => id !== presetId) : [...prev, presetId]
    );
  };

  const handleAddPair = (pair: string) => {
    const clean = pair.trim().toUpperCase();
    if (!clean) return;
    const base = data.pairs && data.pairs.length > 0 ? data.pairs : [...DEFAULT_INSTRUMENTS];
    if (base.includes(clean)) return;
    persistData({ ...data, pairs: [...base, clean] });
    if (isApi) {
      void api.addPair(clean).catch(() => {});
    }
    notify(`Pair ${clean} ditambahkan`);
  };

  const handleRemovePair = (pair: string) => {
    if (usedPairs.has(pair)) {
      notify(`Pair ${pair} sedang dipakai di catatan trade`);
      return;
    }
    const base = data.pairs && data.pairs.length > 0 ? data.pairs : [...DEFAULT_INSTRUMENTS];
    persistData({ ...data, pairs: base.filter((p) => p !== pair) });
    if (isApi) {
      void api.deletePair(pair).catch(() => {});
    }
    if (calInstrument === pair) setCalInstrument('ALL');
    if (btInst === pair) setBtInst('ALL');
    if (jInstrument === pair) setJInstrument('ALL');
    notify(`Pair ${pair} dihapus`);
  };

  const handleApplyPresetRules = (preset: RulePreset) => {
    const idSet = new Set(preset.ruleIds);
    persistData({
      ...data,
      rules: data.rules.map((r) => ({ ...r, filterActive: idSet.has(r.id) })),
    });
    notify(`Aturan dari ${preset.name} diterapkan ke filter`);
  };

  const lightboxTrade = useMemo(
    () => (lightboxTradeId ? data.trades.find((t) => t.id === lightboxTradeId) || null : null),
    [lightboxTradeId, data.trades]
  );

  if (authLoading) {
    return (
      <section className="lock-screen" aria-label="Memuat Lembar">
        <div className="lock-card" style={{ textAlign: 'center' }}>
          <div className="brand-title" style={{ marginBottom: 6 }}>Lembar</div>
          <div style={{ fontSize: 13 }} className="text-muted">Menghubungkan ke database...</div>
        </div>
      </section>
    );
  }

  if (!unlocked) {
    return (
      <>
        <LockScreen
          auth={auth}
          apiMode={isApi}
          onSetup={async (newAuth, rawPassword) => {
            if (isApi) {
              const res = await api.setupAuth(rawPassword || '', newAuth.hint);
              const nextAuth: AuthConfig = {
                hash: 'server-auth',
                hint: res.hint,
                idleMinutes: res.idleMinutes,
                requireOnReload: res.requireOnReload,
              };
              setAuth(nextAuth);
              await loadRemoteData();
              setUnlocked(true);
              notify('Kata sandi disimpan di server');
              return;
            }
            saveAuth(newAuth);
            setAuth(newAuth);
            markSessionUnlocked(newAuth);
            setUnlocked(true);
            notify('Kata sandi disimpan');
          }}
          onUnlock={async (rawPassword) => {
            if (isApi) {
              const res = await api.login(rawPassword || '');
              setAuth({
                hash: 'server-auth',
                hint: res.hint,
                idleMinutes: res.idleMinutes,
                requireOnReload: res.requireOnReload,
              });
              await loadRemoteData();
              setUnlocked(true);
              return;
            }
            markSessionUnlocked(auth);
            setUnlocked(true);
          }}
          onResetVault={async (answer) => {
            if (isApi) {
              await api.resetVault(answer);
              setAuth(null);
              setData({ rules: [], presets: [], pairs: [...DEFAULT_INSTRUMENTS], trades: [] });
              setSelectedJournalId(null);
              notify('Brankas server direset');
              return;
            }
            const fresh = resetAllLocalData();
            setAuth(null);
            setData(fresh);
            setSelectedJournalId(fresh.trades[0]?.id || null);
            notify('Brankas direset ke awal');
          }}
        />
        {toastMsg && (
          <div className="toast" role="status">
            {toastMsg}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <AppNavigation
        activeView={activeView}
        liveCount={liveTrades.length}
        backtestCount={backtestCount}
        totalStats={totalStats}
        mobileOpen={mobileOpen}
        onSelectView={setActiveView}
        onNewTrade={() => {
          setEditTrade(null);
          setModalDefaultKind(activeView === 'backtest' ? 'backtest' : 'live');
          setPresetDate(getTodayIso());
          setTradeModalOpen(true);
        }}
        onOpenPairs={() => setPairsOpen(true)}
        onOpenSecurity={() => setSecurityOpen(true)}
        onLock={() => lockApp(true)}
        onCloseMobile={() => setMobileOpen(false)}
        onOpenMobile={() => setMobileOpen(true)}
      />

      <main className="main-area">
        <div className="main-container">
          {activeView === 'kalender' && (
            <KalenderView
              trades={liveTrades}
              rules={data.rules}
              presets={data.presets}
              instruments={instruments}
              year={calYear}
              month={calMonth}
              selectedDate={selectedDate}
              filterInstrument={calInstrument}
              filterTimeframe={calTimeframe}
              unit={calUnit}
              onChangeMonth={(y, m) => {
                setCalYear(y);
                setCalMonth(m);
              }}
              onSelectDate={setSelectedDate}
              onFilterInstrument={setCalInstrument}
              onFilterTimeframe={setCalTimeframe}
              onChangeUnit={setCalUnit}
              onFlipStatus={handleFlipStatus}
              onToggleRule={handleToggleTradeRule}
              onEditTrade={(t) => {
                setEditTrade(t);
                setPresetDate(t.date);
                setTradeModalOpen(true);
              }}
              onDeleteTrade={handleDeleteTrade}
              onAddTradeOnDate={(iso) => {
                setEditTrade(null);
                setPresetDate(iso);
                setTradeModalOpen(true);
              }}
              onOpenLightbox={(tradeId, idx) => {
                setLightboxTradeId(tradeId);
                setLightboxIndex(idx);
              }}
            />
          )}

          {activeView === 'backtest' && (
            <BacktestView
              trades={data.trades}
              rules={data.rules}
              presets={data.presets}
              instruments={instruments}
              logic={btLogic}
              filterInstrument={btInst}
              filterSession={btSession}
              selectedPresetIds={btPresetIds}
              activeTab={btTab}
              onChangeLogic={setBtLogic}
              onFilterInstrument={setBtInst}
              onFilterSession={setBtSession}
              onTogglePresetFilter={handleToggleBtPreset}
              onClearPresetFilter={() => setBtPresetIds([])}
              onApplyPresetRules={handleApplyPresetRules}
              onAddPreset={handleAddPreset}
              onUpdatePreset={handleUpdatePreset}
              onDeletePreset={handleDeletePreset}
              onChangeTab={setBtTab}
              onToggleRuleFilter={handleToggleRuleFilter}
              onResetFilters={handleResetRuleFilters}
              onAddRule={handleAddRule}
              onDeleteRule={handleDeleteRule}
              onToggleTradeRule={handleToggleTradeRule}
              onFlipStatus={handleFlipStatus}
              onEditTrade={(t) => {
                setEditTrade(t);
                setModalDefaultKind(t.kind === 'backtest' ? 'backtest' : 'live');
                setPresetDate(t.date);
                setTradeModalOpen(true);
              }}
              onDeleteTrade={handleDeleteTrade}
              onOpenLightbox={(tradeId, idx) => {
                setLightboxTradeId(tradeId);
                setLightboxIndex(idx);
              }}
              onNewBacktest={() => {
                setEditTrade(null);
                setModalDefaultKind('backtest');
                setPresetDate(getTodayIso());
                setTradeModalOpen(true);
              }}
            />
          )}

          {activeView === 'jurnal' && (
            <JurnalView
              trades={liveTrades}
              rules={data.rules}
              presets={data.presets}
              instruments={instruments}
              search={jSearch}
              filterStatus={jStatus}
              filterInstrument={jInstrument}
              filterTimeframe={jTimeframe}
              filterProof={jProof}
              filterRule={jRule}
              filterPreset={jPreset}
              selectedId={selectedJournalId}
              searchInputRef={journalSearchRef}
              onSearch={setJSearch}
              onFilterStatus={setJStatus}
              onFilterInstrument={setJInstrument}
              onFilterTimeframe={setJTimeframe}
              onFilterProof={setJProof}
              onFilterRule={setJRule}
              onFilterPreset={setJPreset}
              onSelectTrade={setSelectedJournalId}
              onFlipStatus={handleFlipStatus}
              onToggleRule={handleToggleTradeRule}
              onAddProof={handleAddProof}
              onRemoveProof={handleRemoveProof}
              onEditTrade={(t) => {
                setEditTrade(t);
                setPresetDate(t.date);
                setTradeModalOpen(true);
              }}
              onDeleteTrade={handleDeleteTrade}
              onOpenLightbox={(tradeId, idx) => {
                setLightboxTradeId(tradeId);
                setLightboxIndex(idx);
              }}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      <TradeModal
        open={tradeModalOpen}
        editTrade={editTrade}
        defaultKind={modalDefaultKind}
        presetDate={presetDate}
        rules={data.rules}
        presets={data.presets}
        instruments={instruments}
        onClose={() => {
          setTradeModalOpen(false);
          setEditTrade(null);
        }}
        onSave={handleSaveTrade}
        onAddPair={handleAddPair}
        onNotify={notify}
      />

      <PairsModal
        open={pairsOpen}
        pairs={instruments}
        usedPairs={usedPairs}
        onClose={() => setPairsOpen(false)}
        onAddPair={handleAddPair}
        onRemovePair={handleRemovePair}
      />

      {auth && (
        <SecurityModal
          open={securityOpen}
          auth={auth}
          data={data}
          apiMode={isApi}
          onClose={() => setSecurityOpen(false)}
          onUpdateAuth={async (next, pwChange) => {
            if (isApi) {
              if (pwChange) {
                const res = await api.changePassword(pwChange.oldPassword, pwChange.newPassword, next.hint);
                setAuth({ ...next, hint: res.hint });
              } else {
                const res = await api.updateAuthSettings(next.idleMinutes, next.requireOnReload);
                setAuth({ ...next, idleMinutes: res.idleMinutes, requireOnReload: res.requireOnReload });
              }
              return;
            }
            saveAuth(next);
            setAuth(next);
            markSessionUnlocked(next);
          }}
          onImportData={(next) => {
            persistData(next);
            setSelectedJournalId(next.trades[0]?.id || null);
          }}
          onNotify={notify}
        />
      )}

      <Lightbox
        trade={lightboxTrade}
        index={lightboxIndex}
        onIndexChange={setLightboxIndex}
        onClose={() => setLightboxTradeId(null)}
      />

      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
};
