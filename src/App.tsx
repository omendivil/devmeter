import { useState, useEffect } from 'react';
import { Store } from '@tauri-apps/plugin-store';
import { useTauriEvents } from './hooks/useTauriEvents';
import { useContextStore } from './stores/context';
import { ContextBar } from './components/ContextBar';
import { InfoSections } from './components/InfoSection';
import { SetupFlow } from './components/SetupFlow';
import { Settings } from './components/Settings';
import { timeAgo, formatDuration } from './utils/time';
import type { AppSettings } from './types';

function StatusDot({ status }: { status: string }) {
  const color = status === 'connected'
    ? 'bg-green-400 shadow-green-400/50'
    : 'bg-zinc-600';
  return <div className={`w-1.5 h-1.5 rounded-full ${color} shadow-sm`} />;
}

function App() {
  useTauriEvents();
  const { context, status, sessionStart, lastCompact } = useContextStore();
  const [view, setView] = useState<'main' | 'settings' | 'setup'>('main');
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    (async () => {
      const store = await Store.load('settings.json');
      const saved = await store.get<AppSettings>('settings');
      setSettings(saved ?? null);
      if (!saved || saved.setupMode === 'none') {
        setView('setup');
      }
    })();
  }, []);

  // Mark info sections as seen after first view
  useEffect(() => {
    if (settings && !settings.hasSeenInfoSections && view === 'main') {
      (async () => {
        const store = await Store.load('settings.json');
        await store.set('settings', { ...settings, hasSeenInfoSections: true });
        await store.save();
      })();
    }
  }, [settings, view]);

  if (view === 'setup') {
    return (
      <SetupFlow onComplete={async () => {
        const store = await Store.load('settings.json');
        const saved = await store.get<AppSettings>('settings');
        setSettings(saved ?? null);
        setView('main');
      }} />
    );
  }

  if (view === 'settings') {
    return (
      <Settings
        onClose={() => setView('main')}
        onRerunSetup={() => setView('setup')}
      />
    );
  }

  const statusText = status === 'connected'
    ? `Connected${context?.timestamp ? ` — updated ${timeAgo(new Date(context.timestamp))}` : ''}`
    : 'Waiting for Claude Code session...';

  const showInfoExpanded = settings ? !settings.hasSeenInfoSections : true;

  return (
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none overflow-y-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-cyan-500 flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <circle cx="9" cy="9" r="7" stroke="white" strokeWidth="2" opacity="0.9" fill="none" />
            <circle cx="9" cy="9" r="3" fill="white" opacity="0.7" />
          </svg>
        </div>
        <div>
          <div className="text-sm font-semibold text-white">DevMeter</div>
          <div className="text-[11px] text-zinc-500">Claude Code</div>
        </div>
        <button
          onClick={() => setView('settings')}
          className="ml-auto text-zinc-600 hover:text-zinc-400 transition-colors text-sm"
        >
          &#9881;
        </button>
      </div>

      {/* Context bar or idle state */}
      {context && status === 'connected' ? (
        <>
          <ContextBar
            context={context}
            warningThreshold={settings?.warningThreshold ?? 80}
          />

          {/* Session info */}
          <div className="flex justify-between text-[10px] text-zinc-500 mb-1">
            {context.model_name && <span>Model: {context.model_name}</span>}
            {sessionStart && <span>Session: {formatDuration(sessionStart)}</span>}
          </div>

          {lastCompact && (
            <div className="text-[10px] text-amber-500/70 mt-1">
              Last compact: {timeAgo(new Date(lastCompact.timestamp))} ({lastCompact.trigger})
            </div>
          )}
        </>
      ) : (
        <div className="text-center py-8 text-zinc-500 text-xs">
          <p>No active session</p>
          <p className="text-[10px] text-zinc-600 mt-1">
            Start a Claude Code session to see context usage
          </p>
        </div>
      )}

      {/* Info sections */}
      <InfoSections defaultExpanded={showInfoExpanded} />

      {/* Status bar */}
      <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-zinc-800">
        <StatusDot status={status} />
        <span className="text-[11px] text-zinc-600">{statusText}</span>
      </div>
    </div>
  );
}

export default App;
