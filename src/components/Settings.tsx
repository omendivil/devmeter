import { useState, useEffect } from 'react';
import { Store } from '@tauri-apps/plugin-store';
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart';
import type { AppSettings, DisplayMode } from '../types';

const DEFAULTS: AppSettings = {
  displayMode: 'percentage',
  warningThreshold: 80,
  criticalThreshold: 90,
  notificationsEnabled: true,
  compactNotificationEnabled: true,
  launchAtLogin: false,
  setupMode: 'none',
  hasSeenInfoSections: false,
};

export function Settings({ onClose, onRerunSetup }: {
  onClose: () => void;
  onRerunSetup: () => void;
}) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULTS);
  const [store, setStore] = useState<Store | null>(null);

  useEffect(() => {
    (async () => {
      const s = await Store.load('settings.json');
      setStore(s);
      const saved = await s.get<AppSettings>('settings');
      if (saved) setSettings({ ...DEFAULTS, ...saved });
      const autostart = await isEnabled();
      setSettings((prev) => ({ ...prev, launchAtLogin: autostart }));
    })();
  }, []);

  const update = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (store) {
      await store.set('settings', next);
      await store.save();
    }
    if ('launchAtLogin' in patch) {
      if (patch.launchAtLogin) { await enable(); } else { await disable(); }
    }
  };

  return (
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none overflow-y-auto">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold text-white">Settings</h2>
        <button onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
          Done
        </button>
      </div>

      {/* Display Mode */}
      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">Menu Bar Display</label>
        <select
          value={settings.displayMode}
          onChange={(e) => update({ displayMode: e.target.value as DisplayMode })}
          className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-1.5 text-xs text-zinc-200 w-full"
        >
          <option value="percentage">Percentage (42%)</option>
          <option value="bar">Mini Bar</option>
        </select>
      </div>

      {/* Thresholds */}
      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">
          Warning Threshold: {settings.warningThreshold}%
        </label>
        <input
          type="range"
          min={50}
          max={95}
          value={settings.warningThreshold}
          onChange={(e) => update({ warningThreshold: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">
          Critical Threshold: {settings.criticalThreshold}%
        </label>
        <input
          type="range"
          min={60}
          max={99}
          value={settings.criticalThreshold}
          onChange={(e) => update({ criticalThreshold: Number(e.target.value) })}
          className="w-full"
        />
      </div>

      {/* Notifications */}
      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">Notifications</label>
        <label className="flex items-center gap-2 mb-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.notificationsEnabled}
            onChange={(e) => update({ notificationsEnabled: e.target.checked })}
            className="rounded border-zinc-600"
          />
          <span className="text-xs text-zinc-300">Threshold alerts</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.compactNotificationEnabled}
            onChange={(e) => update({ compactNotificationEnabled: e.target.checked })}
            className="rounded border-zinc-600"
          />
          <span className="text-xs text-zinc-300">Auto-compact alerts</span>
        </label>
      </div>

      {/* Launch at login */}
      <div className="mb-4">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.launchAtLogin}
            onChange={(e) => update({ launchAtLogin: e.target.checked })}
            className="rounded border-zinc-600"
          />
          <span className="text-xs text-zinc-300">Launch at login</span>
        </label>
      </div>

      {/* Setup */}
      <div className="mt-4 pt-4 border-t border-zinc-800">
        <button
          onClick={onRerunSetup}
          className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          Re-run setup...
        </button>
        <p className="text-[10px] text-zinc-600 mt-2">
          Current mode: {settings.setupMode === 'real-time' ? 'Real-Time' : settings.setupMode === 'basic' ? 'Basic' : 'Not configured'}
        </p>
      </div>
    </div>
  );
}
