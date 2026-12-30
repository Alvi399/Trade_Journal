import React from 'react';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  List,
  Lock,
  Menu,
  Plus,
  Shield,
  X,
} from 'lucide-react';
import { ActiveView, TradeStats } from '../types';
import { fmtPct, fmtUSD, valColor } from '../lib/metrics';
import { BrandMark } from './BrandMark';

interface SidebarProps {
  activeView: ActiveView;
  liveCount: number;
  backtestCount: number;
  totalStats: TradeStats;
  mobileOpen: boolean;
  onSelectView: (view: ActiveView) => void;
  onNewTrade: () => void;
  onOpenPairs: () => void;
  onOpenSecurity: () => void;
  onLock: () => void;
  onCloseMobile: () => void;
  onOpenMobile: () => void;
}

export const AppNavigation: React.FC<SidebarProps> = ({
  activeView,
  liveCount,
  backtestCount,
  totalStats,
  mobileOpen,
  onSelectView,
  onNewTrade,
  onOpenPairs,
  onOpenSecurity,
  onLock,
  onCloseMobile,
  onOpenMobile,
}) => {
  const isBacktestView = activeView === 'backtest';
  const ctaLabel = isBacktestView ? 'Catat backtest' : 'Catat trade';

  return (
    <>
      <header className="mobile-header">
        <div className="flex-row">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Buka navigasi"
            onClick={onOpenMobile}
          >
            <span className="ico-box">
              <Menu size={16} strokeWidth={1.5} />
            </span>
          </button>
          <div className="flex-row">
            <BrandMark />
            <span className="brand-title">Lembar</span>
          </div>
        </div>
        <div className="flex-row">
          <button
            type="button"
            className="btn btn-surface btn-sm"
            aria-label="Kunci layar"
            onClick={onLock}
          >
            <span className="ico-box">
              <Lock size={16} strokeWidth={1.5} />
            </span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onNewTrade}>
            {ctaLabel}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={onCloseMobile}
        />
      )}

      <aside className={`sidebar trans${mobileOpen ? ' is-open' : ''}`}>
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <div className="flex-row">
              <BrandMark />
              <span className="brand-title">Lembar</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost sidebar-close-btn"
              style={{ width: 28, height: 28, padding: 0 }}
              aria-label="Tutup navigasi"
              onClick={onCloseMobile}
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary trans"
            style={{ width: '100%' }}
            onClick={() => {
              onCloseMobile();
              onNewTrade();
            }}
          >
            <span className="ico-box">
              <Plus size={16} strokeWidth={1.5} />
            </span>
            <span>{ctaLabel}</span>
          </button>

          <div className="nav-group-label">Jurnal harian</div>
          <nav className="nav-list" aria-label="Navigasi jurnal harian">
            <button
              type="button"
              className={`nav-item trans${activeView === 'kalender' ? ' is-active' : ''}`}
              onClick={() => {
                onSelectView('kalender');
                onCloseMobile();
              }}
            >
              <span className="flex-row">
                <span className="ico-box">
                  <Calendar size={16} strokeWidth={1.5} />
                </span>
                <span>Kalender</span>
              </span>
            </button>
            <button
              type="button"
              className={`nav-item trans${activeView === 'jurnal' ? ' is-active' : ''}`}
              onClick={() => {
                onSelectView('jurnal');
                onCloseMobile();
              }}
            >
              <span className="flex-row">
                <span className="ico-box">
                  <BookOpen size={16} strokeWidth={1.5} />
                </span>
                <span>Buku jurnal</span>
              </span>
              <span className="mono tnum text-muted" style={{ fontSize: 11 }}>
                {liveCount}
              </span>
            </button>
          </nav>

          <div className="nav-group-label">Simulasi strategi</div>
          <nav className="nav-list" aria-label="Navigasi backtest">
            <button
              type="button"
              className={`nav-item trans${activeView === 'backtest' ? ' is-active' : ''}`}
              onClick={() => {
                onSelectView('backtest');
                onCloseMobile();
              }}
            >
              <span className="flex-row">
                <span className="ico-box">
                  <CheckSquare size={16} strokeWidth={1.5} />
                </span>
                <span>Backtest aturan</span>
              </span>
              <span className="mono tnum text-muted" style={{ fontSize: 11 }}>
                {backtestCount}
              </span>
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-summary">
            <div className="flex-between" style={{ marginBottom: 4 }}>
              <span style={{ fontSize: 12 }} className="text-secondary">
                Saldo harian
              </span>
              <span className="mono tnum text-muted" style={{ fontSize: 11 }}>
                {totalStats.n} trade
              </span>
            </div>
            <div
              className={`mono tnum ${valColor(totalStats.totalUsd)}`}
              style={{ fontSize: 16, fontWeight: 500 }}
            >
              {fmtUSD(totalStats.totalUsd)}
            </div>
            <div className="flex-between" style={{ marginTop: 4, fontSize: 12 }}>
              <span className="text-muted">Winrate</span>
              <span className="mono tnum text-primary">{fmtPct(totalStats.winrate)}</span>
            </div>
          </div>

          <div className="nav-list">
            <button
              type="button"
              className="nav-item trans"
              onClick={() => {
                onCloseMobile();
                onOpenPairs();
              }}
            >
              <span className="flex-row">
                <span className="ico-box">
                  <List size={16} strokeWidth={1.5} />
                </span>
                <span>Daftar pair</span>
              </span>
            </button>
            <button
              type="button"
              className="nav-item trans"
              onClick={() => {
                onCloseMobile();
                onOpenSecurity();
              }}
            >
              <span className="flex-row">
                <span className="ico-box">
                  <Shield size={16} strokeWidth={1.5} />
                </span>
                <span>Keamanan & data</span>
              </span>
            </button>
            <button
              type="button"
              className="nav-item trans"
              onClick={() => {
                onCloseMobile();
                onLock();
              }}
            >
              <span className="flex-row">
                <span className="ico-box">
                  <Lock size={16} strokeWidth={1.5} />
                </span>
                <span>Kunci layar</span>
              </span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
