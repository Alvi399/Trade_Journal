import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { PaginationBar } from './PaginationBar';
import { MAX_PROOFS_PER_TRADE, ProofImage, Rule, RulePreset, TIMEFRAMES, Trade } from '../types';
import {
  computeTradeMetrics,
  evaluateRule,
  fmtDateFull,
  fmtDateShort,
  fmtDistance,
  fmtPrice,
  fmtR,
  fmtRRRatio,
  fmtUSD,
  valColor,
} from '../lib/metrics';
import { compressImageFile } from '../lib/media';

interface JurnalViewProps {
  trades: Trade[];
  rules: Rule[];
  presets: RulePreset[];
  instruments: string[];
  search: string;
  filterStatus: string;
  filterInstrument: string;
  filterTimeframe: string;
  filterProof: string;
  filterRule: string;
  filterPreset: string;
  selectedId: string | null;
  searchInputRef: React.RefObject<HTMLInputElement>;
  onSearch: (val: string) => void;
  onFilterStatus: (val: string) => void;
  onFilterInstrument: (val: string) => void;
  onFilterTimeframe: (val: string) => void;
  onFilterProof: (val: string) => void;
  onFilterRule: (val: string) => void;
  onFilterPreset: (val: string) => void;
  onSelectTrade: (id: string) => void;
  onFlipStatus: (id: string) => void;
  onToggleRule: (tradeId: string, ruleId: string) => void;
  onAddProof: (tradeId: string, image: ProofImage) => void;
  onRemoveProof: (tradeId: string, imageId: string) => void;
  onEditTrade: (trade: Trade) => void;
  onDeleteTrade: (tradeId: string) => void;
  onOpenLightbox: (tradeId: string, index: number) => void;
  onNotify: (msg: string) => void;
}

