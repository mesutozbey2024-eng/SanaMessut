import type { LearningProgress } from '@/lib/learningProgress';

interface LearningBatteryProps {
  progress: LearningProgress;
  label?: string;
  showCompletionCount?: boolean;
}

export default function LearningBattery({ progress, label = 'Öğrenme ilerlemesi', showCompletionCount = false }: LearningBatteryProps) {
  const learnedRatio = progress.total > 0 ? (progress.learned / progress.total) * 100 : 0;
  const reviewRatio = progress.total > 0 ? (progress.review / progress.total) * 100 : 0;
  const wrongRatio = progress.total > 0 ? (progress.wrong / progress.total) * 100 : 0;
  const wrongStart = learnedRatio + reviewRatio;

  return (
    <div className="flex w-full min-w-0 items-center gap-2">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.learned + progress.review + progress.wrong}
        className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200"
      >
        <div className="absolute inset-y-0 left-0 rounded-full bg-blue-600 transition-[width] duration-700 ease-out" style={{ width: `${learnedRatio}%` }} />
        <div className="absolute inset-y-0 rounded-full bg-amber-400 transition-[left,width] duration-700 ease-out" style={{ left: `${learnedRatio}%`, width: `${reviewRatio}%` }} />
        <div className="absolute inset-y-0 rounded-full bg-red-500 transition-[left,width] duration-700 ease-out" style={{ left: `${wrongStart}%`, width: `${wrongRatio}%` }} />
      </div>
      <p className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-slate-600">
        {showCompletionCount ? `${Math.round(progress.learned)}/${Math.round(progress.total)}` : Math.round(progress.total)}
      </p>
    </div>
  );
}
