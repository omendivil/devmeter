import type { ContextData } from '../types';
import { formatTokens } from '../utils/format';

function getBarColor(pct: number): string {
  if (pct >= 90) return 'from-red-500 to-red-400';
  if (pct >= 80) return 'from-amber-500 to-yellow-400';
  return 'from-teal-400 to-cyan-400';
}

function getTextColor(pct: number): string {
  if (pct >= 90) return 'text-red-400';
  if (pct >= 80) return 'text-amber-400';
  return 'text-teal-400';
}

export function ContextBar({ context, warningThreshold }: {
  context: ContextData;
  warningThreshold: number;
}) {
  const pct = context.used_percentage;
  const totalTokens = context.total_input_tokens + context.total_output_tokens;

  return (
    <div className="mb-4">
      {/* Bar */}
      <div className="relative w-full h-3 bg-white/20 dark:bg-zinc-800 rounded-full overflow-hidden">
        {/* Fill */}
        <div
          className={`h-full rounded-full bg-gradient-to-r ${getBarColor(pct)} transition-all duration-1000 ease-out
            shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)] dark:shadow-none`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        >
          {/* Glass shine for light mode */}
          <div className="absolute inset-0 rounded-full bg-gradient-to-b from-white/30 to-transparent h-1/2 dark:hidden" />
        </div>

        {/* Threshold line */}
        <div
          className="absolute top-0 bottom-0 w-px bg-zinc-500/60"
          style={{ left: `${warningThreshold}%` }}
        />
      </div>

      {/* Stats row */}
      <div className="flex justify-between mt-2">
        <span className="text-xs text-zinc-400">
          {formatTokens(totalTokens)} / {formatTokens(context.context_window_size)} tokens
        </span>
        <span className={`text-xs font-bold ${getTextColor(pct)}`}>
          {pct.toFixed(1)}%
        </span>
      </div>

      {/* Remaining */}
      <div className="flex justify-between mt-0.5">
        <span className="text-[10px] text-zinc-600">
          {context.remaining_percentage.toFixed(1)}% remaining
        </span>
        {context.model_name && (
          <span className="text-[10px] text-zinc-500">
            {context.model_name}
          </span>
        )}
      </div>
    </div>
  );
}
