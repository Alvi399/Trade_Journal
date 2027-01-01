import {
  DAYS_FULL_ID,
  MONTHS_SHORT_ID,
  Rule,
  RulePreset,
  Session,
  TF_WEIGHT,
  Timeframe,
  Trade,
  TradeMetrics,
  TradeStats,
} from '../types';

export function getPriceDecimals(instrument: string): number {
  const inst = String(instrument || '').toUpperCase();
  if (inst.includes('JPY')) return 3;
  if (/EUR|GBP|AUD|NZD|CHF|CAD/.test(inst) && !/XAU|BTC|ETH|NAS|US30|SPX/.test(inst)) return 5;
  return 2;
}

export function fmtPrice(val: number | string | null | undefined, instrument: string): string {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '—';
  return Number(val).toFixed(getPriceDecimals(instrument));
}

export function fmtDistance(dist: number | null | undefined, instrument: string): string {
  if (dist === null || dist === undefined || Number.isNaN(Number(dist))) return '—';
  const d = Math.abs(Number(dist));
  const dec = getPriceDecimals(instrument);
  if (dec === 5) return `${(d * 10000).toFixed(1)} pip`;
  if (dec === 3) return `${(d * 100).toFixed(1)} pip`;
  return `${d.toFixed(2)} pt`;
}

export function fmtUSD(val: number, showSign = true): string {
  const num = Number(val) || 0;
  const abs = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  if (num > 0.001) return `${showSign ? '+$' : '$'}${abs}`;
  if (num < -0.001) return `-$${abs}`;
  return '$0';
}

export function fmtR(val: number | null | undefined, showSign = true): string {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const num = Number(val);
  const abs = Math.abs(num).toFixed(2);
  if (num > 0.001) return `${showSign ? '+' : ''}${abs}R`;
  if (num < -0.001) return `-${abs}R`;
  return '0.00R';
}

export function fmtRRRatio(rr: number | null | undefined): string {
  if (rr === null || rr === undefined || Number.isNaN(Number(rr))) return '—';
  return `1 : ${Number(rr).toFixed(2)}`;
}

export function fmtPct(val: number): string {
  return Number.isFinite(val) ? `${Math.round(val)}%` : '0%';
}

export function fmtPF(pf: number): string {
  if (!Number.isFinite(pf)) return '∞';
  return pf.toFixed(2);
}

export function fmtDateShort(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS_SHORT_ID[m - 1]} ${y}`;
}

export function fmtDateFull(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DAYS_FULL_ID[dt.getDay()]}, ${d} ${MONTHS_SHORT_ID[m - 1]} ${y}`;
}

export function getDayName(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return DAYS_FULL_ID[new Date(y, m - 1, d).getDay()];
}

export function toIsoDate(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function getNowTimeHM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export interface DetectedSessionInfo {
  session: Session;
  londonDst: boolean;
  nyDst: boolean;
  londonOpenWib: string;
  nyOpenWib: string;
  overlap: string | null;
  statusLabel: string;
}

function getLocalHourAndOffsetMinutes(utcDate: Date, timeZone: string): { hour: number; offsetMin: number } {
  const hourFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const hour = parseInt(hourFmt.format(utcDate), 10);

  // Determine exact UTC offset using longOffset / shortOffset fallback
  const tzParts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'shortOffset',
  }).formatToParts(utcDate);
  const tzName = tzParts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+0';
  const m = /GMT([+-]\d{1,2})(?::(\d{2}))?/.exec(tzName);
  let offsetMin = 0;
  if (m) {
    const h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    offsetMin = h * 60 + (h < 0 ? -min : min);
  }
  return { hour, offsetMin };
}

