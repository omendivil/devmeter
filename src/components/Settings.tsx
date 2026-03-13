import { useState, useEffect } from 'react';
import { Store } from '@tauri-apps/plugin-store';
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart';

interface SettingsData {
  pollingInterval: number;
  notifyAt80: boolean;
  notifyAt90: boolean;
  launchAtLogin: boolean;
}

const DEFAULTS: SettingsData = {
  pollingInterval: 5,
  notifyAt80: true,
  notifyAt90: true,
  launchAtLogin: false,
};

export function Settings({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<SettingsData>(DEFAULTS);
  const [store, setStore] = useState<Store | null>(null);

  useEffect(() => {
    (async () => {
      const s = await Store.load('settings.json');
      setStore(s);
      const saved = await s.get<SettingsData>('settings');
      if (saved) setSettings({ ...DEFAULTS, ...saved });
      const autostart = await isEnabled();
      setSettings((prev) => ({ ...prev, launchAtLogin: autostart }));
    })();
  }, []);

  const update = async (patch: Partial<SettingsData>) => {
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
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold text-white">Settings</h2>
        <button onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">Done</button>
      </div>

      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">Polling Interval</label>
        <select
          value={settings.pollingInterval}
          onChange={(e) => update({ pollingInterval: Number(e.target.value) })}
          className="bg-zinc-800 border border-zinc-700 rounded-md px-3 py-1.5 text-xs text-zinc-200 w-full"
        >
          <option value={5}>Every 5 minutes</option>
          <option value={10}>Every 10 minutes</option>
          <option value={15}>Every 15 minutes</option>
          <option value={30}>Every 30 minutes</option>
        </select>
      </div>

      <div className="mb-4">
        <label className="text-xs text-zinc-400 block mb-2">Notifications</label>
        <label className="flex items-center gap-2 mb-2 cursor-pointer">
          <input type="checkbox" checked={settings.notifyAt80} onChange={(e) => update({ notifyAt80: e.target.checked })} className="rounded border-zinc-600" />
          <span className="text-xs text-zinc-300">Alert at 80% usage</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={settings.notifyAt90} onChange={(e) => update({ notifyAt90: e.target.checked })} className="rounded border-zinc-600" />
          <span className="text-xs text-zinc-300">Alert at 90% usage</span>
        </label>
      </div>

      <div className="mb-4">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={settings.launchAtLogin} onChange={(e) => update({ launchAtLogin: e.target.checked })} className="rounded border-zinc-600" />
          <span className="text-xs text-zinc-300">Launch at login</span>
        </label>
      </div>

      <div className="mt-6 pt-4 border-t border-zinc-800">
        <p className="text-[10px] text-zinc-600 leading-relaxed">
          DevMeter is not affiliated with Anthropic. Uses unofficial API endpoints that may change without notice.
        </p>
      </div>
    </div>
  );
}
