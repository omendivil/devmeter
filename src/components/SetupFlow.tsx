import { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Store } from '@tauri-apps/plugin-store';

type SetupStep = 'detecting' | 'not-installed' | 'conflict' | 'choose-mode' | 'done';

export function SetupFlow({ onComplete }: { onComplete: () => void }) {
  const [step, setStep] = useState<SetupStep>('detecting');
  const [conflictInfo, setConflictInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const installed = await invoke<boolean>('detect_claude_code');
      if (!installed) {
        setStep('not-installed');
        return;
      }
      const existing = await invoke<string | null>('check_statusline_conflict');
      if (existing) {
        setConflictInfo(existing);
        setStep('conflict');
      } else {
        setStep('choose-mode');
      }
    })();
  }, []);

  const runSetup = async (mode: 'real-time' | 'basic') => {
    try {
      const setupMode = mode === 'real-time' ? 'RealTime' : 'Basic';
      await invoke('run_setup', { mode: setupMode });
      const store = await Store.load('settings.json');
      const saved = await store.get<Record<string, unknown>>('settings') ?? {};
      await store.set('settings', { ...saved, setupMode: mode, hasSeenInfoSections: false });
      await store.save();
      setStep('done');
    } catch (e) {
      setError(String(e));
    }
  };

  if (step === 'detecting') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none flex items-center justify-center">
        <span className="text-sm text-zinc-400">Detecting Claude Code...</span>
      </div>
    );
  }

  if (step === 'not-installed') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none">
        <h2 className="text-sm font-semibold text-white mb-3">Claude Code Not Found</h2>
        <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
          DevMeter requires Claude Code to be installed. It monitors your context window usage
          during Claude Code sessions.
        </p>
        <a
          href="https://docs.anthropic.com/en/docs/claude-code"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-teal-400 hover:text-teal-300 underline"
        >
          Install Claude Code
        </a>
      </div>
    );
  }

  if (step === 'conflict') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none">
        <h2 className="text-sm font-semibold text-white mb-3">Existing StatusLine Detected</h2>
        <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
          Your Claude Code settings already have a statusLine configured. DevMeter won't overwrite it.
        </p>
        <div className="bg-zinc-800 rounded-md p-3 mb-4">
          <code className="text-[10px] text-zinc-500 break-all">{conflictInfo}</code>
        </div>
        <div className="space-y-2">
          <button
            onClick={() => runSetup('basic')}
            className="w-full bg-teal-500/20 text-teal-400 hover:bg-teal-500/30 rounded-md px-3 py-2 text-xs transition-colors"
          >
            Use Basic Mode (hooks only)
          </button>
          <button
            onClick={() => setStep('choose-mode')}
            className="w-full text-zinc-500 hover:text-zinc-300 text-xs transition-colors py-1"
          >
            Override and use Real-Time anyway
          </button>
        </div>
      </div>
    );
  }

  if (step === 'done') {
    return (
      <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none flex flex-col items-center justify-center">
        <div className="w-10 h-10 rounded-full bg-teal-500/20 flex items-center justify-center mb-3">
          <span className="text-teal-400 text-lg">&#10003;</span>
        </div>
        <h2 className="text-sm font-semibold text-white mb-2">DevMeter is set up</h2>
        <p className="text-xs text-zinc-400 text-center mb-4">
          Start a Claude Code session and you'll see your context usage appear.
        </p>
        <button
          onClick={onComplete}
          className="bg-teal-500/20 text-teal-400 hover:bg-teal-500/30 rounded-md px-4 py-2 text-xs transition-colors"
        >
          Done
        </button>
      </div>
    );
  }

  // choose-mode
  return (
    <div className="bg-zinc-900 text-zinc-100 p-5 h-screen font-sans select-none">
      <h2 className="text-sm font-semibold text-white mb-3">Set Up DevMeter</h2>
      <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
        DevMeter can track your context usage in real-time by adding a small config entry to your
        Claude Code settings. This writes a lightweight JSON file after each message — no data
        leaves your machine.
      </p>

      {error && (
        <p className="text-xs text-red-400 mb-3">{error}</p>
      )}

      <div className="space-y-3">
        <button
          onClick={() => runSetup('real-time')}
          className="w-full bg-teal-500/20 hover:bg-teal-500/30 rounded-lg p-3 text-left transition-colors"
        >
          <div className="text-xs font-medium text-teal-400 mb-1">Enable Real-Time Tracking</div>
          <div className="text-[10px] text-zinc-500">
            Adds a statusLine config + hooks. Updates every message. Full context data.
          </div>
        </button>

        <button
          onClick={() => runSetup('basic')}
          className="w-full bg-zinc-800 hover:bg-zinc-700 rounded-lg p-3 text-left transition-colors"
        >
          <div className="text-xs font-medium text-zinc-300 mb-1">Basic Mode</div>
          <div className="text-[10px] text-zinc-500">
            Hooks only. Alerts when context compresses, but no real-time meter.
          </div>
        </button>
      </div>
    </div>
  );
}