function formatWibOpen(localOpenHour: number, offsetMin: number): string {
  // WIB is always UTC+7 (420 minutes)
  const wibMinutes = (((localOpenHour * 60 - offsetMin + 420) % 1440) + 1440) % 1440;
  const hh = Math.floor(wibMinutes / 60);
  const mm = wibMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Automatically detects the Forex/Gold trading session from a WIB (UTC+7) date & time,
 * accounting for Daylight Saving Time (BST/GMT in London, EDT/EST in New York).
 */
export function detectTradingSession(dateIso: string, timeHM: string): DetectedSessionInfo {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : getTodayIso();
  const safeTime = /^\d{2}:\d{2}/.test(timeHM) ? timeHM.slice(0, 5) : getNowTimeHM();
  const instant = new Date(`${safeDate}T${safeTime}:00+07:00`);

  if (Number.isNaN(instant.getTime())) {
    return {
      session: 'London',
      londonDst: false,
      nyDst: false,
      londonOpenWib: '15:00',
      nyOpenWib: '20:00',
      overlap: null,
      statusLabel: 'Standar · London 15:00 · NY 20:00 WIB',
    };
  }

  const tokyo = getLocalHourAndOffsetMinutes(instant, 'Asia/Tokyo');
  const london = getLocalHourAndOffsetMinutes(instant, 'Europe/London');
  const ny = getLocalHourAndOffsetMinutes(instant, 'America/New_York');

  const londonDst = london.offsetMin === 60; // BST (UTC+1) vs GMT (UTC+0)
  const nyDst = ny.offsetMin === -240; // EDT (UTC-4) vs EST (UTC-5)

  const londonOpenWib = formatWibOpen(8, london.offsetMin); // 14:00 DST / 15:00 Std
  const nyOpenWib = formatWibOpen(8, ny.offsetMin); // 19:00 DST / 20:00 Std

  const inAsia = tokyo.hour >= 9 && tokyo.hour < 18; // 07:00–16:00 WIB
  const inLondon = london.hour >= 8 && london.hour < 17; // 14:00–23:00 or 15:00–00:00 WIB
  const inNy = ny.hour >= 8 && ny.hour < 17; // 19:00–04:00 or 20:00–05:00 WIB

  let session: Session = 'Asia';
  if (inNy) session = 'New York';
  else if (inLondon) session = 'London';
  else session = 'Asia';

  let overlap: string | null = null;
  if (inLondon && inNy) overlap = 'London · New York';
  else if (inAsia && inLondon) overlap = 'Asia · London';

  const modeLabel = londonDst && nyDst
    ? 'DST'
    : !londonDst && !nyDst
      ? 'Standar'
      : 'Transisi DST';

  const statusLabel = `${modeLabel} · London ${londonOpenWib} · NY ${nyOpenWib} WIB`;

  return {
    session,
    londonDst,
    nyDst,
    londonOpenWib,
    nyOpenWib,
    overlap,
    statusLabel,
  };
}

export function valColor(val: number): string {
  if (val > 0.001) return 'text-win';
  if (val < -0.001) return 'text-lose';
  return 'text-secondary';
}

export function computeTradeMetrics(t: Trade): TradeMetrics {
  const isWin = t.status === 'Win';
  const risk = Math.abs(Number(t.risk) || 0);

  if (t.mode === 'price') {
    const entry = Number(t.entry);
    const sl = Number(t.sl);
    const tp = Number(t.tp);
    const hasEntry = t.entry !== '' && t.entry !== undefined;
    const hasSl = t.sl !== '' && t.sl !== undefined;
    const hasTp = t.tp !== '' && t.tp !== undefined;
    const valid =
      hasEntry &&
      hasSl &&
      hasTp &&
      !Number.isNaN(entry) &&
      !Number.isNaN(sl) &&
      !Number.isNaN(tp) &&
      entry !== sl;
    const slDist = valid ? Math.abs(entry - sl) : null;
    const tpDist = valid ? Math.abs(tp - entry) : null;
    const rr = valid && slDist !== null && slDist > 0 && tpDist !== null ? tpDist / slDist : null;
    const exitPrice = valid ? (isWin ? tp : sl) : null;
    const pnl = isWin ? (rr !== null ? risk * rr : 0) : -risk;
    const realizedR = isWin ? (rr !== null ? rr : 0) : -1;
    return { slDist, tpDist, rr, exitPrice, pnl, realizedR };
  }

  const hasRR =
    t.manualRR !== '' &&
    t.manualRR !== null &&
    t.manualRR !== undefined &&
    !Number.isNaN(Number(t.manualRR));
  const hasPnl =
    t.manualPnl !== '' &&
    t.manualPnl !== null &&
    t.manualPnl !== undefined &&
    !Number.isNaN(Number(t.manualPnl));
  const absPnl = hasPnl ? Math.abs(Number(t.manualPnl)) : null;

  let rr = hasRR ? Math.abs(Number(t.manualRR)) : null;
  if (rr === null && absPnl !== null && risk > 0) rr = absPnl / risk;

  const pnl = isWin
    ? absPnl !== null
      ? absPnl
      : rr !== null
        ? risk * rr
        : 0
    : absPnl !== null
      ? -absPnl
      : -risk;

  let realizedR: number | null = null;
  if (isWin) {
    realizedR = hasRR ? Math.abs(Number(t.manualRR)) : risk > 0 ? pnl / risk : null;
  } else {
    realizedR = risk > 0 && pnl !== 0 ? pnl / risk : -1;
  }

  return { slDist: null, tpDist: null, rr, exitPrice: null, pnl, realizedR };
}

export function calcStats(trades: Trade[]): TradeStats {
  const n = trades.length;
  let wins = 0;
  let losses = 0;
  let totalUsd = 0;
  let totalR = 0;
  let rCount = 0;
  let rrSum = 0;
  let rrCount = 0;
  let grossWin = 0;
  let grossLoss = 0;

  const chronological = [...trades].sort((a, b) =>
    `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`)
  );
  let curW = 0;
  let curL = 0;
  let maxW = 0;
  let maxL = 0;
  let equityUsd = 0;
  let peakUsd = 0;
  let maxDdUsd = 0;
  let equityR = 0;
  let peakR = 0;
  let maxDdR = 0;

  for (const t of chronological) {
    const m = computeTradeMetrics(t);
    if (t.status === 'Win') {
      wins++;
      curW++;
      curL = 0;
      if (curW > maxW) maxW = curW;
    } else {
      losses++;
      curL++;
      curW = 0;
      if (curL > maxL) maxL = curL;
    }
    totalUsd += m.pnl;
    equityUsd += m.pnl;
    if (equityUsd > peakUsd) peakUsd = equityUsd;
    const ddUsd = peakUsd - equityUsd;
    if (ddUsd > maxDdUsd) maxDdUsd = ddUsd;

    if (m.pnl > 0) grossWin += m.pnl;
    else if (m.pnl < 0) grossLoss += Math.abs(m.pnl);

    if (m.realizedR !== null && !Number.isNaN(m.realizedR)) {
      totalR += m.realizedR;
      rCount++;
      equityR += m.realizedR;
      if (equityR > peakR) peakR = equityR;
      const ddR = peakR - equityR;
      if (ddR > maxDdR) maxDdR = ddR;
    }
    if (m.rr !== null && !Number.isNaN(m.rr)) {
      rrSum += m.rr;
      rrCount++;
    }
  }

  const winrate = n > 0 ? (wins / n) * 100 : 0;
  const avgRR = rrCount > 0 ? rrSum / rrCount : null;
  const expUsd = n > 0 ? totalUsd / n : 0;
  const expR = rCount > 0 ? totalR / rCount : 0;
  const pf = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;

  return { n, wins, losses, winrate, totalUsd, totalR, avgRR, expUsd, expR, pf, maxW, maxL, maxDdUsd, maxDdR };
}

