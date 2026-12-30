import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { AuthConfig } from '../types';
import { hashPassword } from '../lib/media';

interface LockScreenProps {
  auth: AuthConfig | null;
  apiMode?: boolean;
  onSetup: (auth: AuthConfig, rawPassword?: string) => Promise<void> | void;
  onUnlock: (rawPassword?: string) => Promise<void> | void;
  onResetVault: (answer: string) => Promise<void> | void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  auth,
  apiMode = false,
  onSetup,
  onUnlock,
  onResetVault,
}) => {
  const hasAuth = Boolean(auth && auth.hash);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [hint, setHint] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showPw2, setShowPw2] = useState(false);
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetAnswer, setResetAnswer] = useState('');
  const [resetError, setResetError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pw.length < 4) {
      setError('Kata sandi minimal 4 karakter');
      return;
    }
    if (pw !== pw2) {
      setError('Konfirmasi kata sandi tidak cocok');
      return;
    }
    setBusy(true);
    try {
      const hash = apiMode ? 'server-auth' : await hashPassword(pw);
      await onSetup(
        {
          hash,
          hint: hint.trim(),
          idleMinutes: 15,
          requireOnReload: true,
        },
        pw
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kata sandi');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async () => {
    setBusy(true);
    try {
      const hash = apiMode ? 'server-auth' : await hashPassword('1234');
      await onSetup(
        {
          hash,
          hint: 'Sandi cepat: 1234',
          idleMinutes: 15,
          requireOnReload: true,
        },
        '1234'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kata sandi');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) return;
    setError('');
    setBusy(true);
    try {
      if (!apiMode) {
        const hash = await hashPassword(pw);
        if (hash !== auth.hash) {
          setError('Kata sandi salah, coba lagi');
          return;
        }
      }
      await onUnlock(pw);
      setPw('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kata sandi salah, coba lagi');
    } finally {
      setBusy(false);
    }
  };

  if (!hasAuth) {
    return (
      <section className="lock-screen" aria-label="Kunci akses Lembar">
        <div className="lock-card">
          <div className="flex-row" style={{ marginBottom: 20, gap: 10 }}>
            <span className="ico-box" style={{ color: 'var(--accent)' }}>
              <Lock size={16} strokeWidth={1.5} />
            </span>
            <div>
              <div className="brand-title">Lembar</div>
              <div style={{ fontSize: 12 }} className="text-muted">
                Buat kata sandi akses
              </div>
            </div>
          </div>

          <p style={{ margin: '0 0 20px', fontSize: 13 }} className="text-secondary">
            Lindungi buku jurnal dan arsip bukti transaksi dengan kata sandi lokal sebelum membuka lembar kerja.
          </p>

          <form onSubmit={handleSetup} className="flex-col" style={{ gap: 16 }}>
            <div>
              <label className="label" htmlFor="setup-pw">
                Kata sandi baru (minimal 4 karakter)
              </label>
              <div className="pw-field-wrap">
                <input
                  id="setup-pw"
                  type={showPw ? 'text' : 'password'}
                  className="input"
                  required
                  minLength={4}
                  autoComplete="new-password"
                  autoFocus
                  placeholder="Masukkan kata sandi"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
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
              <label className="label" htmlFor="setup-pw2">
                Konfirmasi kata sandi
              </label>
              <div className="pw-field-wrap">
                <input
                  id="setup-pw2"
                  type={showPw2 ? 'text' : 'password'}
                  className="input"
                  required
                  minLength={4}
                  autoComplete="new-password"
                  placeholder="Ulangi kata sandi"
                  value={pw2}
                  onChange={(e) => setPw2(e.target.value)}
                />
                <button
                  type="button"
                  className="pw-eye-btn trans"
                  aria-label="Tampilkan konfirmasi sandi"
                  onClick={() => setShowPw2((v) => !v)}
                >
                  {showPw2 ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                </button>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="setup-hint">
                Petunjuk sandi (opsional)
              </label>
              <input
                id="setup-hint"
                type="text"
                className="input"
                placeholder="Contoh: Tahun lahir + kode instrumen"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
              />
            </div>

            {error && <div className="alert-error">{error}</div>}

            <button type="submit" disabled={busy} className="btn btn-primary trans" style={{ width: '100%' }}>
              Simpan dan buka lembar
            </button>
          </form>

          <div style={{ marginTop: 16, paddingTop: 16, textAlign: 'center' }} className="divider-t">
            <button
              type="button"
              disabled={busy}
              onClick={handleQuickDemo}
              style={{ fontSize: 12 }}
              className="text-accent trans"
            >
              Pakai sandi cepat 1234 untuk coba dulu
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="lock-screen" aria-label="Kunci akses Lembar">
      <div className="lock-card">
        <div className="flex-row" style={{ marginBottom: 20, gap: 10 }}>
          <span className="ico-box" style={{ color: 'var(--accent)' }}>
            <Lock size={16} strokeWidth={1.5} />
          </span>
          <div>
            <div className="brand-title">Lembar</div>
            <div style={{ fontSize: 12 }} className="text-muted">
              Akses terkunci
            </div>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="flex-col" style={{ gap: 16 }}>
          <div>
            <label className="label" htmlFor="unlock-pw">
              Kata sandi
            </label>
            <div className="pw-field-wrap">
              <input
                id="unlock-pw"
                type={showPw ? 'text' : 'password'}
                className="input"
                required
                autoComplete="current-password"
                autoFocus
                placeholder="Masukkan kata sandi"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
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

          {auth?.hint && (
            <div style={{ fontSize: 12 }} className="text-muted">
              Petunjuk: <span className="text-secondary">{auth.hint}</span>
            </div>
          )}

          {error && <div className="alert-error">{error}</div>}

          <button type="submit" disabled={busy} className="btn btn-primary trans" style={{ width: '100%' }}>
            Buka akses
          </button>
        </form>

        <div style={{ marginTop: 16, paddingTop: 16 }} className="divider-t">
          {!confirmReset ? (
            <div style={{ textAlign: 'center' }}>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                style={{ fontSize: 12 }}
                className="text-muted trans"
              >
                Lupa sandi? Reset brankas
              </button>
            </div>
          ) : (
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: 'var(--bg-raised)',
                border: '1px solid var(--lose-border)',
                fontSize: 12,
              }}
            >
              <div className="text-primary" style={{ fontWeight: 500, marginBottom: 4 }}>
                Verifikasi reset kata sandi
              </div>
              <div className="text-secondary" style={{ marginBottom: 10 }}>
                Sebelum mereset brankas, jawab pertanyaan berikut:
              </div>
              <label className="label" htmlFor="reset-answer-input">
                Siapa kamu?
              </label>
              <input
                id="reset-answer-input"
                type="text"
                className="input"
                autoFocus
                placeholder="Ketik jawaban..."
                value={resetAnswer}
                onChange={(e) => {
                  setResetAnswer(e.target.value);
                  if (resetError) setResetError('');
                }}
                style={{ marginBottom: 10 }}
              />
              {resetError && (
                <div className="alert-error" style={{ marginBottom: 10 }}>
                  {resetError}
                </div>
              )}
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    setResetAnswer('');
                    setResetError('');
                  }}
                  className="btn btn-ghost btn-sm"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const clean = resetAnswer.trim();
                    if (clean.toLowerCase() !== 'kirana') {
                      setResetError('Jawaban tidak sesuai, reset ditolak');
                      return;
                    }
                    setBusy(true);
                    setResetError('');
                    try {
                      await onResetVault(clean);
                      setConfirmReset(false);
                      setResetAnswer('');
                      setPw('');
                      setError('');
                    } catch (err) {
                      setResetError(
                        err instanceof Error ? err.message : 'Gagal mereset brankas'
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="btn btn-danger-outline btn-sm"
                >
                  Hapus & reset
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
