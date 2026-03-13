export interface QuotaWindow {
  utilization: number | null;
  resets_at: string | null;
}

export interface UsageData {
  five_hour: QuotaWindow | null;
  seven_day: QuotaWindow | null;
  seven_day_opus: QuotaWindow | null;
  seven_day_sonnet: QuotaWindow | null;
  extra_usage: unknown;
}

export interface QuotaMeter {
  id: string;
  label: string;
  utilization: number;
  resetsAt: Date;
  provider: string;
}

export type ConnectionStatus = 'connected' | 'error' | 'loading' | 'disconnected';
