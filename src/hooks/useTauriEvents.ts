import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { isPermissionGranted, sendNotification } from '@tauri-apps/plugin-notification';
import { Store } from '@tauri-apps/plugin-store';
import { useContextStore } from '../stores/context';
import type { ContextData, CompactEvent, AppSettings } from '../types';

const DEFAULT_SETTINGS: AppSettings = {
  displayMode: 'percentage',
  warningThreshold: 80,
  criticalThreshold: 90,
  notificationsEnabled: true,
  compactNotificationEnabled: true,
  launchAtLogin: false,
  setupMode: 'none',
  hasSeenInfoSections: false,
};

async function getSettings(): Promise<AppSettings> {
  const store = await Store.load('settings.json');
  const saved = await store.get<AppSettings>('settings');
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function useTauriEvents() {
  const { setContext, setCompactEvent, setStatus } = useContextStore();

  useEffect(() => {
    const unlisteners: Array<Promise<() => void>> = [];

    unlisteners.push(
      listen<ContextData>('context-update', async (event) => {
        setContext(event.payload);

        const settings = await getSettings();
        if (!settings.notificationsEnabled) return;

        const pct = event.payload.used_percentage;
        const granted = await isPermissionGranted();
        if (!granted) return;

        // Read firedThresholds from current store state to avoid stale closure
        const { firedThresholds } = useContextStore.getState();

        if (pct >= settings.criticalThreshold && !firedThresholds.has(settings.criticalThreshold)) {
          sendNotification({
            title: 'DevMeter — Context Critical',
            body: `Context at ${Math.round(pct)}% — auto-compact imminent. Wrap up current work now.`,
          });
          firedThresholds.add(settings.criticalThreshold);
        } else if (pct >= settings.warningThreshold && !firedThresholds.has(settings.warningThreshold)) {
          sendNotification({
            title: 'DevMeter — Context Warning',
            body: `Context at ${Math.round(pct)}% — consider saving important decisions to CLAUDE.md or memory before auto-compact.`,
          });
          firedThresholds.add(settings.warningThreshold);
        }
      })
    );

    unlisteners.push(
      listen<CompactEvent>('compact-event', async (event) => {
        setCompactEvent(event.payload);

        const settings = await getSettings();
        if (!settings.compactNotificationEnabled) return;

        const granted = await isPermissionGranted();
        if (!granted) return;

        sendNotification({
          title: 'DevMeter — Context Compressed',
          body: 'Context was compressed. Previous conversation details may be summarized.',
        });
      })
    );

    unlisteners.push(
      listen<string>('watcher-status', (event) => {
        if (event.payload === 'idle') {
          setStatus('idle');
        }
      })
    );

    return () => {
      unlisteners.forEach((p) => p.then((fn) => fn()));
    };
  }, [setContext, setCompactEvent, setStatus]);
}
