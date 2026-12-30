import React, { useEffect, useMemo, useState } from 'react';
import { Image as ImageIcon, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { PaginationBar } from './PaginationBar';
import {
  BacktestTab,
  DAYS_FULL_ID,
  DIRECTIONS,
  LogicMode,
  Rule,
  RuleOperator,
  RuleParam,
  RulePreset,
  RuleType,
  SESSIONS,
  TIMEFRAMES,
  Trade,
} from '../types';
import {
  calcStats,
  computeTradeMetrics,
  evaluateRule,
  fmtDateShort,
  fmtPct,
  fmtR,
  fmtRRRatio,
  fmtUSD,
  valColor,
} from '../lib/metrics';

interface BacktestViewProps {
  trades: Trade[];
  rules: Rule[];
  presets: RulePreset[];
  instruments: string[];
  logic: LogicMode;
  filterInstrument: string;
  filterSession: string;
  selectedPresetIds: string[];
  activeTab: BacktestTab;
  onChangeLogic: (val: LogicMode) => void;
  onFilterInstrument: (val: string) => void;
  onFilterSession: (val: string) => void;
  onTogglePresetFilter: (presetId: string) => void;
  onClearPresetFilter: () => void;
  onApplyPresetRules: (preset: RulePreset) => void;
  onAddPreset: (preset: Omit<RulePreset, 'id'>) => void;
  onUpdatePreset: (preset: RulePreset) => void;
  onDeletePreset: (presetId: string) => void;
  onChangeTab: (tab: BacktestTab) => void;
  onToggleRuleFilter: (ruleId: string) => void;
  onResetFilters: () => void;
  onAddRule: (rule: Omit<Rule, 'id' | 'filterActive'>) => void;
  onDeleteRule: (ruleId: string) => void;
  onToggleTradeRule: (tradeId: string, ruleId: string) => void;
  onFlipStatus: (tradeId: string) => void;
  onEditTrade: (trade: Trade) => void;
  onDeleteTrade: (tradeId: string) => void;
  onOpenLightbox: (tradeId: string, index: number) => void;
  onNewBacktest: () => void;
}

const PARAM_OPTIONS: { value: RuleParam; label: string }[] = [
  { value: 'rr', label: 'Rasio RR' },
  { value: 'risk', label: 'Risiko (USD)' },
  { value: 'timeframe', label: 'Time frame' },
  { value: 'instrument', label: 'Instrumen' },
  { value: 'session', label: 'Sesi' },
  { value: 'direction', label: 'Arah' },
  { value: 'mode', label: 'Mode input' },
  { value: 'proof', label: 'Bukti gambar' },
  { value: 'day', label: 'Hari' },
];

function operatorsForParam(param: RuleParam): RuleOperator[] {
  if (param === 'rr' || param === 'risk') return ['>=', '<=', '>', '<'];
  if (param === 'timeframe') return ['>=', '<=', '=', '!='];
  return ['=', '!='];
}

export const BacktestView: React.FC<BacktestViewProps> = ({
  trades,
  rules,
  presets,
  instruments,
  logic,
  filterInstrument,
  filterSession,
  selectedPresetIds,
  activeTab,
  onChangeLogic,
  onFilterInstrument,
  onFilterSession,
  onTogglePresetFilter,
  onClearPresetFilter,
  onApplyPresetRules,
  onAddPreset,
  onUpdatePreset,
  onDeletePreset,
  onChangeTab,
  onToggleRuleFilter,
  onResetFilters,
  onAddRule,
  onDeleteRule,
  onToggleTradeRule,
  onFlipStatus,
  onEditTrade,
  onDeleteTrade,
  onOpenLightbox,
  onNewBacktest,
}) => {
  const [dataSource, setDataSource] = useState<'backtest' | 'all'>('backtest');
  const [confirmDeleteTradeId, setConfirmDeleteTradeId] = useState<string | null>(null);
  const [samplePage, setSamplePage] = useState(1);
  const [samplePageSize, setSamplePageSize] = useState(15);

  useEffect(() => {
    setSamplePage(1);
  }, [dataSource, filterInstrument, filterSession, selectedPresetIds]);
  const [addingRulePresetId, setAddingRulePresetId] = useState<string | null>(null);
  const [ruleType, setRuleType] = useState<RuleType>('checklist');
  const [ruleName, setRuleName] = useState('');
  const [ruleParam, setRuleParam] = useState<RuleParam>('rr');
  const [ruleOp, setRuleOp] = useState<RuleOperator>('>=');
  const [ruleValue, setRuleValue] = useState('1.50');
  const [confirmDeleteRuleId, setConfirmDeleteRuleId] = useState<string | null>(null);

  // Preset inline builder state
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  const [presetName, setPresetName] = useState('');
  const [presetDesc, setPresetDesc] = useState('');
  const [presetRuleIds, setPresetRuleIds] = useState<string[]>([]);
  const [confirmDeletePresetId, setConfirmDeletePresetId] = useState<string | null>(null);

  const populationTrades = useMemo(() => {
    return trades.filter((t) => {
      if (dataSource === 'backtest' && t.kind !== 'backtest') return false;
      if (filterInstrument !== 'ALL' && t.instrument !== filterInstrument) return false;
      if (filterSession !== 'ALL' && t.session !== filterSession) return false;
      return true;
    });
  }, [trades, dataSource, filterInstrument, filterSession]);

  const activeRules = useMemo(() => rules.filter((r) => r.filterActive), [rules]);

  const passesFilter = (t: Trade): boolean => {
    if (selectedPresetIds.length > 0) {
      const pids = t.presetIds || [];
      const hasAnySelectedPreset = selectedPresetIds.some((id) => pids.includes(id));
      if (!hasAnySelectedPreset) return false;
    }
    if (activeRules.length === 0) return true;
    return activeRules.every((r) => evaluateRule(r, t));
  };

  const matchedTrades = useMemo(
    () => populationTrades.filter(passesFilter),
    [populationTrades, activeRules, selectedPresetIds]
  );

  const allStats = useMemo(() => calcStats(populationTrades), [populationTrades]);
  const sampleStats = useMemo(() => calcStats(matchedTrades), [matchedTrades]);

  const sortedSamples = useMemo(
    () =>
      [...populationTrades].sort((a, b) =>
        `${b.date}${b.time || ''}`.localeCompare(`${a.date}${a.time || ''}`)
      ),
    [populationTrades]
  );

  const impactRows = useMemo(() => {
    return rules
      .map((r) => {
        const met = populationTrades.filter((t) => evaluateRule(r, t));
        const notMet = populationTrades.filter((t) => !evaluateRule(r, t));
        const sMet = calcStats(met);
        const sNotMet = calcStats(notMet);
        const deltaWr =
          sMet.n > 0 && sNotMet.n > 0 ? sMet.winrate - sNotMet.winrate : 0;
        return { rule: r, sMet, sNotMet, deltaWr };
      })
      .sort((a, b) => b.deltaWr - a.deltaWr);
  }, [rules, populationTrades]);

  const handleParamChange = (p: RuleParam) => {
    setRuleParam(p);
    const ops = operatorsForParam(p);
    setRuleOp(ops[0]);
    if (p === 'rr') setRuleValue('1.50');
    else if (p === 'risk') setRuleValue('100');
    else if (p === 'timeframe') setRuleValue('H1');
    else if (p === 'instrument') setRuleValue(instruments[0] || 'XAUUSD');
    else if (p === 'session') setRuleValue('London');
    else if (p === 'direction') setRuleValue('Buy');
    else if (p === 'mode') setRuleValue('Harga Entry/SL/TP');
    else if (p === 'proof') setRuleValue('Ada bukti');
    else if (p === 'day') setRuleValue('Selasa');
  };

  const openRuleForm = (targetPresetId: string) => {
    if (addingRulePresetId === targetPresetId) {
      setAddingRulePresetId(null);
      return;
    }
    setAddingRulePresetId(targetPresetId);
    setRuleType('checklist');
    setRuleName('');
  };

  const handleSubmitRule = (e: React.FormEvent, targetPresetId: string) => {
    e.preventDefault();
    const targetPreset = presets.find((p) => p.id === targetPresetId);
    if (!targetPreset) return;
    if (ruleType === 'checklist') {
      const clean = ruleName.trim();
      if (!clean) return;
      onAddRule({ name: clean, type: 'checklist', presetId: targetPreset.id });
    } else {
      const paramLabel = PARAM_OPTIONS.find((o) => o.value === ruleParam)?.label || ruleParam;
      const generatedName = ruleName.trim() || `${paramLabel} ${ruleOp} ${ruleValue}`;
      onAddRule({
        name: generatedName,
        type: 'auto',
        presetId: targetPreset.id,
        param: ruleParam,
        operator: ruleOp,
        value: ruleValue,
      });
    }
    setRuleName('');
    setAddingRulePresetId(null);
  };

  const renderValueInput = () => {
    if (ruleParam === 'rr' || ruleParam === 'risk') {
      return (
        <input
          type="number"
          step="any"
          className="input mono tnum"
          value={ruleValue}
          onChange={(e) => setRuleValue(e.target.value)}
        />
      );
    }
    const choices: readonly string[] =
      ruleParam === 'timeframe'
        ? TIMEFRAMES
        : ruleParam === 'instrument'
          ? instruments
          : ruleParam === 'session'
            ? SESSIONS
            : ruleParam === 'direction'
              ? DIRECTIONS
              : ruleParam === 'mode'
                ? ['Harga Entry/SL/TP', 'RR Manual']
                : ruleParam === 'proof'
                  ? ['Ada bukti', 'Tanpa bukti']
                  : DAYS_FULL_ID;
    return (
      <select className="input" value={ruleValue} onChange={(e) => setRuleValue(e.target.value)}>
        {choices.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    );
  };

  const renderGroupTable = (title: string, groups: { label: string; items: Trade[] }[]) => (
    <div>
      <div
        style={{ padding: '14px 20px', fontSize: 13, fontWeight: 500 }}
        className="text-primary divider-b"
      >
        {title}
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Kategori</th>
              <th className="th-num">Trade</th>
              <th className="th-num">Menang / Kalah</th>
              <th className="th-num">Winrate</th>
              <th className="th-num">Ekspektansi</th>
              <th className="th-num">Net PnL</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const s = calcStats(g.items);
              return (
                <tr key={g.label}>
                  <td className="mono" style={{ fontWeight: 500 }}>
                    {g.label}
                  </td>
                  <td className="td-num mono tnum">{s.n}</td>
                  <td className="td-num mono tnum text-muted">
                    {s.wins}W · {s.losses}L
                  </td>
                  <td className="td-num mono tnum">{s.n > 0 ? fmtPct(s.winrate) : '—'}</td>
                  <td className={`td-num mono tnum ${valColor(s.expUsd)}`}>
                    {s.n > 0 ? fmtUSD(s.expUsd) : '—'}
                  </td>
                  <td className={`td-num mono tnum ${valColor(s.totalUsd)}`} style={{ fontWeight: 500 }}>
                    {s.n > 0 ? fmtUSD(s.totalUsd) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  const openNewPresetForm = () => {
    setEditingPresetId(null);
    setPresetName('');
    setPresetDesc('');
    setPresetRuleIds(rules.filter((r) => r.filterActive).map((r) => r.id));
    setShowPresetForm(true);
  };

  const openEditPresetForm = (p: RulePreset) => {
    setEditingPresetId(p.id);
    setPresetName(p.name);
    setPresetDesc(p.description || '');
    setPresetRuleIds([...p.ruleIds]);
    setShowPresetForm(true);
  };

  const handleSubmitPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = presetName.trim();
    if (!clean) return;
    if (editingPresetId) {
      onUpdatePreset({
        id: editingPresetId,
        name: clean,
        description: presetDesc.trim(),
        ruleIds: presetRuleIds,
      });
    } else {
      onAddPreset({
        name: clean,
        description: presetDesc.trim(),
        ruleIds: presetRuleIds,
      });
    }
    setShowPresetForm(false);
    setEditingPresetId(null);
    setPresetName('');
    setPresetDesc('');
    setPresetRuleIds([]);
  };

  const wrDiff = sampleStats.winrate - allStats.winrate;
  void logic;
  void onChangeLogic;
  void onApplyPresetRules;

  return (
    <div className="view-enter">
      <div className="page-header">
        <div>
          <h1 className="page-title">Backtest aturan</h1>
          <p className="page-subtitle">
            {dataSource === 'backtest'
              ? 'Data simulasi terpisah dari saldo & kalender jurnal harian'
              : 'Menggabungkan sampel backtest dan catatan jurnal harian'}
          </p>
        </div>

        <div className="flex-wrap">
          <div className="segmented" role="group" aria-label="Sumber data backtest">
            <button
              type="button"
              className={`segmented-btn trans${dataSource === 'backtest' ? ' is-active' : ''}`}
              onClick={() => setDataSource('backtest')}
            >
              Backtest
            </button>
            <button
              type="button"
              className={`segmented-btn trans${dataSource === 'all' ? ' is-active' : ''}`}
              onClick={() => setDataSource('all')}
            >
              Gabung
            </button>
          </div>

          <select
            className="input filter-control"
            aria-label="Filter instrumen backtest"
            value={filterInstrument}
            onChange={(e) => onFilterInstrument(e.target.value)}
          >
            <option value="ALL">Semua instrumen</option>
            {instruments.map((inst) => (
              <option key={inst} value={inst}>
                {inst}
              </option>
            ))}
          </select>

          <select
            className="input filter-control"
            aria-label="Filter sesi backtest"
            value={filterSession}
            onChange={(e) => onFilterSession(e.target.value)}
          >
            <option value="ALL">Semua sesi</option>
            {SESSIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-primary"
            onClick={onNewBacktest}
          >
            <Plus size={16} strokeWidth={1.5} />
            <span>Catat backtest</span>
          </button>
        </div>
      </div>

      {/* 5 Comparison Metric Cards */}
      <div className="metrics-5">
        <div className="metric-card">
          <div className="metric-label">Sampel lolos</div>
          <div className="metric-value tnum text-primary">
            {sampleStats.n}
            <span className="text-muted" style={{ fontSize: 15 }}>
              {' '}
              / {allStats.n}
            </span>
          </div>
          <div className="metric-sub tnum">
            {activeRules.length === 0 && selectedPresetIds.length === 0
              ? 'Semua trade aktif'
              : `${selectedPresetIds.length > 0 ? `${selectedPresetIds.length} preset` : ''}${selectedPresetIds.length > 0 && activeRules.length > 0 ? ' · ' : ''}${activeRules.length > 0 ? `${activeRules.length} aturan` : ''}`}
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Winrate sampel</div>
          <div className="metric-value tnum text-primary">{fmtPct(sampleStats.winrate)}</div>
          <div className={`metric-sub tnum ${valColor(wrDiff)}`}>
            Populasi {fmtPct(allStats.winrate)} ({wrDiff >= 0 ? '+' : ''}
            {Math.round(wrDiff)}%)
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Laba bersih USD</div>
          <div className={`metric-value tnum ${valColor(sampleStats.totalUsd)}`}>
            {fmtUSD(sampleStats.totalUsd)}
          </div>
          <div className="metric-sub tnum">Populasi {fmtUSD(allStats.totalUsd)}</div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Ekspektansi</div>
          <div className={`metric-value tnum ${valColor(sampleStats.expUsd)}`}>
            {fmtUSD(sampleStats.expUsd)}
          </div>
          <div className="metric-sub tnum">
            {fmtR(sampleStats.expR)} · Pop. {fmtUSD(allStats.expUsd)}
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Drawdown maks</div>
          <div className={`metric-value tnum ${sampleStats.maxDdUsd > 0 ? 'text-lose' : 'text-primary'}`}>
            {sampleStats.maxDdUsd > 0 ? `-${fmtUSD(sampleStats.maxDdUsd, false)}` : '$0'}
          </div>
          <div className="metric-sub tnum">
            {sampleStats.maxDdR > 0 ? `-${sampleStats.maxDdR.toFixed(2)}R` : '0.00R'} · Streak {sampleStats.maxW}W/{sampleStats.maxL}L
          </div>
        </div>
      </div>

      {/* Left 336px Unified Preset & Rules Panel + Right 3 Sub-tabs */}
      <div className="split-bt">
        <aside className="panel panel-pad flex-col" style={{ gap: 14 }}>
          <div className="flex-between">
            <div style={{ fontSize: 14, fontWeight: 500 }} className="text-primary">
              Preset & aturan
            </div>
            <div className="flex-row" style={{ gap: 4 }}>
              {(activeRules.length > 0 || selectedPresetIds.length > 0) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    onResetFilters();
                    onClearPresetFilter();
                  }}
                >
                  <RotateCcw size={13} strokeWidth={1.5} />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-surface btn-sm"
                onClick={openNewPresetForm}
              >
                <Plus size={14} strokeWidth={1.5} />
                <span>Preset</span>
              </button>
            </div>
          </div>

          {showPresetForm && (
            <form onSubmit={handleSubmitPreset} className="rule-form-box flex-col" style={{ gap: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 500 }} className="text-primary">
                {editingPresetId ? `Ubah preset ${editingPresetId}` : 'Preset baru'}
              </div>
              <input
                id="preset-name-input"
                type="text"
                className="input"
                required
                autoFocus
                placeholder="Nama preset (mis. London Sweep)"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
              />
              <input
                id="preset-desc-input"
                type="text"
                className="input"
                placeholder="Keterangan singkat (opsional)"
                value={presetDesc}
                onChange={(e) => setPresetDesc(e.target.value)}
              />
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setShowPresetForm(false);
                    setEditingPresetId(null);
                  }}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  Simpan preset
                </button>
              </div>
            </form>
          )}

          <div className="flex-col" style={{ gap: 10 }}>
            {presets.map((p) => {
              const active = selectedPresetIds.includes(p.id);
              const presetRules = rules.filter((r) => r.presetId === p.id);
              const count = populationTrades.filter((t) => (t.presetIds || []).includes(p.id)).length;
              const confirming = confirmDeletePresetId === p.id;
              const isAddingRule = addingRulePresetId === p.id;

              return (
                <div key={p.id} className={`rule-card trans${active ? ' is-active' : ''}`}>
                  <div className="flex-between" style={{ alignItems: 'flex-start', gap: 8 }}>
                    <label
                      className="flex-row"
                      style={{ alignItems: 'flex-start', gap: 8, cursor: 'pointer', flex: 1, minWidth: 0 }}
                    >
                      <input
                        type="checkbox"
                        className="checkbox-input"
                        style={{ marginTop: 2 }}
                        checked={active}
                        onChange={() => onTogglePresetFilter(p.id)}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.3 }} className="text-primary">
                          {p.name}
                        </div>
                        <div className="mono tnum text-muted" style={{ fontSize: 11, marginTop: 2 }}>
                          {p.id} · {presetRules.length} aturan · {count} trd
                        </div>
                      </div>
                    </label>

                    <div className="flex-row" style={{ gap: 2, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ width: 24, height: 24, borderRadius: 6 }}
                        aria-label={`Ubah ${p.id}`}
                        onClick={() => openEditPresetForm(p)}
                      >
                        <Pencil size={12} strokeWidth={1.5} />
                      </button>
                      {confirming ? (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          style={{ height: 24, padding: '0 6px' }}
                          onClick={() => {
                            setConfirmDeletePresetId(null);
                            onDeletePreset(p.id);
                          }}
                        >
                          Ya
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          style={{ width: 24, height: 24, borderRadius: 6 }}
                          aria-label={`Hapus ${p.id}`}
                          onClick={() => setConfirmDeletePresetId(p.id)}
                        >
                          <Trash2 size={12} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Rules nested cleanly inside this preset */}
                  <div
                    className="flex-col"
                    style={{
                      gap: 6,
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-hairline)',
                    }}
                  >
                    {presetRules.map((r) => {
                      const confirmingRule = confirmDeleteRuleId === r.id;
                      return (
                        <div key={r.id} className="flex-between" style={{ gap: 6, alignItems: 'flex-start' }}>
                          <label
                            className="flex-row"
                            style={{ alignItems: 'flex-start', gap: 6, cursor: 'pointer', flex: 1, minWidth: 0 }}
                          >
                            <input
                              type="checkbox"
                              className="checkbox-input"
                              style={{ marginTop: 2, width: 14, height: 14 }}
                              checked={r.filterActive}
                              onChange={() => onToggleRuleFilter(r.id)}
                            />
                            <span style={{ fontSize: 12, lineHeight: 1.35 }} className="text-secondary">
                              <span className="mono text-muted" style={{ fontSize: 11, marginRight: 4 }}>
                                {r.id}
                              </span>
                              {r.name}
                            </span>
                          </label>
                          {confirmingRule ? (
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              style={{ height: 20, padding: '0 6px', fontSize: 11 }}
                              onClick={() => {
                                setConfirmDeleteRuleId(null);
                                onDeleteRule(r.id);
                              }}
                            >
                              Ya
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              style={{ width: 20, height: 20, borderRadius: 4, flexShrink: 0 }}
                              aria-label={`Hapus ${r.id}`}
                              onClick={() => setConfirmDeleteRuleId(r.id)}
                            >
                              <Trash2 size={11} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    {presetRules.length === 0 && !isAddingRule && (
                      <div style={{ fontSize: 11 }} className="text-muted">
                        Belum ada aturan di preset ini.
                      </div>
                    )}

                    {isAddingRule ? (
                      <form
                        onSubmit={(e) => handleSubmitRule(e, p.id)}
                        className="rule-form-box flex-col"
                        style={{ gap: 8, padding: 10, marginTop: 4 }}
                      >
                        <div className="segmented" style={{ width: '100%', height: 30 }}>
                          <button
                            type="button"
                            className={`segmented-btn trans${ruleType === 'checklist' ? ' is-active' : ''}`}
                            style={{ flex: 1, height: 24, fontSize: 11 }}
                            onClick={() => setRuleType('checklist')}
                          >
                            Checklist
                          </button>
                          <button
                            type="button"
                            className={`segmented-btn trans${ruleType === 'auto' ? ' is-active' : ''}`}
                            style={{ flex: 1, height: 24, fontSize: 11 }}
                            onClick={() => setRuleType('auto')}
                          >
                            Otomatis
                          </button>
                        </div>

                        {ruleType === 'checklist' ? (
                          <input
                            type="text"
                            className="input"
                            style={{ height: 32, fontSize: 12 }}
                            required
                            autoFocus
                            placeholder="Tulis aturan baru..."
                            value={ruleName}
                            onChange={(e) => setRuleName(e.target.value)}
                          />
                        ) : (
                          <>
                            <div className="grid-2" style={{ gap: 6 }}>
                              <select
                                className="input"
                                style={{ height: 32, fontSize: 12 }}
                                value={ruleParam}
                                onChange={(e) => handleParamChange(e.target.value as RuleParam)}
                              >
                                {PARAM_OPTIONS.map((o) => (
                                  <option key={o.value} value={o.value}>
                                    {o.label}
                                  </option>
                                ))}
                              </select>
                              <select
                                className="input mono"
                                style={{ height: 32, fontSize: 12 }}
                                value={ruleOp}
                                onChange={(e) => setRuleOp(e.target.value as RuleOperator)}
                              >
                                {operatorsForParam(ruleParam).map((op) => (
                                  <option key={op} value={op}>
                                    {op}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {renderValueInput()}
                          </>
                        )}

                        <div className="flex-row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ height: 28, fontSize: 12 }}
                            onClick={() => setAddingRulePresetId(null)}
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="btn btn-primary btn-sm"
                            style={{ height: 28, fontSize: 12 }}
                          >
                            Simpan
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{
                          height: 28,
                          fontSize: 12,
                          justifyContent: 'flex-start',
                          padding: '0 6px',
                          marginTop: 2,
                          color: 'var(--accent-ink)',
                        }}
                        onClick={() => openRuleForm(p.id)}
                      >
                        <Plus size={13} strokeWidth={1.5} />
                        <span>Tambah aturan</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {presets.length === 0 && (
              <div className="empty-state" style={{ padding: '20px 8px' }}>
                Klik <strong>Tambah preset</strong> untuk membuat grup aturan pertama Anda.
              </div>
            )}
          </div>
        </aside>

        {/* Right Analytical Panel (3 Chart-Free Sub-tabs) */}
        <section className="panel" style={{ overflow: 'hidden' }}>
          <div className="subtabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'samples'}
              className={`subtab-btn trans${activeTab === 'samples' ? ' is-active' : ''}`}
              onClick={() => onChangeTab('samples')}
            >
              Sampel trade
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'matrix'}
              className={`subtab-btn trans${activeTab === 'matrix' ? ' is-active' : ''}`}
              onClick={() => onChangeTab('matrix')}
            >
              Matriks dampak aturan
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'breakdown'}
              className={`subtab-btn trans${activeTab === 'breakdown' ? ' is-active' : ''}`}
              onClick={() => onChangeTab('breakdown')}
            >
              Ringkasan sesi, arah & TF
            </button>
          </div>

          {activeTab === 'samples' && (
            <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tanggal</th>
                    <th>Instrumen</th>
                    <th>TF · Sesi</th>
                    <th className="th-num">RR</th>
                    <th>Aturan</th>
                    <th>Status</th>
                    <th className="th-num">Hasil</th>
                    <th className="th-num">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSamples
                    .slice((samplePage - 1) * samplePageSize, samplePage * samplePageSize)
                    .map((t) => {
                    const matched = passesFilter(t);
                    const m = computeTradeMetrics(t);
                    const isWin = t.status === 'Win';
                    const confirmingTrade = confirmDeleteTradeId === t.id;
                    return (
                      <tr key={t.id} className={matched ? '' : 'is-dimmed'}>
                        <td className="mono tnum" style={{ whiteSpace: 'nowrap' }}>
                          {fmtDateShort(t.date)}
                        </td>
                        <td>
                          <div className="flex-row" style={{ gap: 6 }}>
                            <span className="mono" style={{ fontWeight: 500 }}>
                              {t.instrument}
                            </span>
                            <span className="dir-badge">{t.direction}</span>
                          </div>
                        </td>
                        <td className="mono text-secondary" style={{ whiteSpace: 'nowrap' }}>
                          {t.timeframe} · {t.session}
                        </td>
                        <td className="td-num mono tnum">{fmtRRRatio(m.rr)}</td>
                        <td>
                          <div className="flex-wrap" style={{ gap: 4 }}>
                            {rules.map((r) => {
                              const met = evaluateRule(r, t);
                              if (r.type === 'checklist') {
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    title={r.name}
                                    className={`rule-chip rule-chip-btn trans${met ? ' is-met' : ' is-broken'}`}
                                    onClick={() => onToggleTradeRule(t.id, r.id)}
                                  >
                                    <span className={`dot ${met ? 'dot-win' : 'dot-muted'}`} />
                                    <span>{r.id}</span>
                                  </button>
                                );
                              }
                              return (
                                <span
                                  key={r.id}
                                  title={`${r.name} (otomatis)`}
                                  className={`rule-chip${met ? ' is-met' : ' is-broken'}`}
                                >
                                  <span className={`dot ${met ? 'dot-win' : 'dot-muted'}`} />
                                  <span>{r.id}</span>
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`status-pill trans ${isWin ? 'is-win' : 'is-lose'}`}
                            onClick={() => onFlipStatus(t.id)}
                          >
                            <span className={`dot ${isWin ? 'dot-win' : 'dot-lose'}`} />
                            {isWin ? 'Win · TP' : 'Lose · SL'}
                          </button>
                        </td>
                        <td
                          className={`td-num mono tnum ${valColor(m.pnl)}`}
                          style={{ fontWeight: 500, whiteSpace: 'nowrap' }}
                        >
                          {fmtUSD(m.pnl)}
                        </td>
                        <td className="td-num" style={{ whiteSpace: 'nowrap' }}>
                          <div className="flex-row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                            {t.images.length > 0 && (
                              <button
                                type="button"
                                className="proof-pill trans"
                                title="Lihat bukti gambar"
                                onClick={() => onOpenLightbox(t.id, 0)}
                              >
                                <ImageIcon size={12} strokeWidth={1.5} />
                                <span>{t.images.length}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon-sm"
                              aria-label={`Ubah ${t.instrument}`}
                              onClick={() => onEditTrade(t)}
                            >
                              <Pencil size={13} strokeWidth={1.5} />
                            </button>
                            {confirmingTrade ? (
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-sm"
                                style={{ height: 24, padding: '0 6px', fontSize: 11 }}
                                onClick={() => {
                                  setConfirmDeleteTradeId(null);
                                  onDeleteTrade(t.id);
                                }}
                              >
                                Ya
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-danger-ghost btn-icon-sm"
                                aria-label={`Hapus ${t.instrument}`}
                                onClick={() => setConfirmDeleteTradeId(t.id)}
                              >
                                <Trash2 size={13} strokeWidth={1.5} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {sortedSamples.length === 0 && (
                    <tr>
                      <td colSpan={8} className="empty-state">
                        Tidak ada sampel trade untuk filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={samplePage}
              pageSize={samplePageSize}
              total={sortedSamples.length}
              onPageChange={setSamplePage}
              onPageSizeChange={setSamplePageSize}
            />
            </>
          )}

          {activeTab === 'matrix' && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Aturan</th>
                    <th className="th-num">WR terpenuhi</th>
                    <th className="th-num">WR tidak terpenuhi</th>
                    <th className="th-num">Selisih dampak</th>
                    <th className="th-num">Ekspektansi</th>
                    <th className="th-num">Net PnL</th>
                  </tr>
                </thead>
                <tbody>
                  {impactRows.map(({ rule, sMet, sNotMet, deltaWr }) => (
                    <tr key={rule.id}>
                      <td>
                        <div className="flex-row" style={{ gap: 8 }}>
                          <span className="rule-chip">{rule.id}</span>
                          <span className="text-primary">{rule.name}</span>
                        </div>
                      </td>
                      <td className="td-num mono tnum">
                        {sMet.n > 0 ? `${fmtPct(sMet.winrate)} (${sMet.n})` : '—'}
                      </td>
                      <td className="td-num mono tnum text-muted">
                        {sNotMet.n > 0 ? `${fmtPct(sNotMet.winrate)} (${sNotMet.n})` : '—'}
                      </td>
                      <td
                        className={`td-num mono tnum ${valColor(deltaWr)}`}
                        style={{ fontWeight: 500 }}
                      >
                        {sMet.n > 0 && sNotMet.n > 0
                          ? `${deltaWr >= 0 ? '+' : ''}${Math.round(deltaWr)}%`
                          : '—'}
                      </td>
                      <td className={`td-num mono tnum ${valColor(sMet.expUsd)}`}>
                        {sMet.n > 0 ? fmtUSD(sMet.expUsd) : '—'}
                      </td>
                      <td
                        className={`td-num mono tnum ${valColor(sMet.totalUsd)}`}
                        style={{ fontWeight: 500 }}
                      >
                        {sMet.n > 0 ? fmtUSD(sMet.totalUsd) : '—'}
                      </td>
                    </tr>
                  ))}
                  {impactRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="empty-state">
                        Tambahkan aturan untuk melihat matriks dampak.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'breakdown' && (
            <div className="flex-col" style={{ gap: 0 }}>
              {renderGroupTable('Ringkasan berdasarkan preset', [
                ...presets.map((p) => ({
                  label: `${p.id} · ${p.name}`,
                  items: matchedTrades.filter((t) => (t.presetIds || []).includes(p.id)),
                })),
                {
                  label: 'Tanpa preset',
                  items: matchedTrades.filter((t) => !t.presetIds || t.presetIds.length === 0),
                },
              ])}
              <div className="divider-t">
                {renderGroupTable(
                  'Ringkasan berdasarkan sesi',
                  SESSIONS.map((s) => ({
                    label: s,
                    items: matchedTrades.filter((t) => t.session === s),
                  }))
                )}
              </div>
              <div className="divider-t">
                {renderGroupTable(
                  'Ringkasan berdasarkan arah',
                  DIRECTIONS.map((d) => ({
                    label: d,
                    items: matchedTrades.filter((t) => t.direction === d),
                  }))
                )}
              </div>
              <div className="divider-t">
                {renderGroupTable(
                  'Ringkasan berdasarkan time frame',
                  TIMEFRAMES.map((tf) => ({
                    label: tf,
                    items: matchedTrades.filter((t) => t.timeframe === tf),
                  }))
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
