import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { Trade } from '../types';
import { computeTradeMetrics, fmtDateShort, fmtPrice } from '../lib/metrics';

interface LightboxProps {
  trade: Trade | null;
  index: number;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
}

export const Lightbox: React.FC<LightboxProps> = ({
  trade,
  index,
  onIndexChange,
  onClose,
}) => {
  const images = trade?.images || [];
  const total = images.length;
  const safeIndex = total > 0 ? ((index % total) + total) % total : 0;
  const current = images[safeIndex];

  useEffect(() => {
    if (!trade || total === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && total > 1) onIndexChange((safeIndex - 1 + total) % total);
      else if (e.key === 'ArrowRight' && total > 1) onIndexChange((safeIndex + 1) % total);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [trade, total, safeIndex, onClose, onIndexChange]);

  if (!trade || !current) return null;

  const isWin = trade.status === 'Win';
  const metrics = computeTradeMetrics(trade);
  const priceText =
    trade.mode === 'price'
      ? `Entry ${fmtPrice(trade.entry, trade.instrument)} · SL ${fmtPrice(trade.sl, trade.instrument)} · TP ${fmtPrice(trade.tp, trade.instrument)}`
      : `RR Manual ${metrics.rr !== null ? `1:${metrics.rr.toFixed(2)}` : '—'}`;

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Penampil bukti gambar">
      <div className="lb-header">
        <div className="flex-row" style={{ minWidth: 0, gap: 12 }}>
          <span className="mono" style={{ fontSize: 13, fontWeight: 500, color: '#ECE8DE' }}>
            {trade.instrument} · {trade.direction} · {trade.timeframe} · {fmtDateShort(trade.date)}
          </span>
          <span className={`status-pill ${isWin ? 'is-win' : 'is-lose'}`}>
            <span className={`dot ${isWin ? 'dot-win' : 'dot-lose'}`} />
            {isWin ? 'Win · TP' : 'Lose · SL'}
          </span>
          <span className="mono tnum lb-prices" style={{ fontSize: 12, color: '#A9B2AB' }}>
            {priceText}
          </span>
        </div>
        <div className="flex-row">
          <a
            href={current.dataUrl}
            download={`${trade.instrument}-${trade.date}-${safeIndex + 1}.${current.dataUrl.startsWith('data:image/jpeg') ? 'jpg' : 'webp'}`}
            className="lb-btn trans"
          >
            <Download size={14} strokeWidth={1.5} />
            <span>Unduh</span>
          </a>
          <button type="button" className="lb-btn trans" onClick={onClose}>
            <span>Tutup</span>
            <span className="mono" style={{ fontSize: 10, opacity: 0.7 }}>
              Esc
            </span>
          </button>
        </div>
      </div>

      <div className="lb-stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {total > 1 && (
          <button
            type="button"
            className="lb-nav-btn trans"
            style={{ left: 20 }}
            aria-label="Gambar sebelumnya"
            onClick={() => onIndexChange((safeIndex - 1 + total) % total)}
          >
            <ChevronLeft size={16} strokeWidth={1.5} />
          </button>
        )}
        <img src={current.dataUrl} alt={current.caption || 'Bukti transaksi'} decoding="async" />
        {total > 1 && (
          <button
            type="button"
            className="lb-nav-btn trans"
            style={{ right: 20 }}
            aria-label="Gambar berikutnya"
            onClick={() => onIndexChange((safeIndex + 1) % total)}
          >
            <ChevronRight size={16} strokeWidth={1.5} />
          </button>
        )}
      </div>

      <div className="lb-footer">
        <span style={{ color: '#ECE8DE' }}>{current.caption || 'Bukti transaksi'}</span>
        <span className="mono tnum">
          {safeIndex + 1} / {total} · {current.sizeKb} KB
        </span>
      </div>
    </div>
  );
};
