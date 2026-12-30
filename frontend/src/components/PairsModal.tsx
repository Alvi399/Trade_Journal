import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';

interface PairsModalProps {
  open: boolean;
  pairs: string[];
  usedPairs: Set<string>;
  onClose: () => void;
  onAddPair: (pair: string) => void;
  onRemovePair: (pair: string) => void;
}

export const PairsModal: React.FC<PairsModalProps> = ({
  open,
  pairs,
  usedPairs,
  onClose,
  onAddPair,
  onRemovePair,
}) => {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '');
    if (!clean) {
      setError('Masukkan kode pair (mis. XAGUSD, US30, AUDUSD)');
      return;
    }
    if (pairs.includes(clean)) {
      setError(`Pair ${clean} sudah ada`);
      return;
    }
    onAddPair(clean);
    setInput('');
    setError('');
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Kelola daftar pair"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel" style={{ maxWidth: 440 }}>
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 500 }} className="text-primary">
            Daftar pair / instrumen
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon-sm"
            aria-label="Tutup dialog"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="modal-body flex-col" style={{ gap: 16 }}>
          <form onSubmit={handleSubmit} className="flex-col" style={{ gap: 8 }}>
            <label className="label" htmlFor="new-pair-input">
              Tambah pair baru
            </label>
            <div className="flex-row" style={{ gap: 8 }}>
              <input
                id="new-pair-input"
                type="text"
                className="input mono"
                autoFocus
                placeholder="Contoh: XAGUSD, US30, AUDUSD"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value.toUpperCase());
                  if (error) setError('');
                }}
              />
              <button type="submit" className="btn btn-primary">
                <Plus size={16} strokeWidth={1.5} />
                <span>Tambah</span>
              </button>
            </div>
            {error && <div className="alert-error">{error}</div>}
          </form>

          <div className="divider-t" style={{ paddingTop: 14 }}>
            <div className="flex-between" style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 500 }} className="text-secondary">
                Pair tersimpan
              </span>
              <span className="mono tnum text-muted" style={{ fontSize: 11 }}>
                {pairs.length} pair
              </span>
            </div>

            <div className="flex-col" style={{ gap: 6, maxHeight: 300, overflowY: 'auto' }}>
              {pairs.map((pair) => {
                const inUse = usedPairs.has(pair);
                return (
                  <div
                    key={pair}
                    className="flex-between"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--border-hairline)',
                      backgroundColor: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex-row" style={{ gap: 8 }}>
                      <span className="mono" style={{ fontSize: 13, fontWeight: 500 }}>
                        {pair}
                      </span>
                      {inUse && (
                        <span className="mono text-muted" style={{ fontSize: 11 }}>
                          dipakai
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-icon-sm"
                      disabled={inUse}
                      title={inUse ? 'Pair sedang dipakai di catatan trade' : `Hapus ${pair}`}
                      aria-label={`Hapus ${pair}`}
                      onClick={() => onRemovePair(pair)}
                    >
                      <Trash2 size={14} strokeWidth={1.5} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
