import { DEFAULT_INSTRUMENTS, JournalData, Rule, RulePreset, Trade } from '../types';

interface SlipOptions {
  instrument: string;
  direction: string;
  timeframe: string;
  status: 'Win' | 'Lose';
  date: string;
  session: string;
  entry: string;
  sl: string;
  tp: string;
  exit: string;
  pnl: string;
  ticket: string;
}

function createSampleSlip(opts: SlipOptions): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 460;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#121614';
    ctx.fillRect(0, 0, 760, 460);

    ctx.fillStyle = '#181D1A';
    ctx.strokeStyle = 'rgba(236,232,222,0.14)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(36, 36, 688, 388);
    ctx.strokeRect(36, 36, 688, 388);

    ctx.fillStyle = '#D68B3A';
    ctx.fillRect(36, 36, 688, 8);

    ctx.fillStyle = '#7C877F';
    ctx.font = '500 13px monospace';
    ctx.fillText('Slip konfirmasi eksekusi · Arsip Lembar', 64, 82);

    ctx.fillStyle = '#ECE8DE';
    ctx.font = '600 26px monospace';
    ctx.fillText(`${opts.instrument}  ${opts.direction}  [${opts.timeframe}]`, 64, 128);

    const isWin = opts.status === 'Win';
    ctx.fillStyle = isWin ? '#56B882' : '#E07468';
    ctx.font = '600 18px monospace';
    ctx.fillText(isWin ? 'Win · Kena TP' : 'Lose · Kena SL', 524, 126);

    ctx.strokeStyle = '#5E4E3B';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, 152);
    ctx.lineTo(696, 152);
    ctx.stroke();

    const rows: [string, string][] = [
      ['Tanggal & sesi', `${opts.date} · ${opts.session}`],
      ['Harga Entry', opts.entry],
      ['Stop Loss (SL)', opts.sl],
      ['Take Profit (TP)', opts.tp],
      ['Harga keluar', opts.exit],
      ['Hasil bersih', opts.pnl],
    ];

    rows.forEach((r, idx) => {
      const y = 196 + idx * 36;
      ctx.fillStyle = '#7C877F';
      ctx.font = '400 14px monospace';
      ctx.fillText(r[0], 64, y);
      ctx.fillStyle = idx === 5 ? (isWin ? '#56B882' : '#E07468') : '#ECE8DE';
      ctx.font = '500 15px monospace';
      ctx.fillText(r[1], 360, y);
    });

    ctx.fillStyle = '#7C877F';
    ctx.font = '400 12px monospace';
    ctx.fillText(`Tiket #${opts.ticket} · Bukti contoh tersimpan lokal`, 64, 404);

    return canvas.toDataURL('image/jpeg', 0.84);
  } catch {
    return null;
  }
}

