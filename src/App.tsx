import { useState } from 'react';
import { useTauriEvents } from './hooks/useTauriEvents';
import { useUsageStore } from './stores/usage';
import { MeterBar } from './components/MeterBar';
import { Settings } from './components/Settings';
import { timeAgo } from './utils/time';

function StatusDot({ status }: { status: string }) {
  const color = status === 'connected' ? 'bg-green-400 shadow-green-400/50' :
                status === 'error' ? 'bg-yellow-400 shadow-yellow-400/50' :
                'bg-zinc-600';
  return <div className={`w-1.5 h-1.5 rounded-full ${color} shadow-sm`} />;
}

function App() {
  useTauriEvents();
  const { meters, status, lastUpdated, error } = useUsageStore();
  const [showSettings, setShowSettings] = useState(false);

  if (showSettings) {
    return <Settings onClose={() => setShowSettings(false)} />;
  }

  const statusText = status === 'connected'
    ? `Connected — updated ${lastUpdated ? timeAgo(lastUpdated) : 'never'}`
    : status === 'error'
    ? error || 'Connection error'
    : status === 'loading'
    ? 'Connecting...'
    : 'Disconnected';

  return (
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none overflow-y-auto">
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
          onClick={() => setShowSettings(true)}
          className="ml-auto text-zinc-600 hover:text-zinc-400 transition-colors text-sm"
        >
          &#9881;
        </button>
      </div>

      {meters.length === 0 && status === 'loading' && (
        <div className="text-center py-10 text-zinc-500 text-sm">Loading usage data...</div>
      )}
      {meters.length === 0 && status === 'error' && (
        <div className="text-center py-10 text-zinc-400 text-sm">
          <p className="mb-2">Could not fetch usage data</p>
          <p className="text-xs text-zinc-600">{error}</p>
        </div>
      )}
      {meters.map((meter) => (
        <MeterBar key={meter.id} meter={meter} />
      ))}

      <div className="flex items-center gap-1.5 mt-4 pt-3 border-t border-zinc-800">
        <StatusDot status={status} />
        <span className="text-[11px] text-zinc-600">{statusText}</span>
      </div>
    </div>
  );
}

export default App;