export function evaluateRule(rule: Rule, trade: Trade): boolean {
  if (rule.type === 'checklist') {
    return Boolean(trade.rules && trade.rules[rule.id] === true);
  }
  const m = computeTradeMetrics(trade);
  const op = rule.operator;
  const target = String(rule.value || '').trim();

  if (rule.param === 'rr') {
    if (m.rr === null) return false;
    const num = parseFloat(target);
    if (Number.isNaN(num)) return false;
    if (op === '>=') return m.rr >= num;
    if (op === '<=') return m.rr <= num;
    if (op === '>') return m.rr > num;
    if (op === '<') return m.rr < num;
    return false;
  }
  if (rule.param === 'risk') {
    const rk = Number(trade.risk) || 0;
    const num = parseFloat(target);
    if (Number.isNaN(num)) return false;
    if (op === '>=') return rk >= num;
    if (op === '<=') return rk <= num;
    if (op === '>') return rk > num;
    if (op === '<') return rk < num;
    return false;
  }
  if (rule.param === 'instrument') {
    const v = String(trade.instrument || '').toUpperCase();
    const t = target.toUpperCase();
    return op === '=' ? v === t : v !== t;
  }
  if (rule.param === 'timeframe') {
    const tf: Timeframe = trade.timeframe || 'H1';
    const wTrade = TF_WEIGHT[tf] || 3;
    const wTarget = TF_WEIGHT[target as Timeframe] || 3;
    if (op === '=') return tf === target;
    if (op === '!=') return tf !== target;
    if (op === '>=') return wTrade >= wTarget;
    if (op === '<=') return wTrade <= wTarget;
    return false;
  }
  if (rule.param === 'session') return op === '=' ? trade.session === target : trade.session !== target;
  if (rule.param === 'direction') return op === '=' ? trade.direction === target : trade.direction !== target;
  if (rule.param === 'mode') {
    const label = trade.mode === 'price' ? 'Harga Entry/SL/TP' : 'RR Manual';
    return op === '=' ? label === target : label !== target;
  }
  if (rule.param === 'proof') {
    const hasImg = Array.isArray(trade.images) && trade.images.length > 0;
    const wantHas = target === 'Ada bukti';
    return op === '=' ? hasImg === wantHas : hasImg !== wantHas;
  }
  if (rule.param === 'day') {
    const dName = getDayName(trade.date);
    return op === '=' ? dName === target : dName !== target;
  }
  return false;
}

export function nextRuleCode(rules: Rule[]): string {
  let maxNum = 0;
  for (const r of rules) {
    const m = /^R-(\d+)$/.exec(r.id);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  return `R-${String(maxNum + 1).padStart(2, '0')}`;
}

export function nextPresetCode(presets: RulePreset[]): string {
  let maxNum = 0;
  for (const p of presets) {
    const m = /^P-(\d+)$/.exec(p.id);
    if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
  }
  return `P-${String(maxNum + 1).padStart(2, '0')}`;
}
