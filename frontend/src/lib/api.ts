import { JournalData, Rule, RulePreset, Trade } from '../types';
import { API_BASE_URL } from './storage';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface PaginatedTradesResponse {
  trades: Trade[];
  pagination: PaginationMeta;
}

export interface TradesQueryParams {
  page?: number;
  limit?: number;
  kind?: 'live' | 'backtest' | 'all';
  month?: string;
  date?: string;
  instrument?: string;
  timeframe?: string;
  session?: string;
  status?: string;
  proof?: string;
  preset?: string;
  rule?: string;
  q?: string;
}

export interface AuthStatusResponse {
  initialized: boolean;
  unlocked: boolean;
  hint: string;
  idleMinutes: 0 | 5 | 15 | 30;
  requireOnReload: boolean;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg =
      json && typeof json === 'object' && 'error' in json
        ? String((json as { error: unknown }).error)
        : `Permintaan gagal (${res.status})`;
    throw new Error(msg);
  }
  return json as T;
}

export const api = {
  getAuthStatus: () => apiRequest<AuthStatusResponse>('/auth/status'),
  setupAuth: (password: string, hint: string) =>
    apiRequest<{ ok: boolean; hint: string; idleMinutes: 0 | 5 | 15 | 30; requireOnReload: boolean }>(
      '/auth/setup',
      { method: 'POST', body: JSON.stringify({ password, hint }) }
    ),
  login: (password: string) =>
    apiRequest<{ ok: boolean; hint: string; idleMinutes: 0 | 5 | 15 | 30; requireOnReload: boolean }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ password }) }
    ),
  logout: () => apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  changePassword: (oldPassword: string, newPassword: string, hint: string) =>
    apiRequest<{ ok: boolean; hint: string }>('/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ oldPassword, newPassword, hint }),
    }),
  updateAuthSettings: (idleMinutes: 0 | 5 | 15 | 30, requireOnReload: boolean) =>
    apiRequest<{ ok: boolean; idleMinutes: 0 | 5 | 15 | 30; requireOnReload: boolean }>(
      '/auth/settings',
      { method: 'PATCH', body: JSON.stringify({ idleMinutes, requireOnReload }) }
    ),
  resetVault: (answer: string) =>
    apiRequest<{ ok: boolean }>('/auth/reset-vault', {
      method: 'POST',
      body: JSON.stringify({ answer }),
    }),

  bootstrap: () => apiRequest<JournalData>('/bootstrap'),
  getMeta: () =>
    apiRequest<{
      pairs: string[];
      presets: RulePreset[];
      rules: Rule[];
      counts: { live: number; backtest: number; total: number };
    }>('/meta'),
  getTrades: (params: TradesQueryParams = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, String(v));
      }
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedTradesResponse>(`/trades${suffix}`);
  },

  addPair: (code: string) =>
    apiRequest<{ ok: boolean; code: string }>('/pairs', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  deletePair: (code: string) =>
    apiRequest<{ ok: boolean }>(`/pairs/${encodeURIComponent(code)}`, { method: 'DELETE' }),

  addPreset: (preset: Omit<RulePreset, 'id'>) =>
    apiRequest<RulePreset>('/presets', { method: 'POST', body: JSON.stringify(preset) }),
  updatePreset: (preset: RulePreset) =>
    apiRequest<{ ok: boolean }>(`/presets/${encodeURIComponent(preset.id)}`, {
      method: 'PUT',
      body: JSON.stringify(preset),
    }),
  deletePreset: (id: string) =>
    apiRequest<{ ok: boolean }>(`/presets/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  addRule: (rule: Omit<Rule, 'id' | 'filterActive'>) =>
    apiRequest<Rule>('/rules', { method: 'POST', body: JSON.stringify(rule) }),
  patchRule: (id: string, patch: Partial<Pick<Rule, 'filterActive' | 'name'>>) =>
    apiRequest<{ ok: boolean }>(`/rules/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  resetRuleFilters: () => apiRequest<{ ok: boolean }>('/rules/reset-filters', { method: 'POST' }),
  deleteRule: (id: string) =>
    apiRequest<{ ok: boolean }>(`/rules/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createTrade: (trade: Trade) =>
    apiRequest<{ ok: boolean; id: string; images?: Trade['images'] }>('/trades', {
      method: 'POST',
      body: JSON.stringify(trade),
    }),
  updateTrade: (trade: Trade) =>
    apiRequest<{ ok: boolean; id: string; images?: Trade['images'] }>(`/trades/${encodeURIComponent(trade.id)}`, {
      method: 'PUT',
      body: JSON.stringify(trade),
    }),
  flipTradeStatus: (id: string, status: 'Win' | 'Lose') =>
    apiRequest<{ ok: boolean; status: string }>(
      `/trades/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    ),
  toggleTradeRule: (tradeId: string, ruleId: string, isMet: boolean) =>
    apiRequest<{ ok: boolean; isMet: boolean }>(
      `/trades/${encodeURIComponent(tradeId)}/rules/${encodeURIComponent(ruleId)}`,
      { method: 'PATCH', body: JSON.stringify({ isMet }) }
    ),
  deleteTrade: (id: string) =>
    apiRequest<{ ok: boolean }>(`/trades/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
