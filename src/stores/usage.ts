import { create } from 'zustand';
import type { UsageData, QuotaMeter, ConnectionStatus } from '../types';

interface UsageStore {
  meters: QuotaMeter[];
  status: ConnectionStatus;
  lastUpdated: Date | null;
  error: string | null;
  setUsageData: (data: UsageData) => void;
  setError: (error: string) => void;
  setStatus: (status: ConnectionStatus) => void;
}

function parseUsageData(data: UsageData): QuotaMeter[] {
  const meters: QuotaMeter[] = [];
  const windows: Array<{ key: keyof UsageData; id: string; label: string }> = [
    { key: 'five_hour', id: 'five_hour', label: '5-Hour Window' },
    { key: 'seven_day', id: 'seven_day', label: '7-Day Window' },
    { key: 'seven_day_opus', id: 'seven_day_opus', label: '7-Day Opus' },
    { key: 'seven_day_sonnet', id: 'seven_day_sonnet', label: '7-Day Sonnet' },
  ];

  for (const w of windows) {
    const window = data[w.key] as { utilization: number | null; resets_at: string | null } | null;
    if (window?.utilization != null) {
      meters.push({
        id: w.id,
        label: w.label,
        utilization: window.utilization,
        resetsAt: window.resets_at ? new Date(window.resets_at) : new Date(),
        provider: 'claude',
      });
    }
  }
  return meters;
}

export const useUsageStore = create<UsageStore>((set) => ({
  meters: [],
  status: 'loading',
  lastUpdated: null,
  error: null,
  setUsageData: (data) => set({
    meters: parseUsageData(data),
    status: 'connected',
    lastUpdated: new Date(),
    error: null,
  }),
  setError: (error) => set({ error, status: 'error' }),
  setStatus: (status) => set({ status }),
}));
