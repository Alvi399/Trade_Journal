import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import {
  DIRECTIONS,
  Direction,
  EntryMode,
  MAX_PROOFS_PER_TRADE,
  MONTHS_ID,
  ProofImage,
  Rule,
  RulePreset,
  SESSIONS,
  Session,
  TIMEFRAMES,
  Timeframe,
  Trade,
  TradeKind,
  TradeStatus,
} from '../types';
import {
  computeTradeMetrics,
  detectTradingSession,
  evaluateRule,
  fmtDistance,
  fmtR,
  fmtRRRatio,
  fmtUSD,
  getNowTimeHM,
  getTodayIso,
} from '../lib/metrics';
import { compressImageFile } from '../lib/media';

interface TradeModalProps {
  open: boolean;
  editTrade: Trade | null;
  defaultKind?: TradeKind;
  presetDate?: string | null;
  rules: Rule[];
  presets: RulePreset[];
  instruments: string[];
  onClose: () => void;
  onSave: (trade: Trade, isEdit: boolean) => Promise<void> | void;
  onAddPair: (pair: string) => void;
  onNotify: (msg: string) => void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  open,
  editTrade,
  defaultKind = 'live',
  presetDate,
  rules,
  presets,
  instruments,
  onClose,
  onSave,
  onAddPair,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<TradeKind>(defaultKind);
  const [date, setDate] = useState(() => getTodayIso());
  const [time, setTime] = useState(() => getNowTimeHM());
  const [session, setSession] = useState<Session>(() => detectTradingSession(getTodayIso(), getNowTimeHM()).session);
  const [sessionManual, setSessionManual] = useState(false);
  const [instrument, setInstrument] = useState('XAUUSD');
  const [direction, setDirection] = useState<Direction>('Buy');
  const [timeframe, setTimeframe] = useState<Timeframe>('H1');
  const [mode, setMode] = useState<EntryMode>('price');
  const [entry, setEntry] = useState('');
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');
  const [risk, setRisk] = useState('100');
  const [manualRR, setManualRR] = useState('');
  const [manualPnl, setManualPnl] = useState('');
  const [status, setStatus] = useState<TradeStatus>('Win');
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [ruleChecks, setRuleChecks] = useState<Record<string, boolean>>({});
  const [images, setImages] = useState<ProofImage[]>([]);
  const [notes, setNotes] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [showQuickPair, setShowQuickPair] = useState(false);
  const [quickPairInput, setQuickPairInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setFormError('');
    if (editTrade) {
      const editTime = editTrade.time || getNowTimeHM();
      const detected = detectTradingSession(editTrade.date, editTime).session;
      setKind(editTrade.kind === 'backtest' ? 'backtest' : 'live');
      setDate(editTrade.date);
      setTime(editTime);
      setSession(editTrade.session);
      setSessionManual(editTrade.session !== detected);
      setInstrument(editTrade.instrument);
      setDirection(editTrade.direction);
      setTimeframe(editTrade.timeframe || 'H1');
      setMode(editTrade.mode);
      setEntry(editTrade.entry !== undefined && editTrade.entry !== null ? String(editTrade.entry) : '');
      setSl(editTrade.sl !== undefined && editTrade.sl !== null ? String(editTrade.sl) : '');
      setTp(editTrade.tp !== undefined && editTrade.tp !== null ? String(editTrade.tp) : '');
      setRisk(String(editTrade.risk ?? 100));
      setManualRR(
        editTrade.manualRR !== undefined && editTrade.manualRR !== null
          ? String(editTrade.manualRR)
          : ''
      );
      setManualPnl(
        editTrade.manualPnl !== undefined && editTrade.manualPnl !== null
          ? String(editTrade.manualPnl)
          : ''
      );
      setStatus(editTrade.status);
      setSelectedPresetIds(Array.isArray(editTrade.presetIds) ? [...editTrade.presetIds] : []);
      setRuleChecks({ ...(editTrade.rules || {}) });
      setImages(Array.isArray(editTrade.images) ? editTrade.images.map((i) => ({ ...i })) : []);
      setNotes(editTrade.notes || '');
    } else {
      const todayIso = presetDate || getTodayIso();
      const nowHM = getNowTimeHM();
      setKind(defaultKind);
      setDate(todayIso);
      setTime(nowHM);
      setSession(detectTradingSession(todayIso, nowHM).session);
      setSessionManual(false);
      setInstrument('XAUUSD');
      setDirection('Buy');
      setTimeframe('H1');
      setMode('price');
      setEntry('');
      setSl('');
      setTp('');
      setRisk('100');
      setManualRR('');
      setManualPnl('');
      setStatus('Win');
      setSelectedPresetIds([]);
      const initialChecks: Record<string, boolean> = {};
      rules.forEach((r) => {
        if (r.type === 'checklist') initialChecks[r.id] = false;
      });
      setRuleChecks(initialChecks);
      setImages([]);
      setNotes('');
    }
  }, [open, editTrade, presetDate, rules]);

  const handleFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) return;

    const remaining = MAX_PROOFS_PER_TRADE - images.length;
    if (remaining <= 0) {
      onNotify(`Maksimal ${MAX_PROOFS_PER_TRADE} gambar per trade`);
      return;
    }

    const batch = incoming.slice(0, remaining);
    const added: ProofImage[] = [];
    for (const file of batch) {
      try {
        const compressed = await compressImageFile(file);
        added.push(compressed);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Gagal memproses gambar');
      }
    }
    if (added.length > 0) {
      setImages((prev) => [...prev, ...added].slice(0, MAX_PROOFS_PER_TRADE));
      onNotify(`${added.length} bukti gambar ditambahkan`);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void handleFiles(files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const detectedSessionInfo = useMemo(() => detectTradingSession(date, time), [date, time]);

  useEffect(() => {
    if (!open || sessionManual) return;
    setSession(detectedSessionInfo.session);
  }, [open, sessionManual, detectedSessionInfo.session]);

  if (!open) return null;

  const previewTrade: Trade = {
    id: editTrade?.id || 'preview',
    kind,
    date,
    time,
    instrument: instrument.trim().toUpperCase() || 'XAUUSD',
    timeframe,
    session,
    direction,
    mode,
    entry,
    sl,
    tp,
    risk: Math.abs(Number(risk) || 0),
    manualRR,
    manualPnl,
    status,
    presetIds: selectedPresetIds,
    rules: ruleChecks,
    images,
    notes,
  };

  const metrics = computeTradeMetrics(previewTrade);
  const winPreview = computeTradeMetrics({ ...previewTrade, status: 'Win' });
  const losePreview = computeTradeMetrics({ ...previewTrade, status: 'Lose' });

  let directionHint = '';
  if (mode === 'price' && entry !== '' && sl !== '' && tp !== '') {
    const eNum = Number(entry);
    const sNum = Number(sl);
    const tNum = Number(tp);
    if (!Number.isNaN(eNum) && !Number.isNaN(sNum) && !Number.isNaN(tNum)) {
      const looksBuy = tNum > eNum && sNum < eNum;
      const looksSell = tNum < eNum && sNum > eNum;
      if (looksBuy && direction === 'Sell') {
        directionHint = 'Susunan harga TP > Entry > SL lebih cocok untuk Buy';
      } else if (looksSell && direction === 'Buy') {
        directionHint = 'Susunan harga SL > Entry > TP lebih cocok untuk Sell';
      }
    }
  }

  const parsedParts = (date || getTodayIso()).split('-').map(Number);
  const dateYear = parsedParts[0] || 2026;
  const dateMonth = parsedParts[1] || 12;
  const dateDay = parsedParts[2] || 15;
  const daysInSelectedMonth = new Date(dateYear, dateMonth, 0).getDate();

  const updateDatePart = (y: number, m: number, d: number) => {
    const safeYear = Math.max(1990, Math.min(2099, Number.isFinite(y) ? y : 2026));
    const safeMonth = Math.max(1, Math.min(12, Number.isFinite(m) ? m : 1));
    const maxDay = new Date(safeYear, safeMonth, 0).getDate();
    const safeDay = Math.max(1, Math.min(maxDay, Number.isFinite(d) ? d : 1));
    setDate(
      `${String(safeYear).padStart(4, '0')}-${String(safeMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`
    );
  };

  const handleQuickAddPair = () => {
    const clean = quickPairInput.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '');
    if (!clean) return;
    if (!instruments.includes(clean)) {
      onAddPair(clean);
    }
    setInstrument(clean);
    setQuickPairInput('');
    setShowQuickPair(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    let cleanInst = instrument.trim().toUpperCase();
    if (showQuickPair && quickPairInput.trim()) {
      const quickClean = quickPairInput.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '');
      if (quickClean) {
        if (!instruments.includes(quickClean)) onAddPair(quickClean);
        cleanInst = quickClean;
        setInstrument(quickClean);
        setQuickPairInput('');
        setShowQuickPair(false);
      }
    }

    const missing: string[] = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) missing.push('Tanggal');
    if (!/^\d{2}:\d{2}/.test(time)) missing.push('Waktu');
    if (!cleanInst) missing.push('Pair / instrumen');

    const riskNum = Number(risk);
    if (risk.trim() === '' || Number.isNaN(riskNum) || riskNum <= 0) {
      missing.push('Risiko awal (> 0 USD)');
    }

    if (mode === 'price') {
      const eNum = Number(entry);
      const sNum = Number(sl);
      const tNum = Number(tp);
      if (entry.trim() === '' || Number.isNaN(eNum) || eNum <= 0) missing.push('Harga Entry');
      if (sl.trim() === '' || Number.isNaN(sNum) || sNum <= 0) missing.push('Stop Loss (SL)');
      if (tp.trim() === '' || Number.isNaN(tNum) || tNum <= 0) missing.push('Take Profit (TP)');
      if (
        entry.trim() !== '' &&
        sl.trim() !== '' &&
        !Number.isNaN(eNum) &&
        !Number.isNaN(sNum) &&
        eNum === sNum
      ) {
        missing.push('SL tidak boleh sama dengan Entry');
      }
    } else {
      const hasPnl = manualPnl.trim() !== '' && !Number.isNaN(Number(manualPnl)) && Number(manualPnl) > 0;
      const hasRr = manualRR.trim() !== '' && !Number.isNaN(Number(manualRR)) && Number(manualRR) > 0;
      if (!hasPnl && !hasRr) {
        missing.push('Nominal hasil USD atau RR manual');
      }
    }

    if (missing.length > 0) {
      const msg = `Wajib diisi dengan benar: ${missing.join(', ')}`;
      setFormError(msg);
      onNotify(msg);
      return;
    }

    const payload: Trade = {
      id: editTrade?.id || `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      date,
      time: time.slice(0, 5),
      instrument: cleanInst,
      timeframe,
      session,
      direction,
      mode,
      entry: mode === 'price' ? Number(entry) : undefined,
      sl: mode === 'price' ? Number(sl) : undefined,
      tp: mode === 'price' ? Number(tp) : undefined,
      risk: Math.abs(riskNum),
      manualRR: mode === 'manual' ? manualRR : undefined,
      manualPnl: mode === 'manual' ? manualPnl : undefined,
      status,
      presetIds: selectedPresetIds,
      rules: ruleChecks,
      images,
      notes: notes.trim(),
    };
    setSaving(true);
    try {
      await onSave(payload, Boolean(editTrade));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={editTrade ? 'Ubah trade' : 'Catat trade baru'}
      onClick={(e) => !saving && e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 500 }} className="text-primary">
            {editTrade ? 'Ubah catatan trade' : 'Catat trade baru'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon-sm"
            aria-label="Tutup dialog"
            disabled={saving}
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="modal-body flex-col" style={{ gap: 16 }}>
          <div>
            <label className="label">Simpan ke</label>
            <div className="segmented" style={{ width: '100%' }}>
              <button
                type="button"
                className={`segmented-btn trans${kind === 'live' ? ' is-active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setKind('live')}
              >
                Jurnal harian
              </button>
              <button
                type="button"
                className={`segmented-btn trans${kind === 'backtest' ? ' is-active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setKind('backtest')}
              >
                Backtest
              </button>
            </div>
          </div>

          {kind === 'backtest' ? (
            <div className="flex-col" style={{ gap: 10 }}>
              <div className="grid-3">
                <div>
                  <label className="label" htmlFor="bt-day">
                    Tanggal
                  </label>
                  <select
                    id="bt-day"
                    className="input mono tnum"
                    value={Math.min(dateDay, daysInSelectedMonth)}
                    onChange={(e) => updateDatePart(dateYear, dateMonth, Number(e.target.value))}
                  >
                    {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {String(d).padStart(2, '0')}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="bt-month">
                    Bulan
                  </label>
                  <select
                    id="bt-month"
                    className="input"
                    value={dateMonth}
                    onChange={(e) => updateDatePart(dateYear, Number(e.target.value), dateDay)}
                  >
                    {MONTHS_ID.map((mName, idx) => (
                      <option key={mName} value={idx + 1}>
                        {mName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="bt-year">
                    Tahun
                  </label>
                  <input
                    id="bt-year"
                    type="number"
                    min={1990}
                    max={2099}
                    className="input mono tnum"
                    value={dateYear}
                    onChange={(e) => updateDatePart(Number(e.target.value), dateMonth, dateDay)}
                  />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="label" htmlFor="tr-time">
                    Waktu
                  </label>
                  <input
                    id="tr-time"
                    type="time"
                    className="input mono tnum"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </div>
                <div>
                  <div className="flex-between" style={{ marginBottom: 4 }}>
                    <label className="label" htmlFor="tr-session" style={{ marginBottom: 0 }}>
                      Sesi (otomatis DST)
                    </label>
                    {sessionManual && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ height: 20, padding: '0 6px', fontSize: 11, color: 'var(--accent-ink)' }}
                        onClick={() => {
                          setSessionManual(false);
                          setSession(detectedSessionInfo.session);
                        }}
                      >
                        Auto ({detectedSessionInfo.session})
                      </button>
                    )}
                  </div>
                  <select
                    id="tr-session"
                    className="input"
                    value={session}
                    onChange={(e) => {
                      setSession(e.target.value as Session);
                      setSessionManual(true);
                    }}
                  >
                    {SESSIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mono text-muted" style={{ fontSize: 11, marginTop: -2 }}>
                {detectedSessionInfo.statusLabel}
                {detectedSessionInfo.overlap ? ` · Overlap: ${detectedSessionInfo.overlap}` : ''}
              </div>
            </div>
          ) : (
            <div className="flex-col" style={{ gap: 8 }}>
              <div className="grid-3">
                <div>
                  <label className="label" htmlFor="tr-date">
                    Tanggal
                  </label>
                  <input
                    id="tr-date"
                    type="date"
                    className="input mono tnum"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="tr-time">
                    Waktu (WIB)
                  </label>
                  <input
                    id="tr-time"
                    type="time"
                    className="input mono tnum"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </div>
                <div>
                  <div className="flex-between" style={{ marginBottom: 4 }}>
                    <label className="label" htmlFor="tr-session" style={{ marginBottom: 0 }}>
                      Sesi (auto)
                    </label>
                    {sessionManual && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ height: 20, padding: '0 6px', fontSize: 11, color: 'var(--accent-ink)' }}
                        onClick={() => {
                          setSessionManual(false);
                          setSession(detectedSessionInfo.session);
                        }}
                      >
                        Auto
                      </button>
                    )}
                  </div>
                  <select
                    id="tr-session"
                    className="input"
                    value={session}
                    onChange={(e) => {
                      setSession(e.target.value as Session);
                      setSessionManual(true);
                    }}
                  >
                    {SESSIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mono text-muted" style={{ fontSize: 11 }}>
                {detectedSessionInfo.statusLabel}
                {detectedSessionInfo.overlap ? ` · Overlap: ${detectedSessionInfo.overlap}` : ''}
              </div>
            </div>
          )}

          <div className="grid-2">
            <div>
              <div className="flex-between" style={{ marginBottom: 4 }}>
                <label className="label" htmlFor="tr-inst" style={{ marginBottom: 0 }}>
                  Pair / instrumen
                </label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ height: 22, padding: '0 6px', fontSize: 11, color: 'var(--accent-ink)' }}
                  onClick={() => setShowQuickPair((v) => !v)}
                >
                  <Plus size={12} strokeWidth={1.5} />
                  <span>Pair</span>
                </button>
              </div>
              {showQuickPair ? (
                <div className="flex-row" style={{ gap: 6 }}>
                  <input
                    type="text"
                    className="input mono"
                    autoFocus
                    placeholder="XAGUSD / US30"
                    value={quickPairInput}
                    onChange={(e) => setQuickPairInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleQuickAddPair();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ height: 36 }}
                    onClick={handleQuickAddPair}
                  >
                    Simpan
                  </button>
                </div>
              ) : (
                <select
                  id="tr-inst"
                  className="input mono"
                  value={instruments.includes(instrument) ? instrument : instruments[0] || ''}
                  onChange={(e) => setInstrument(e.target.value)}
                >
                  {instruments.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="label">Arah</label>
              <div className="segmented" style={{ width: '100%' }}>
                {DIRECTIONS.map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    className={`segmented-btn trans${direction === dir ? ' is-active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setDirection(dir)}
                  >
                    {dir}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="label">Time frame</label>
            <div className="tf-segmented">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  className={`tf-btn trans${timeframe === tf ? ' is-active' : ''}`}
                  onClick={() => setTimeframe(tf)}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Mode pencatatan</label>
            <div className="segmented" style={{ width: '100%' }}>
              <button
                type="button"
                className={`segmented-btn trans${mode === 'price' ? ' is-active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setMode('price')}
              >
                Harga Entry, SL, TP
              </button>
              <button
                type="button"
                className={`segmented-btn trans${mode === 'manual' ? ' is-active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setMode('manual')}
              >
                RR Manual / Fleksibel
              </button>
            </div>
          </div>

          {mode === 'price' ? (
            <div className="grid-3">
              <div>
                <label className="label" htmlFor="tr-entry">
                  Entry
                </label>
                <input
                  id="tr-entry"
                  type="number"
                  step="any"
                  className="input mono tnum"
                  placeholder="2674.20"
                  value={entry}
                  onChange={(e) => setEntry(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="tr-sl">
                  Stop Loss (SL)
                </label>
                <input
                  id="tr-sl"
                  type="number"
                  step="any"
                  className="input mono tnum"
                  placeholder="2667.80"
                  value={sl}
                  onChange={(e) => setSl(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="tr-tp">
                  Take Profit (TP)
                </label>
                <input
                  id="tr-tp"
                  type="number"
                  step="any"
                  className="input mono tnum"
                  placeholder="2692.10"
                  value={tp}
                  onChange={(e) => setTp(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="grid-2">
              <div>
                <label className="label" htmlFor="tr-manual-pnl">
                  Nominal hasil absolut (USD)
                </label>
                <input
                  id="tr-manual-pnl"
                  type="number"
                  step="any"
                  min="0"
                  className="input mono tnum"
                  placeholder="180"
                  value={manualPnl}
                  onChange={(e) => setManualPnl(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="tr-manual-rr">
                  RR manual (opsional)
                </label>
                <input
                  id="tr-manual-rr"
                  type="number"
                  step="any"
                  min="0"
                  className="input mono tnum"
                  placeholder="1.80"
                  value={manualRR}
                  onChange={(e) => setManualRR(e.target.value)}
                />
              </div>
            </div>
          )}

          {directionHint && <div className="alert-warn">{directionHint}</div>}

          <div className="grid-2">
            <div>
              <label className="label" htmlFor="tr-risk">
                Risiko awal (USD)
              </label>
              <input
                id="tr-risk"
                type="number"
                step="any"
                min="0"
                className="input mono tnum"
                value={risk}
                onChange={(e) => setRisk(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Status akhir</label>
              <div className="flex-row" style={{ height: 36 }}>
                <button
                  type="button"
                  className={`status-pill trans${status === 'Win' ? ' is-win' : ''}`}
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    height: 36,
                    borderColor: status === 'Win' ? undefined : 'var(--border-hairline)',
                    color: status === 'Win' ? undefined : 'var(--text-secondary)',
                  }}
                  onClick={() => setStatus('Win')}
                >
                  <span className={`dot ${status === 'Win' ? 'dot-win' : 'dot-muted'}`} />
                  Win · TP
                </button>
                <button
                  type="button"
                  className={`status-pill trans${status === 'Lose' ? ' is-lose' : ''}`}
                  style={{
                    flex: 1,
                    justifyContent: 'center',
                    height: 36,
                    borderColor: status === 'Lose' ? undefined : 'var(--border-hairline)',
                    color: status === 'Lose' ? undefined : 'var(--text-secondary)',
                  }}
                  onClick={() => setStatus('Lose')}
                >
                  <span className={`dot ${status === 'Lose' ? 'dot-lose' : 'dot-muted'}`} />
                  Lose · SL
                </button>
              </div>
            </div>
          </div>

          <div className="calc-preview">
            <div className="grid-3">
              <div>
                <div className="quote-label">Rasio RR</div>
                <div className="quote-val tnum">{fmtRRRatio(metrics.rr)}</div>
              </div>
              <div>
                <div className="quote-label">Jika Win · TP</div>
                <div className="quote-val tnum text-win">
                  {fmtUSD(winPreview.pnl)} ({fmtR(winPreview.realizedR)})
                </div>
              </div>
              <div>
                <div className="quote-label">Jika Lose · SL</div>
                <div className="quote-val tnum text-lose">
                  {fmtUSD(losePreview.pnl)} ({fmtR(losePreview.realizedR)})
                </div>
              </div>
            </div>
            {mode === 'price' && metrics.slDist !== null && metrics.tpDist !== null && (
              <div
                className="mono tnum text-muted"
                style={{ fontSize: 11, marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-hairline)' }}
              >
                Jarak SL: {fmtDistance(metrics.slDist, previewTrade.instrument)} · Jarak TP:{' '}
                {fmtDistance(metrics.tpDist, previewTrade.instrument)}
              </div>
            )}
          </div>

          <div>
            <div className="flex-between" style={{ marginBottom: 6 }}>
              <label className="label" style={{ marginBottom: 0 }}>
                Bukti transaksi
              </label>
              <span className="mono tnum text-muted" style={{ fontSize: 11 }}>
                {images.length} / {MAX_PROOFS_PER_TRADE}
              </span>
            </div>
            <div
              className={`dropzone trans${dragOver ? ' is-dragover' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files.length > 0) {
                  void handleFiles(e.dataTransfer.files);
                }
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files) void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <div className="flex-row" style={{ justifyContent: 'center', marginBottom: 4 }}>
                <Upload size={16} strokeWidth={1.5} className="text-secondary" />
                <span style={{ fontSize: 13 }} className="text-primary">
                  Pilih gambar, seret ke sini, atau tempel dengan Ctrl+V
                </span>
              </div>
              <div style={{ fontSize: 12 }} className="text-muted">
                Auto-convert ke WebP ringan (maks 1200px) · Maks {MAX_PROOFS_PER_TRADE} gambar per trade
              </div>
            </div>

            {images.length > 0 && (
              <div className="thumb-grid" style={{ marginTop: 10 }}>
                {images.map((img) => (
                  <div key={img.id} className="thumb-card">
                    <div className="thumb-img-btn">
                      <img src={img.dataUrl} alt={img.caption} loading="lazy" decoding="async" />
                    </div>
                    <div className="thumb-meta">
                      <input
                        type="text"
                        className="input thumb-caption-input"
                        value={img.caption}
                        placeholder="Label singkat"
                        onChange={(e) =>
                          setImages((prev) =>
                            prev.map((item) =>
                              item.id === img.id ? { ...item, caption: e.target.value } : item
                            )
                          )
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-icon-sm"
                        aria-label="Hapus gambar"
                        onClick={() => setImages((prev) => prev.filter((item) => item.id !== img.id))}
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {presets.length > 0 && (
            <div>
              <div className="flex-between" style={{ marginBottom: 6 }}>
                <label className="label" style={{ marginBottom: 0 }}>
                  Preset aturan trade (bisa pilih satu atau lebih)
                </label>
                {selectedPresetIds.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ height: 24, padding: '0 6px', fontSize: 11 }}
                    onClick={() => setSelectedPresetIds([])}
                  >
                    Bersihkan
                  </button>
                )}
              </div>
              <div className="flex-wrap" style={{ gap: 6 }}>
                {presets.map((p) => {
                  const active = selectedPresetIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`preset-chip trans${active ? ' is-active' : ''}`}
                      title={p.description || `${p.ruleIds.length} aturan`}
                      onClick={() =>
                        setSelectedPresetIds((prev) =>
                          prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                        )
                      }
                    >
                      <span className={`dot ${active ? 'dot-accent' : 'dot-muted'}`} />
                      <span>{p.id}</span>
                      <span style={{ fontFamily: 'var(--font-sans)' }}>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {rules.length > 0 && (
            <div>
              <div className="flex-between" style={{ marginBottom: 6 }}>
                <label className="label" style={{ marginBottom: 0 }}>
                  Kepatuhan aturan
                </label>
                {selectedPresetIds.length > 0 && (
                  <span className="mono text-muted" style={{ fontSize: 11 }}>
                    Menampilkan aturan dari {selectedPresetIds.join(', ')} terlebih dulu
                  </span>
                )}
              </div>
              <div className="flex-wrap">
                {(() => {
                  const presetRuleSet = new Set(
                    presets
                      .filter((p) => selectedPresetIds.includes(p.id))
                      .flatMap((p) => p.ruleIds)
                  );
                  const visibleRules =
                    presetRuleSet.size > 0
                      ? [
                          ...rules.filter((r) => presetRuleSet.has(r.id)),
                          ...rules.filter((r) => !presetRuleSet.has(r.id)),
                        ]
                      : rules;
                  return visibleRules.map((r) => {
                    const met =
                      r.type === 'checklist' ? Boolean(ruleChecks[r.id]) : evaluateRule(r, previewTrade);
                    const outsidePreset = presetRuleSet.size > 0 && !presetRuleSet.has(r.id);
                    const chipStyle = outsidePreset ? { opacity: 0.65 } : undefined;
                    if (r.type === 'checklist') {
                      return (
                        <button
                          key={r.id}
                          type="button"
                          style={chipStyle}
                          className={`rule-chip rule-chip-btn trans${met ? ' is-met' : ' is-broken'}`}
                          title={r.name}
                          onClick={() =>
                            setRuleChecks((prev) => ({ ...prev, [r.id]: !prev[r.id] }))
                          }
                        >
                          <span className={`dot ${met ? 'dot-win' : 'dot-muted'}`} />
                          <span>{r.id}</span>
                        </button>
                      );
                    }
                    return (
                      <span
                        key={r.id}
                        style={chipStyle}
                        className={`rule-chip${met ? ' is-met' : ' is-broken'}`}
                        title={`${r.name} (otomatis)`}
                      >
                        <span className={`dot ${met ? 'dot-win' : 'dot-muted'}`} />
                        <span>{r.id}</span>
                      </span>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          <div>
            <label className="label" htmlFor="tr-notes">
              Catatan evaluasi
            </label>
            <textarea
              id="tr-notes"
              rows={3}
              className="input"
              placeholder="Alasan entry, kondisi sesi, atau pelajaran dari eksekusi ini"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {formError && <div className="alert-error">{formError}</div>}

          <div
            className="flex-row divider-t"
            style={{ justifyContent: 'flex-end', paddingTop: 16, marginTop: 4 }}
          >
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={onClose}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary trans" disabled={saving}>
              {saving && <Loader2 size={15} strokeWidth={1.75} className="spin" />}
              <span>
                {saving
                  ? 'Mengirim trade...'
                  : editTrade
                    ? 'Simpan perubahan'
                    : 'Simpan trade'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
