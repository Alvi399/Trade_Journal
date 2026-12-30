export type Timeframe = 'W' | 'D' | 'H4' | 'H1' | 'm30' | 'm15';
export type Session = 'Asia' | 'London' | 'New York';
export type Direction = 'Buy' | 'Sell';
export type EntryMode = 'price' | 'manual';
export type TradeStatus = 'Win' | 'Lose';
export type TradeKind = 'live' | 'backtest';
export type RuleType = 'checklist' | 'auto';
export type RuleParam =
  | 'rr'
  | 'risk'
  | 'instrument'
  | 'timeframe'
  | 'session'
  | 'direction'
  | 'mode'
  | 'proof'
  | 'day';
export type RuleOperator = '=' | '!=' | '>=' | '<=' | '>' | '<';

export interface ProofImage {
  id: string;
  dataUrl: string;
  caption: string;
  sizeKb: number;
}

export interface Rule {
  id: string;
  presetId: string;
  name: string;
  type: RuleType;
  param?: RuleParam;
  operator?: RuleOperator;
  value?: string;
  filterActive: boolean;
}

export interface RulePreset {
  id: string;
  name: string;
  description?: string;
  ruleIds: string[];
}

export interface Trade {
  id: string;
  kind?: TradeKind;
  date: string;
  time: string;
  instrument: string;
  timeframe: Timeframe;
  session: Session;
  direction: Direction;
  mode: EntryMode;
  entry?: number | string;
  sl?: number | string;
  tp?: number | string;
  risk: number;
  manualRR?: number | string;
  manualPnl?: number | string;
  status: TradeStatus;
  presetIds?: string[];
  rules: Record<string, boolean>;
  images: ProofImage[];
  notes: string;
}

export interface JournalData {
  rules: Rule[];
  presets: RulePreset[];
  pairs?: string[];
  trades: Trade[];
}

export interface AuthConfig {
  hash: string;
  hint: string;
  idleMinutes: 0 | 5 | 15 | 30;
  requireOnReload: boolean;
}

export interface TradeMetrics {
  slDist: number | null;
  tpDist: number | null;
  rr: number | null;
  exitPrice: number | null;
  pnl: number;
  realizedR: number | null;
}

export interface TradeStats {
  n: number;
  wins: number;
  losses: number;
  winrate: number;
  totalUsd: number;
  totalR: number;
  avgRR: number | null;
  expUsd: number;
  expR: number;
  pf: number;
  maxW: number;
  maxL: number;
  maxDdUsd: number;
  maxDdR: number;
}

export type ActiveView = 'kalender' | 'backtest' | 'jurnal';
export type UnitMode = 'USD' | 'R';
export type LogicMode = 'AND' | 'OR';
export type BacktestTab = 'samples' | 'matrix' | 'breakdown';

export const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export const DAYS_FULL_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export const DAYS_SHORT_MON = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

export const DEFAULT_INSTRUMENTS = [
  'XAUUSD',
  'EURUSD',
  'NAS100',
  'GBPUSD',
  'USDJPY',
  'BTCUSD',
] as const;

export const TIMEFRAMES: Timeframe[] = ['W', 'D', 'H4', 'H1', 'm30', 'm15'];
export const SESSIONS: Session[] = ['Asia', 'London', 'New York'];
export const DIRECTIONS: Direction[] = ['Buy', 'Sell'];

export const TF_WEIGHT: Record<Timeframe, number> = {
  m15: 1,
  m30: 2,
  H1: 3,
  H4: 4,
  D: 5,
  W: 6,
};

export const MAX_PROOFS_PER_TRADE = 4;
