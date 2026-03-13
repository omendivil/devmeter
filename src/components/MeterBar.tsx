import { useEffect, useState } from 'react';
import type { QuotaMeter } from '../types';
import { formatTimeUntil } from '../utils/time';

function getColor(utilization: number): string {
  if (utilization >= 90) return 'from-red-500 to-red-400';
  if (utilization >= 70) return 'from-amber-500 to-yellow-400';
  return 'from-teal-400 to-cyan-400';
}

function getTextColor(utilization: number): string {
  if (utilization >= 90) return 'text-red-400';
  if (utilization >= 70) return 'text-amber-400';
  return 'text-teal-400';
}

export function MeterBar({ meter }: { meter: QuotaMeter }) {
  const [timeUntil, setTimeUntil] = useState(() => formatTimeUntil(meter.resetsAt));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeUntil(formatTimeUntil(meter.resetsAt));
    }, 30_000);
    return () => clearInterval(timer);
  }, [meter.resetsAt]);

  const remaining = Math.max(0, 100 - meter.utilization);

  return (
    <div className="mb-4">
      <div className="flex justify-between mb-1.5">
        <span className="text-xs font-medium text-zinc-300">{meter.label}</span>
        <span className={`text-xs font-bold ${getTextColor(meter.utilization)}`}>
          {meter.utilization.toFixed(0)}%
        </span>
      </div>
      <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${getColor(meter.utilization)} transition-all duration-1000 ease-out`}
          style={{ width: `${meter.utilization}%` }}
        />
      </div>
      <div className="flex justify-between mt-1">
        <span className="text-[10px] text-zinc-600">{remaining.toFixed(0)}% remaining</span>
        <span className="text-[10px] text-zinc-500">{timeUntil}</span>
      </div>
    </div>
  );
}