export const JurnalView: React.FC<JurnalViewProps> = ({
  trades,
  rules,
  presets,
  instruments,
  search,
  filterStatus,
  filterInstrument,
  filterTimeframe,
  filterProof,
  filterRule,
  filterPreset,
  selectedId,
  searchInputRef,
  onSearch,
  onFilterStatus,
  onFilterInstrument,
  onFilterTimeframe,
  onFilterProof,
  onFilterRule,
  onFilterPreset,
  onSelectTrade,
  onFlipStatus,
  onToggleRule,
  onAddProof,
  onRemoveProof,
  onEditTrade,
  onDeleteTrade,
  onOpenLightbox,
  onNotify,
}) => {
  const uploadRef = useRef<HTMLInputElement>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    setPage(1);
  }, [search, filterStatus, filterInstrument, filterTimeframe, filterProof, filterRule, filterPreset]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...trades]
      .filter((t) => {
        if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;
        if (filterInstrument !== 'ALL' && t.instrument !== filterInstrument) return false;
        if (filterTimeframe !== 'ALL' && t.timeframe !== filterTimeframe) return false;
        if (filterProof === 'HAS' && t.images.length === 0) return false;
        if (filterProof === 'NONE' && t.images.length > 0) return false;
        if (filterRule !== 'ALL') {
          const targetRule = rules.find((r) => r.id === filterRule);
          if (targetRule && !evaluateRule(targetRule, t)) return false;
        }
        if (filterPreset !== 'ALL') {
          const pids = t.presetIds || [];
          if (filterPreset === 'NONE' && pids.length > 0) return false;
          if (filterPreset !== 'NONE' && !pids.includes(filterPreset)) return false;
        }
        if (q) {
          const hay = [
            t.instrument,
            t.timeframe,
            t.session,
            t.direction,
            t.notes,
            t.date,
            ...(t.presetIds || []),
            ...rules.filter((r) => evaluateRule(r, t)).map((r) => r.id),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => `${b.date}${b.time || ''}`.localeCompare(`${a.date}${a.time || ''}`));
  }, [trades, rules, search, filterStatus, filterInstrument, filterTimeframe, filterProof, filterRule, filterPreset]);

  const paginatedTrades = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const selectedTrade =
    filtered.find((t) => t.id === selectedId) || paginatedTrades[0] || filtered[0] || null;

  const handleDirectUpload = async (files: FileList | null) => {
    if (!files || !selectedTrade) return;
    if (selectedTrade.images.length >= MAX_PROOFS_PER_TRADE) {
      onNotify(`Maksimal ${MAX_PROOFS_PER_TRADE} gambar per trade`);
      return;
    }
    const list = Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, MAX_PROOFS_PER_TRADE - selectedTrade.images.length);
    for (const f of list) {
      try {
        const compressed = await compressImageFile(f);
        onAddProof(selectedTrade.id, compressed);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Gagal memuat gambar');
      }
    }
  };

  return (
    <div className="view-enter">
      <div className="page-header">
        <div>
          <h1 className="page-title">Buku jurnal</h1>
          <p className="page-subtitle">
            {filtered.length} dari {trades.length} catatan ditampilkan
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="panel filter-bar">
        <div className="input-search-wrap" style={{ flex: '1 1 220px' }}>
          <span className="search-ico">
            <Search size={16} strokeWidth={1.5} />
          </span>
          <input
            ref={searchInputRef}
            type="search"
            className="input"
            placeholder="Cari instrumen, TF, catatan, kode aturan"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
          />
        </div>

        <select
          className="input filter-control"
          aria-label="Filter status"
          value={filterStatus}
          onChange={(e) => onFilterStatus(e.target.value)}
        >
          <option value="ALL">Semua status</option>
          <option value="Win">Win · TP</option>
          <option value="Lose">Lose · SL</option>
        </select>

        <select
          className="input filter-control"
          aria-label="Filter instrumen"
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
          style={{ minWidth: 108 }}
          aria-label="Filter time frame"
          value={filterTimeframe}
          onChange={(e) => onFilterTimeframe(e.target.value)}
        >
          <option value="ALL">Semua TF</option>
          {TIMEFRAMES.map((tf) => (
            <option key={tf} value={tf}>
              {tf}
            </option>
          ))}
        </select>

        <select
          className="input filter-control"
          aria-label="Filter bukti gambar"
          value={filterProof}
          onChange={(e) => onFilterProof(e.target.value)}
        >
          <option value="ALL">Semua bukti</option>
          <option value="HAS">Ada bukti</option>
          <option value="NONE">Tanpa bukti</option>
        </select>

        <select
          className="input filter-control"
          aria-label="Filter aturan"
          value={filterRule}
          onChange={(e) => onFilterRule(e.target.value)}
        >
          <option value="ALL">Semua aturan</option>
          {rules.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id}
            </option>
          ))}
        </select>

        <select
          className="input filter-control"
          aria-label="Filter preset"
          value={filterPreset}
          onChange={(e) => onFilterPreset(e.target.value)}
        >
          <option value="ALL">Semua preset</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id} · {p.name}
            </option>
          ))}
          <option value="NONE">Tanpa preset</option>
        </select>

        {(search.trim() !== '' ||
          filterStatus !== 'ALL' ||
          filterInstrument !== 'ALL' ||
          filterTimeframe !== 'ALL' ||
          filterProof !== 'ALL' ||
          filterRule !== 'ALL' ||
          filterPreset !== 'ALL') && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              onSearch('');
              onFilterStatus('ALL');
              onFilterInstrument('ALL');
              onFilterTimeframe('ALL');
              onFilterProof('ALL');
              onFilterRule('ALL');
              onFilterPreset('ALL');
            }}
          >
            <RotateCcw size={14} strokeWidth={1.5} />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* 8:4 Master Table + Inspector */}
      <div className="split-12">
        <section className="panel" style={{ overflow: 'hidden' }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Instrumen</th>
                  <th>TF · Sesi</th>
                  <th className="th-num">RR</th>
                  <th className="th-num">Bukti</th>
                  <th>Status</th>
                  <th className="th-num">Hasil</th>
                </tr>
              </thead>
              <tbody>
                {paginatedTrades.map((t) => {
                  const m = computeTradeMetrics(t);
                  const isWin = t.status === 'Win';
                  const isSelected = selectedTrade?.id === t.id;
                  return (
                    <tr
                      key={t.id}
                      className={`is-clickable${isSelected ? ' is-selected' : ''}`}
                      onClick={() => onSelectTrade(t.id)}
                    >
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
                      <td className="td-num">
                        {t.images.length > 0 ? (
                          <button
                            type="button"
                            className="proof-pill trans"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenLightbox(t.id, 0);
                            }}
                          >
                            <ImageIcon size={12} strokeWidth={1.5} />
                            <span>{t.images.length}</span>
                          </button>
                        ) : (
                          <span className="mono text-muted" style={{ fontSize: 12 }}>
                            —
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`status-pill trans ${isWin ? 'is-win' : 'is-lose'}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onFlipStatus(t.id);
                          }}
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
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="empty-state">
                      Tidak ada trade yang cocok dengan filter saat ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={filtered.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </section>

        {/* Right Detail Inspector */}
        <aside className="panel panel-pad">
          {!selectedTrade ? (
            <div className="empty-state" style={{ padding: '28px 8px' }}>
              Pilih salah satu baris di tabel untuk melihat rincian.
            </div>
          ) : (() => {
            const t = selectedTrade;
            const m = computeTradeMetrics(t);
            const isWin = t.status === 'Win';
            const confirming = confirmDeleteId === t.id;

            return (
              <div className="flex-col" style={{ gap: 16 }}>
                <div className="flex-between divider-b" style={{ paddingBottom: 14 }}>
                  <div>
                    <div className="flex-row" style={{ gap: 6 }}>
                      <span className="mono" style={{ fontSize: 16, fontWeight: 500 }}>
                        {t.instrument}
                      </span>
                      <span className="dir-badge">{t.direction}</span>
                      <span className="tf-badge">{t.timeframe}</span>
                    </div>
                    <div className="mono tnum text-muted" style={{ fontSize: 12, marginTop: 4 }}>
                      {fmtDateFull(t.date)} · {t.time} · {t.session}
                    </div>
                  </div>
                </div>

                <div className="flex-between">
                  <button
                    type="button"
                    className={`status-pill trans ${isWin ? 'is-win' : 'is-lose'}`}
                    onClick={() => onFlipStatus(t.id)}
                  >
                    <span className={`dot ${isWin ? 'dot-win' : 'dot-lose'}`} />
                    {isWin ? 'Win · TP' : 'Lose · SL'}
                  </button>
                  <div className={`mono tnum ${valColor(m.pnl)}`} style={{ fontSize: 16, fontWeight: 500 }}>
                    {fmtUSD(m.pnl)} ({fmtR(m.realizedR)})
                  </div>
                </div>

                {t.mode === 'price' ? (
                  <div>
                    <div className="quote-grid">
                      <div>
                        <div className="quote-label">SL</div>
                        <div className="quote-val tnum">{fmtPrice(t.sl, t.instrument)}</div>
                      </div>
                      <div>
                        <div className="quote-label">Entry</div>
                        <div className="quote-val tnum">{fmtPrice(t.entry, t.instrument)}</div>
                      </div>
                      <div>
                        <div className="quote-label">TP</div>
                        <div className="quote-val tnum">{fmtPrice(t.tp, t.instrument)}</div>
                      </div>
                    </div>
                    <div className="mono tnum text-muted" style={{ fontSize: 11, marginTop: 6 }}>
                      Jarak SL {fmtDistance(m.slDist, t.instrument)} · Jarak TP{' '}
                      {fmtDistance(m.tpDist, t.instrument)} · RR {fmtRRRatio(m.rr)}
                    </div>
                  </div>
                ) : (
                  <div className="quote-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
                    <div>
                      <div className="quote-label">RR Manual</div>
                      <div className="quote-val tnum">{fmtRRRatio(m.rr)}</div>
                    </div>
                    <div>
                      <div className="quote-label">Risiko awal</div>
                      <div className="quote-val tnum">{fmtUSD(t.risk, false)}</div>
                    </div>
                  </div>
                )}

                <div className="divider-t" style={{ paddingTop: 14 }}>
                  <div className="flex-between" style={{ marginBottom: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 500 }} className="text-secondary">
                      Bukti gambar ({t.images.length}/{MAX_PROOFS_PER_TRADE})
                    </span>
                    {t.images.length < MAX_PROOFS_PER_TRADE && (
                      <button
                        type="button"
                        className="btn btn-surface btn-sm"
                        onClick={() => uploadRef.current?.click()}
                      >
                        <Plus size={14} strokeWidth={1.5} />
                        <span>Unggah</span>
                      </button>
                    )}
                    <input
                      ref={uploadRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        void handleDirectUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>

                  {t.images.length > 0 ? (
                    <div className="thumb-grid">
                      {t.images.map((img, idx) => (
                        <div key={img.id} className="thumb-card">
                          <button
                            type="button"
                            className="thumb-img-btn"
                            onClick={() => onOpenLightbox(t.id, idx)}
                          >
                            <img src={img.dataUrl} alt={img.caption} loading="lazy" decoding="async" />
                          </button>
                          <div className="thumb-meta">
                            <span
                              className="text-secondary"
                              style={{
                                fontSize: 11,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {img.caption}
                            </span>
                            <button
                              type="button"
                              className="btn btn-danger-ghost"
                              style={{ width: 22, height: 22, borderRadius: 4, flexShrink: 0 }}
                              aria-label="Hapus bukti"
                              onClick={() => onRemoveProof(t.id, img.id)}
                            >
                              <Trash2 size={12} strokeWidth={1.5} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12 }} className="text-muted">
                      Belum ada bukti gambar terlampir.
                    </div>
                  )}
                </div>

                {t.presetIds && t.presetIds.length > 0 && (
                  <div className="divider-t" style={{ paddingTop: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 8 }} className="text-secondary">
                      Preset aturan
                    </div>
                    <div className="flex-wrap" style={{ gap: 6 }}>
                      {t.presetIds.map((pid) => {
                        const pr = presets.find((p) => p.id === pid);
                        return (
                          <span key={pid} className="preset-badge">
                            {pid}
                            {pr ? ` · ${pr.name}` : ''}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {rules.length > 0 && (
                  <div className="divider-t" style={{ paddingTop: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 8 }} className="text-secondary">
                      Kepatuhan aturan
                    </div>
                    <div className="flex-col" style={{ gap: 6 }}>
                      {rules.map((r) => {
                        const met = evaluateRule(r, t);
                        return (
                          <div key={r.id} className="flex-between" style={{ gap: 8 }}>
                            <span style={{ fontSize: 12 }} className={met ? 'text-primary' : 'text-muted'}>
                              {r.name}
                            </span>
                            {r.type === 'checklist' ? (
                              <button
                                type="button"
                                className={`rule-chip rule-chip-btn trans${met ? ' is-met' : ' is-broken'}`}
                                onClick={() => onToggleRule(t.id, r.id)}
                              >
                                <span className={`dot ${met ? 'dot-win' : 'dot-muted'}`} />
                                <span>{r.id}</span>
                              </button>
                            ) : (
                              <span className={`rule-chip${met ? ' is-met' : ' is-broken'}`}>
                                <span className={`dot ${met ? 'dot-win' : 'dot-muted'}`} />
                                <span>{r.id}</span>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="divider-t" style={{ paddingTop: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 6 }} className="text-secondary">
                    Catatan evaluasi
                  </div>
                  <p style={{ margin: 0, fontSize: 13 }} className={t.notes ? 'text-primary' : 'text-muted'}>
                    {t.notes || 'Tidak ada catatan.'}
                  </p>
                </div>

                <div className="flex-row divider-t" style={{ paddingTop: 14, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-surface btn-sm" onClick={() => onEditTrade(t)}>
                    <Pencil size={14} strokeWidth={1.5} />
                    <span>Ubah trade</span>
                  </button>
                  {confirming ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteTrade(t.id);
                        }}
                      >
                        Hapus
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => setConfirmDeleteId(t.id)}
                    >
                      <Trash2 size={14} strokeWidth={1.5} />
                      <span>Hapus</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </aside>
      </div>
    </div>
  );
};
