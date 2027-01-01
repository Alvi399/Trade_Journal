import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  DAYS_SHORT_MON,
  MONTHS_ID,
  Rule,
  RulePreset,
  TIMEFRAMES,
  Trade,
  UnitMode,
} from '../types';
import {
  calcStats,
  computeTradeMetrics,
  evaluateRule,
  fmtDateFull,
  fmtPF,
  fmtPct,
  fmtPrice,
  fmtR,
  fmtRRRatio,
  fmtUSD,
  getTodayIso,
  toIsoDate,
  valColor,
} from '../lib/metrics';

interface KalenderViewProps {
  trades: Trade[];
  rules: Rule[];
  presets: RulePreset[];
  instruments: string[];
  year: number;
  month: number;
  selectedDate: string;
  filterInstrument: string;
  filterTimeframe: string;
  unit: UnitMode;
  onChangeMonth: (year: number, month: number) => void;
  onSelectDate: (iso: string) => void;
  onFilterInstrument: (val: string) => void;
  onFilterTimeframe: (val: string) => void;
  onChangeUnit: (val: UnitMode) => void;
  onFlipStatus: (tradeId: string) => void;
  onToggleRule: (tradeId: string, ruleId: string) => void;
  onEditTrade: (trade: Trade) => void;
  onDeleteTrade: (tradeId: string) => void;
  onAddTradeOnDate: (isoDate: string) => void;
  onOpenLightbox: (tradeId: string, index: number) => void;
}

interface CalendarCell {
  iso: string;
  day: number;
  outside: boolean;
}

