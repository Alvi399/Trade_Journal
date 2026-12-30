import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, EyeOff, Upload, X } from 'lucide-react';
import { AuthConfig, JournalData } from '../types';
import { hashPassword } from '../lib/media';
import { getTodayIso } from '../lib/metrics';
import { normalizeJournalData } from '../lib/storage';

interface SecurityModalProps {
  open: boolean;
  auth: AuthConfig;
  data: JournalData;
  apiMode?: boolean;
  onClose: () => void;
  onUpdateAuth: (next: AuthConfig, pwChange?: { oldPassword: string; newPassword: string }) => Promise<void> | void;
  onImportData: (next: JournalData) => void;
  onNotify: (msg: string) => void;
}

export const SecurityModal: React.FC<SecurityModalProps> = ({
  open,
  auth,
  data,
  apiMode = false,
  onClose,
  onUpdateAuth,
  onImportData,
  onNotify,
}) => {
  const importRef = useRef<HTMLInputElement>(null);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [hint, setHint] = useState(auth.hint || '');
  const [showPw, setShowPw] = useState(false);
  const [pwError, setPwError] = useState('');
  const [idleMinutes, setIdleMinutes] = useState<0 | 5 | 15 | 30>(auth.idleMinutes);
  const [requireOnReload, setRequireOnReload] = useState(auth.requireOnReload);

  useEffect(() => {
    if (!open) return;
    setOldPw('');
    setNewPw('');
    setHint(auth.hint || '');
    setPwError('');
    setIdleMinutes(auth.idleMinutes);
    setRequireOnReload(auth.requireOnReload);
  }, [open, auth]);

  if (!open) return null;

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPw.length < 4) {
      setPwError('Kata sandi baru minimal 4 karakter');
      return;
    }
    try {
      if (apiMode) {
        await onUpdateAuth(
          { ...auth, hint: hint.trim() },
          { oldPassword: oldPw, newPassword: newPw }
        );
      } else {
        const oldHash = await hashPassword(oldPw);
        if (oldHash !== auth.hash) {
          setPwError('Kata sandi lama tidak cocok');
          return;
        }
        const newHash = await hashPassword(newPw);
        await onUpdateAuth({
          ...auth,
          hash: newHash,
          hint: hint.trim(),
        });
      }
      setOldPw('');
      setNewPw('');
      onNotify('Kata sandi diperbarui');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi');
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lembar-cadangan-${getTodayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Snapshot JSON diunduh');
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const normalized = normalizeJournalData(parsed);
        if (!normalized) {
          onNotify('Format file JSON tidak valid');
          return;
        }
        onImportData(normalized);
        onNotify(`Data dipulihkan (${normalized.trades.length} trade)`);
        onClose();
      } catch {
        onNotify('Gagal membaca file JSON');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Keamanan dan data"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 500 }} className="text-primary">
            Keamanan & data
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

        <div className="modal-body flex-col" style={{ gap: 24 }}>
          <form onSubmit={handlePasswordSave} className="flex-col" style={{ gap: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 500 }} className="text-primary">
              Ubah kata sandi
            </div>
            <div className="grid-2">
              <div>
                <label className="label" htmlFor="sec-old-pw">
                  Sandi saat ini
                </label>
                <div className="pw-field-wrap">
                  <input
                    id="sec-old-pw"
                    type={showPw ? 'text' : 'password'}
                    className="input"
                    required
                    value={oldPw}
                    onChange={(e) => setOldPw(e.target.value)}
                  />
                  <button
                    type="button"
                    className="pw-eye-btn trans"
                    aria-label="Tampilkan sandi"
                    onClick={() => setShowPw((v) => !v)}
                  >
                    {showPw ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="sec-new-pw">
                  Sandi baru
                </label>
                <input
                  id="sec-new-pw"
                  type={showPw ? 'text' : 'password'}
                  className="input"
                  required
                  minLength={4}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="sec-hint">
                Petunjuk sandi (opsional)
              </label>
              <input
                id="sec-hint"
                type="text"
                className="input"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
            </div>
            {pwError && <div className="alert-error">{pwError}</div>}
            <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary btn-sm">
                Simpan kata sandi
              </button>
            </div>
          </form>

          <div className="divider-t" style={{ paddingTop: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 12 }} className="text-primary">
              Preferensi kunci otomatis
            </div>
            <div className="flex-col" style={{ gap: 12 }}>
              <div className="flex-between">
                <div>
                  <div style={{ fontSize: 13 }} className="text-primary">
                    Kunci saat tidak aktif
                  </div>
                  <div style={{ fontSize: 12 }} className="text-muted">
                    Mengunci layar otomatis bila tidak ada aktivitas
                  </div>
                </div>
                <select
                  className="input"
                  style={{ width: 140 }}
                  value={idleMinutes}
                  onChange={(e) => {
                    const next = Number(e.target.value) as 0 | 5 | 15 | 30;
                    setIdleMinutes(next);
                    onUpdateAuth({ ...auth, idleMinutes: next });
                    onNotify('Pengaturan idle disimpan');
                  }}
                >
                  <option value={0}>Nonaktif</option>
                  <option value={5}>5 menit</option>
                  <option value={15}>15 menit</option>
                  <option value={30}>30 menit</option>
                </select>
              </div>

              <label className="flex-between" style={{ cursor: 'pointer' }}>
                <div>
                  <div style={{ fontSize: 13 }} className="text-primary">
                    Minta sandi setiap muat ulang
                  </div>
                  <div style={{ fontSize: 12 }} className="text-muted">
                    Jika nonaktif, sesi tetap terbuka di browser ini
                  </div>
                </div>
                <input
                  type="checkbox"
                  className="checkbox-input"
                  checked={requireOnReload}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRequireOnReload(checked);
                    onUpdateAuth({ ...auth, requireOnReload: checked });
                    onNotify('Preferensi muat ulang disimpan');
                  }}
                />
              </label>
            </div>
          </div>

          <div className="divider-t" style={{ paddingTop: 20 }}>
            <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }} className="text-primary">
              Cadangan data lokal
            </div>
            <div style={{ fontSize: 12, marginBottom: 12 }} className="text-muted">
              Ekspor atau pulihkan snapshot lengkap berisi aturan, catatan trade, dan bukti gambar.
            </div>
            <div className="flex-wrap">
              <button type="button" className="btn btn-surface btn-sm" onClick={handleExport}>
                <Download size={16} strokeWidth={1.5} />
                <span>Ekspor JSON</span>
              </button>
              <button
                type="button"
                className="btn btn-surface btn-sm"
                onClick={() => importRef.current?.click()}
              >
                <Upload size={16} strokeWidth={1.5} />
                <span>Impor JSON</span>
              </button>
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportFile(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
