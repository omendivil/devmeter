import { create } from 'zustand';
import type { ContextData, CompactEvent, ConnectionStatus } from '../types';

interface ContextStore {
  context: ContextData | null;
  status: ConnectionStatus;
  lastCompact: CompactEvent | null;
  sessionStart: Date | null;
  firedThresholds: Set<number>;

  setContext: (data: ContextData) => void;
  setCompactEvent: (event: CompactEvent) => void;
  setStatus: (status: ConnectionStatus) => void;
  resetSession: () => void;
}

export const useContextStore = create<ContextStore>((set) => ({
  context: null,
  status: 'idle',
  lastCompact: null,
  sessionStart: null,
  firedThresholds: new Set(),

  setContext: (data) => set((state) => ({
    context: data,
    status: 'connected',
    sessionStart: state.sessionStart ?? new Date(),
  })),

  setCompactEvent: (event) => set({
    lastCompact: event,
  }),

  setStatus: (status) => set({
    status,
    ...(status === 'idle' ? {
      sessionStart: null,
      firedThresholds: new Set(),
    } : {}),
  }),

  resetSession: () => set({
    context: null,
    status: 'idle',
    lastCompact: null,
    sessionStart: null,
    firedThresholds: new Set(),
  }),
}));