export const KalenderView: React.FC<KalenderViewProps> = ({
  trades,
  rules,
  presets,
  instruments,
  year,
  month,
  selectedDate,
  filterInstrument,
  filterTimeframe,
  unit,
  onChangeMonth,
  onSelectDate,
  onFilterInstrument,
  onFilterTimeframe,
  onChangeUnit,
  onFlipStatus,
  onToggleRule,
  onEditTrade,
  onDeleteTrade,
  onAddTradeOnDate,
  onOpenLightbox,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredTrades = useMemo(() => {
    return trades.filter((t) => {
      if (filterInstrument !== 'ALL' && t.instrument !== filterInstrument) return false;
      if (filterTimeframe !== 'ALL' && t.timeframe !== filterTimeframe) return false;
      return true;
    });
  }, [trades, filterInstrument, filterTimeframe]);

  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const monthTrades = useMemo(
    () => filteredTrades.filter((t) => t.date.startsWith(monthPrefix)),
    [filteredTrades, monthPrefix]
  );

  const monthStats = useMemo(() => calcStats(monthTrades), [monthTrades]);

  const byDate = useMemo(() => {
    const map = new Map<string, Trade[]>();
    for (const t of filteredTrades) {
      const arr = map.get(t.date) || [];
      arr.push(t);
      map.set(t.date, arr);
    }
    return map;
  }, [filteredTrades]);

  const weeks = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrev = new Date(year, month, 0).getDate();

    const cells: CalendarCell[] = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = daysInPrev - i;
      const prevDate = new Date(year, month - 1, d);
      cells.push({
        iso: toIsoDate(prevDate.getFullYear(), prevDate.getMonth(), d),
        day: d,
        outside: true,
      });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIsoDate(year, month, d), day: d, outside: false });
    }
    const remainder = cells.length % 7;
    if (remainder > 0) {
      const fill = 7 - remainder;
      for (let d = 1; d <= fill; d++) {
        const nextDate = new Date(year, month + 1, d);
        cells.push({
          iso: toIsoDate(nextDate.getFullYear(), nextDate.getMonth(), d),
          day: d,
          outside: true,
        });
      }
    }

    const grouped: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      grouped.push(cells.slice(i, i + 7));
    }
    return grouped;
  }, [year, month]);

  const selectedDayTrades = useMemo(() => {
    return (byDate.get(selectedDate) || [])
      .slice()
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  }, [byDate, selectedDate]);

  const fmtVal = (usd: number, r: number) => (unit === 'USD' ? fmtUSD(usd) : fmtR(r));

  const handlePrevMonth = () => {
    if (month === 0) onChangeMonth(year - 1, 11);
    else onChangeMonth(year, month - 1);
  };

  const handleNextMonth = () => {
    if (month === 11) onChangeMonth(year + 1, 0);
    else onChangeMonth(year, month + 1);
  };

  const handleTodayMonth = () => {
    const today = getTodayIso();
    const [y, m] = today.split('-').map(Number);
    onChangeMonth(y, m - 1);
    onSelectDate(today);
  };

  return (
    <div className="view-enter">
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {MONTHS_ID[month]} {year}
          </h1>
          <p className="page-subtitle">
            {monthStats.n} trade tercatat bulan ini · {monthStats.wins}W · {monthStats.losses}L
          </p>
        </div>

        <div className="flex-wrap">
          <div className="flex-row" style={{ gap: 4 }}>
            <button
              type="button"
              className="btn btn-surface btn-icon"
              aria-label="Bulan sebelumnya"
              onClick={handlePrevMonth}
            >
              <ChevronLeft size={16} strokeWidth={1.5} />
            </button>
            <button type="button" className="btn btn-surface" onClick={handleTodayMonth}>
              Bulan ini
            </button>
            <button
              type="button"
              className="btn btn-surface btn-icon"
              aria-label="Bulan berikutnya"
              onClick={handleNextMonth}
            >
              <ChevronRight size={16} strokeWidth={1.5} />
            </button>
          </div>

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
            style={{ minWidth: 112 }}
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

          <div className="segmented" role="group" aria-label="Satuan nilai">
            <button
              type="button"
              className={`segmented-btn mono trans${unit === 'USD' ? ' is-active' : ''}`}
              onClick={() => onChangeUnit('USD')}
            >
              USD
            </button>
            <button
              type="button"
              className={`segmented-btn mono trans${unit === 'R' ? ' is-active' : ''}`}
              onClick={() => onChangeUnit('R')}
            >
              R
            </button>
          </div>
        </div>
      </div>

      {/* 4 Summary Metric Cards */}
      <div className="metrics-4">
        <div className="metric-card">
          <div className="metric-label">Laba bersih</div>
          <div className={`metric-value tnum ${valColor(unit === 'USD' ? monthStats.totalUsd : monthStats.totalR)}`}>
            {fmtVal(monthStats.totalUsd, monthStats.totalR)}
          </div>
          <div className="metric-sub tnum">
            {unit === 'USD' ? fmtR(monthStats.totalR) : fmtUSD(monthStats.totalUsd)}
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Winrate</div>
          <div className="metric-value tnum text-primary">{fmtPct(monthStats.winrate)}</div>
          <div className="metric-sub tnum">
            {monthStats.wins} menang · {monthStats.losses} kalah
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Rasio RR rata-rata</div>
          <div className="metric-value tnum text-primary">{fmtRRRatio(monthStats.avgRR)}</div>
          <div className="metric-sub tnum">
            Ekspektansi {unit === 'USD' ? fmtUSD(monthStats.expUsd) : fmtR(monthStats.expR)}
          </div>
        </div>

        <div className="metric-card">
          <div className="metric-label">Profit factor</div>
          <div className="metric-value tnum text-primary">{fmtPF(monthStats.pf)}</div>
          <div className="metric-sub tnum">
            Streak {monthStats.maxW}W · {monthStats.maxL}L
          </div>
        </div>
      </div>

      {/* 8:4 Layout: 8-column Calendar Matrix + Right Day Detail Panel */}
      <div className="split-12">
        <section className="panel cal-grid-wrap" aria-label="Matriks kalender bulanan">
          <div className="cal-matrix">
            <div className="cal-row">
              {DAYS_SHORT_MON.map((d) => (
                <div key={d} className="cal-head-cell">
                  {d}
                </div>
              ))}
              <div className="cal-head-cell" style={{ textAlign: 'right' }}>
                Minggu
              </div>
            </div>

            {weeks.map((week, wIdx) => {
              const weekTrades = week
                .filter((c) => !c.outside)
                .flatMap((c) => byDate.get(c.iso) || []);
              const wStats = calcStats(weekTrades);
              const wMetric = unit === 'USD' ? wStats.totalUsd : wStats.totalR;

              return (
                <div key={`w-${wIdx}`} className="cal-row">
                  {week.map((cell) => {
                    const dayTrades = byDate.get(cell.iso) || [];
                    const dStats = calcStats(dayTrades);
                    const hasProof = dayTrades.some((t) => t.images.length > 0);
                    const dMetric = unit === 'USD' ? dStats.totalUsd : dStats.totalR;
                    const isSelected = cell.iso === selectedDate;
                    const statusClass =
                      cell.outside || dStats.n === 0
                        ? ''
                        : dMetric > 0.001
                          ? 'is-win'
                          : dMetric < -0.001
                            ? 'is-lose'
                            : '';

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        disabled={cell.outside}
                        onClick={() => onSelectDate(cell.iso)}
                        className={`cal-cell trans${cell.outside ? ' is-outside' : ''}${statusClass ? ` ${statusClass}` : ''}${isSelected && !cell.outside ? ' is-selected' : ''}`}
                      >
                        <div className="flex-between" style={{ width: '100%' }}>
                          <span
                            className="mono tnum"
                            style={{
                              fontSize: 12,
                              fontWeight: isSelected ? 500 : 400,
                              color: isSelected ? 'var(--accent-ink)' : 'var(--text-secondary)',
                            }}
                          >
                            {cell.day}
                          </span>
                          {!cell.outside && hasProof && (
                            <span className="dot dot-accent" title="Memiliki bukti gambar" />
                          )}
                        </div>

                        {!cell.outside && dStats.n > 0 && (
                          <div style={{ width: '100%' }}>
                            <div className="mono tnum text-muted" style={{ fontSize: 11 }}>
                              {dStats.wins}W·{dStats.losses}L
                            </div>
                            <div
                              className={`mono tnum ${valColor(dMetric)}`}
                              style={{ fontSize: 12, fontWeight: 500, marginTop: 2 }}
                            >
                              {fmtVal(dStats.totalUsd, dStats.totalR)}
                            </div>
                          </div>
                        )}
                      </button>
                    );
                  })}

                  <div className="cal-week-cell">
                    <div className="mono text-muted" style={{ fontSize: 11 }}>
                      M{wIdx + 1}
                    </div>
                    {wStats.n > 0 ? (
                      <div>
                        <div className="mono tnum text-muted" style={{ fontSize: 11 }}>
                          {wStats.n} trd
                        </div>
                        <div
                          className={`mono tnum ${valColor(wMetric)}`}
                          style={{ fontSize: 12, fontWeight: 500, marginTop: 2 }}
                        >
                          {fmtVal(wStats.totalUsd, wStats.totalR)}
                        </div>
                      </div>
                    ) : (
                      <div className="mono text-muted" style={{ fontSize: 12 }}>
                        —
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right Panel: Selected Day Detail */}
        <aside className="panel panel-pad">
          <div className="flex-between divider-b" style={{ paddingBottom: 14, marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 500 }} className="text-primary">
                {fmtDateFull(selectedDate)}
              </div>
              <div className="mono tnum text-muted" style={{ fontSize: 12, marginTop: 2 }}>
                {selectedDayTrades.length} trade tercatat
              </div>
            </div>
            <button
              type="button"
              className="btn btn-surface btn-sm"
              onClick={() => onAddTradeOnDate(selectedDate)}
            >
              <Plus size={14} strokeWidth={1.5} />
              <span>Tambah</span>
            </button>
          </div>

          {selectedDayTrades.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 8px' }}>
              <div style={{ marginBottom: 12 }}>Belum ada catatan trade pada tanggal ini.</div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onAddTradeOnDate(selectedDate)}
              >
                Tambah trade pada tanggal ini
              </button>
            </div>
          ) : (
            <div>
              {selectedDayTrades.map((t) => {
                const m = computeTradeMetrics(t);
                const isWin = t.status === 'Win';
                const confirming = confirmDeleteId === t.id;

                return (
                  <article key={t.id} className="day-trade-item">
                    <div className="flex-between" style={{ marginBottom: 10 }}>
                      <div className="flex-wrap" style={{ gap: 6 }}>
                        <span className="mono" style={{ fontSize: 14, fontWeight: 500 }}>
                          {t.instrument}
                        </span>
                        <span className="dir-badge">{t.direction}</span>
                        <span className="tf-badge">{t.timeframe}</span>
                        <span className="mono tnum text-muted" style={{ fontSize: 11 }}>
                          {t.time} · {t.session}
                        </span>
                      </div>
                      <button
                        type="button"
                        className={`status-pill trans ${isWin ? 'is-win' : 'is-lose'}`}
                        title="Klik untuk membalik status Win / Lose"
                        onClick={() => onFlipStatus(t.id)}
                      >
                        <span className={`dot ${isWin ? 'dot-win' : 'dot-lose'}`} />
                        {isWin ? 'Win · TP' : 'Lose · SL'}
                      </button>
                    </div>

                    {t.mode === 'price' ? (
                      <div className="quote-grid" style={{ marginBottom: 10 }}>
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
                    ) : (
                      <div
                        className="quote-grid"
                        style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginBottom: 10 }}
                      >
                        <div>
                          <div className="quote-label">Mode manual</div>
                          <div className="quote-val tnum">{fmtRRRatio(m.rr)}</div>
                        </div>
                        <div>
                          <div className="quote-label">Risiko awal</div>
                          <div className="quote-val tnum">{fmtUSD(t.risk, false)}</div>
                        </div>
                      </div>
                    )}

                    <div className="flex-between" style={{ marginBottom: 10 }}>
                      <span className="mono tnum text-muted" style={{ fontSize: 12 }}>
                        RR {fmtRRRatio(m.rr)}
                      </span>
                      <span
                        className={`mono tnum ${valColor(m.pnl)}`}
                        style={{ fontSize: 13, fontWeight: 500 }}
                      >
                        {fmtUSD(m.pnl)} ({fmtR(m.realizedR)})
                      </span>
                    </div>

                    {t.images.length > 0 && (
                      <div className="thumb-grid" style={{ marginBottom: 10 }}>
                        {t.images.map((img, idx) => (
                          <button
                            key={img.id}
                            type="button"
                            className="thumb-card thumb-img-btn"
                            title={`Buka ${img.caption}`}
                            onClick={() => onOpenLightbox(t.id, idx)}
                          >
                            <img src={img.dataUrl} alt={img.caption} loading="lazy" decoding="async" />
                          </button>
                        ))}
                      </div>
                    )}

                    {t.presetIds && t.presetIds.length > 0 && (
                      <div className="flex-wrap" style={{ gap: 4, marginBottom: 8 }}>
                        {t.presetIds.map((pid) => {
                          const pr = presets.find((p) => p.id === pid);
                          return (
                            <span
                              key={pid}
                              className="preset-badge"
                              title={pr ? pr.name : pid}
                            >
                              {pid}
                              {pr ? ` · ${pr.name}` : ''}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {rules.length > 0 && (
                      <div className="flex-wrap" style={{ gap: 6, marginBottom: 10 }}>
                        {rules.map((r) => {
                          const met = evaluateRule(r, t);
                          if (r.type === 'checklist') {
                            return (
                              <button
                                key={r.id}
                                type="button"
                                title={r.name}
                                className={`rule-chip rule-chip-btn trans${met ? ' is-met' : ' is-broken'}`}
                                onClick={() => onToggleRule(t.id, r.id)}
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
                    )}

                    {t.notes && (
                      <p style={{ margin: '0 0 10px', fontSize: 12 }} className="text-secondary">
                        {t.notes}
                      </p>
                    )}

                    <div className="flex-between">
                      <span
                        className="mono text-muted"
                        style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <ImageIcon size={13} strokeWidth={1.5} />
                        {t.images.length} bukti
                      </span>
                      <div className="flex-row" style={{ gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onEditTrade(t)}
                        >
                          <Pencil size={14} strokeWidth={1.5} />
                          <span>Ubah</span>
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
                  </article>
                );
              })}

              <div className="divider-t" style={{ paddingTop: 14, marginTop: 16 }}>
                <button
                  type="button"
                  className="btn btn-raised"
                  style={{ width: '100%' }}
                  onClick={() => onAddTradeOnDate(selectedDate)}
                >
                  <Plus size={16} strokeWidth={1.5} />
                  <span>Tambah trade pada tanggal ini</span>
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
