export interface ContextData {
  session_id: string | null;
  total_input_tokens: number;
  total_output_tokens: number;
  context_window_size: number;
  used_percentage: number;
  remaining_percentage: number;
  model_id: string | null;
  model_name: string | null;
  cost_usd: number | null;
  timestamp: string | null;
}

export interface CompactEvent {
  session_id: string | null;
  trigger: 'auto' | 'manual';
  timestamp: string;
}

export type ConnectionStatus = 'connected' | 'idle' | 'setup-required';

export type DisplayMode = 'percentage' | 'bar';

export interface AppSettings {
  displayMode: DisplayMode;
  warningThreshold: number;
  criticalThreshold: number;
  notificationsEnabled: boolean;
  compactNotificationEnabled: boolean;
  launchAtLogin: boolean;
  setupMode: 'real-time' | 'basic' | 'none';
  hasSeenInfoSections: boolean;
}
