import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { useUsageStore } from '../stores/usage';
import type { UsageData } from '../types';

export function useTauriEvents() {
  const { setUsageData, setError } = useUsageStore();

  useEffect(() => {
    const unlistenUpdate = listen<UsageData>('usage-update', (event) => {
      setUsageData(event.payload);
    });
    const unlistenError = listen<string>('usage-error', (event) => {
      setError(event.payload);
    });

    return () => {
      unlistenUpdate.then((fn) => fn());
      unlistenError.then((fn) => fn());
    };
  }, [setUsageData, setError]);
}
