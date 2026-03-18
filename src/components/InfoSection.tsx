import { useState } from 'react';

interface InfoItem {
  question: string;
  answer: string;
}

const INFO_ITEMS: InfoItem[] = [
  {
    question: 'What is context?',
    answer: 'Claude reads your entire conversation each time it responds. The context window is how much it can hold at once. Opus has a 1M token limit (~750k words).',
  },
  {
    question: 'What happens at 80%?',
    answer: "This is DevMeter's warning threshold. After this point, auto-compact can trigger at any time, compressing your conversation into a summary. Specific details, nuances, and in-progress decisions may be lost.",
  },
  {
    question: 'What should I do?',
    answer: 'Before context compresses, save important decisions: ask Claude to write them to CLAUDE.md, commit your work, or use /memory to persist key context.',
  },
  {
    question: 'What is auto-compact?',
    answer: "When the context window fills up, Claude Code automatically summarizes the conversation to free space. Your CLAUDE.md files are re-read fresh, but anything only discussed in conversation may be simplified or lost.",
  },
];

export function InfoSections({ defaultExpanded }: { defaultExpanded: boolean }) {
  const [expanded, setExpanded] = useState<Set<number>>(
    () => defaultExpanded ? new Set(INFO_ITEMS.map((_, i) => i)) : new Set()
  );

  const toggle = (index: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  return (
    <div className="mt-3 pt-3 border-t border-zinc-800">
      {INFO_ITEMS.map((item, i) => (
        <button
          key={i}
          onClick={() => toggle(i)}
          className="w-full text-left mb-1.5 group"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-zinc-600 group-hover:text-zinc-400 transition-colors">
              {expanded.has(i) ? '(-)' : '(?)'}
            </span>
            <span className="text-[11px] text-zinc-500 group-hover:text-zinc-300 transition-colors">
              {item.question}
            </span>
          </div>
          {expanded.has(i) && (
            <p className="text-[10px] text-zinc-600 leading-relaxed mt-1 ml-4">
              {item.answer}
            </p>
          )}
        </button>
      ))}
    </div>
  );
}