export function createSeedData(): JournalData {
  const slip1 = createSampleSlip({
    instrument: 'XAUUSD',
    direction: 'Buy',
    timeframe: 'H4',
    status: 'Win',
    date: '15 Des 2026 14:10',
    session: 'London',
    entry: '2674.20',
    sl: '2667.80',
    tp: '2692.10',
    exit: '2692.10',
    pnl: '+$280 (+2.80R)',
    ticket: '884102',
  });
  const slip2 = createSampleSlip({
    instrument: 'EURUSD',
    direction: 'Sell',
    timeframe: 'm30',
    status: 'Lose',
    date: '08 Des 2026 15:25',
    session: 'London',
    entry: '1.08420',
    sl: '1.08560',
    tp: '1.08180',
    exit: '1.08560',
    pnl: '-$100 (-1.00R)',
    ticket: '881944',
  });

  const rules: Rule[] = [
    { id: 'R-01', presetId: 'P-01', name: 'Harga mengambil likuiditas sesi Asia', type: 'checklist', filterActive: false },
    { id: 'R-02', presetId: 'P-02', name: 'Konfirmasi struktur di M15', type: 'checklist', filterActive: false },
    { id: 'R-03', presetId: 'P-02', name: 'Tidak entry 15 menit sebelum berita merah', type: 'checklist', filterActive: false },
    { id: 'R-04', presetId: 'P-01', name: 'Rasio RR >= 1.50', type: 'auto', param: 'rr', operator: '>=', value: '1.50', filterActive: false },
    { id: 'R-05', presetId: 'P-01', name: 'Eksekusi di H1 ke atas (TF >= H1)', type: 'auto', param: 'timeframe', operator: '>=', value: 'H1', filterActive: false },
  ];

  const presets: RulePreset[] = [
    {
      id: 'P-01',
      name: 'London Sweep H1+',
      description: 'Setup utama sesi London di H1 ke atas dengan RR minimal 1.50',
      ruleIds: ['R-01', 'R-04', 'R-05'],
    },
    {
      id: 'P-02',
      name: 'Intraday NY Cepat',
      description: 'Eksekusi cepat sesi New York berbasis struktur M15 dan bebas berita merah',
      ruleIds: ['R-02', 'R-03'],
    },
  ];

  const trades: Trade[] = [
    // Jurnal harian (live)
    { id: 'tr-01', kind: 'live', date: '2026-12-01', time: '14:15', instrument: 'XAUUSD', timeframe: 'H4', session: 'London', direction: 'Buy', mode: 'price', entry: 2648.50, sl: 2641.00, tp: 2666.50, risk: 100, status: 'Win', presetIds: ['P-01'], rules: { 'R-01': true, 'R-04': true, 'R-05': true }, images: [], notes: 'Sweep low Asia bersih, target di high sesi sebelumnya' },
    { id: 'tr-02', kind: 'live', date: '2026-12-02', time: '20:30', instrument: 'NAS100', timeframe: 'H1', session: 'New York', direction: 'Buy', mode: 'price', entry: 21380.5, sl: 21330.5, tp: 21495.5, risk: 100, status: 'Win', presetIds: ['P-01', 'P-02'], rules: { 'R-01': true, 'R-02': true, 'R-03': true }, images: [], notes: 'Pullback pembukaan New York ke zona diskon' },
    { id: 'tr-03', kind: 'live', date: '2026-12-03', time: '14:40', instrument: 'GBPUSD', timeframe: 'D', session: 'London', direction: 'Sell', mode: 'price', entry: 1.27450, sl: 1.27610, tp: 1.27110, risk: 100, status: 'Win', presetIds: ['P-01'], rules: { 'R-01': true }, images: [], notes: 'Penolakan bersih di area supply H4' },
    { id: 'tr-04', kind: 'live', date: '2026-12-04', time: '09:45', instrument: 'USDJPY', timeframe: 'm15', session: 'Asia', direction: 'Sell', mode: 'price', entry: 151.420, sl: 151.720, tp: 151.060, risk: 100, status: 'Lose', presetIds: ['P-02'], rules: { 'R-02': false, 'R-03': true }, images: [], notes: 'Range Asia sempit, struktur belum patah' },
    { id: 'tr-06', kind: 'live', date: '2026-12-08', time: '15:25', instrument: 'EURUSD', timeframe: 'm30', session: 'London', direction: 'Sell', mode: 'price', entry: 1.08420, sl: 1.08560, tp: 1.08180, risk: 100, status: 'Lose', presetIds: ['P-02'], rules: { 'R-02': true, 'R-03': true }, images: slip2 ? [{ id: 'seed-img-2', dataUrl: slip2, caption: 'Slip eksekusi broker', sizeKb: 42 }] : [], notes: 'Stop loss tersentuh sebelum harga melanjutkan turun' },
    { id: 'tr-07', kind: 'live', date: '2026-12-09', time: '14:20', instrument: 'XAUUSD', timeframe: 'H1', session: 'London', direction: 'Buy', mode: 'price', entry: 2661.20, sl: 2654.80, tp: 2674.00, risk: 100, status: 'Win', presetIds: ['P-01'], rules: { 'R-01': true }, images: [], notes: 'Disiplin menunggu penutupan candle M15' },
    { id: 'tr-11', kind: 'live', date: '2026-12-12', time: '14:30', instrument: 'EURUSD', timeframe: 'H1', session: 'London', direction: 'Sell', mode: 'price', entry: 1.08510, sl: 1.08660, tp: 1.08210, risk: 120, status: 'Win', presetIds: ['P-01'], rules: { 'R-01': true }, images: [], notes: 'Tekanan jual konsisten sepanjang sesi London' },
    { id: 'tr-13', kind: 'live', date: '2026-12-15', time: '14:10', instrument: 'XAUUSD', timeframe: 'H4', session: 'London', direction: 'Buy', mode: 'price', entry: 2674.20, sl: 2667.80, tp: 2692.10, risk: 100, status: 'Win', presetIds: ['P-01'], rules: { 'R-01': true }, images: slip1 ? [{ id: 'seed-img-1', dataUrl: slip1, caption: 'Slip eksekusi broker', sizeKb: 44 }] : [], notes: 'Sweep low sesi Asia lalu ekspansi kuat di London' },
    { id: 'tr-14', kind: 'live', date: '2026-12-15', time: '20:35', instrument: 'NAS100', timeframe: 'D', session: 'New York', direction: 'Buy', mode: 'price', entry: 21545.0, sl: 21495.0, tp: 21635.0, risk: 100, status: 'Win', presetIds: ['P-01', 'P-02'], rules: { 'R-01': true, 'R-02': true, 'R-03': true }, images: [], notes: 'Kelanjutan tren indeks dengan risiko terukur' },
    // Data uji coba Backtest (terpisah dari saldo & kalender harian)
    { id: 'tr-05', kind: 'backtest', date: '2026-12-05', time: '21:10', instrument: 'BTCUSD', timeframe: 'W', session: 'New York', direction: 'Buy', mode: 'manual', manualRR: 1.80, manualPnl: 180, risk: 100, status: 'Win', presetIds: ['P-01', 'P-02'], rules: { 'R-01': true, 'R-02': true, 'R-03': true }, images: [], notes: 'Sampel replay breakout akhir pekan' },
    { id: 'tr-08', kind: 'backtest', date: '2026-12-10', time: '20:40', instrument: 'NAS100', timeframe: 'm15', session: 'New York', direction: 'Sell', mode: 'price', entry: 21490.0, sl: 21540.0, tp: 21420.0, risk: 100, status: 'Lose', presetIds: ['P-02'], rules: { 'R-02': true, 'R-03': false }, images: [], notes: 'Uji skenario volatilitas rilis berita' },
    { id: 'tr-09', kind: 'backtest', date: '2026-12-11', time: '14:50', instrument: 'GBPUSD', timeframe: 'H4', session: 'London', direction: 'Buy', mode: 'price', entry: 1.26980, sl: 1.26830, tp: 1.27310, risk: 100, status: 'Win', presetIds: ['P-01'], rules: { 'R-01': true }, images: [], notes: 'Replay setup London Sweep H4' },
    { id: 'tr-10', kind: 'backtest', date: '2026-12-11', time: '21:15', instrument: 'BTCUSD', timeframe: 'm30', session: 'New York', direction: 'Sell', mode: 'manual', manualRR: '', manualPnl: 135, risk: 100, status: 'Win', presetIds: ['P-02'], rules: { 'R-02': true, 'R-03': true }, images: [], notes: 'Uji tutup manual di area likuiditas' },
    { id: 'tr-12', kind: 'backtest', date: '2026-12-14', time: '20:20', instrument: 'USDJPY', timeframe: 'm15', session: 'New York', direction: 'Buy', mode: 'price', entry: 152.100, sl: 151.780, tp: 152.520, risk: 100, status: 'Lose', presetIds: ['P-02'], rules: { 'R-02': false, 'R-03': true }, images: [], notes: 'Uji entry dini sebelum konfirmasi M15' },
  ];

  return { rules, presets, pairs: [...DEFAULT_INSTRUMENTS], trades };
}
