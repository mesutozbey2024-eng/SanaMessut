import { useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import LearningBattery from '@/components/LearningBattery';
import { useBackLayer } from '@/hooks/useBackLayer';
import type { SentenceGameSetupConfig } from '@/hooks/useSentenceGameSettings';
import {
  SENTENCE_LEARNING_STATUS_OPTIONS,
  SENTENCE_ORDER_OPTIONS,
  getSentenceProgress,
  type Sentence,
  type SentenceLearningStatus,
  type SentenceList,
  type SentenceOrder,
} from '@/lib/sentences';

interface SentenceGameFilterFieldsProps {
  config: SentenceGameSetupConfig;
  onChange: (config: SentenceGameSetupConfig) => void;
  sentenceLists: SentenceList[];
  sentences: Sentence[];
}

function FilterAccordion({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-3 bg-sky-100/70 px-4 py-4 text-left text-sm font-bold text-slate-900 transition hover:bg-sky-100"
      >
        <span>{title}</span>
        <ChevronDown className={`h-5 w-5 shrink-0 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && <div className="space-y-3 border-t border-slate-100 p-4">{children}</div>}
    </section>
  );
}

function SelectionButton({
  selected,
  label,
  description,
  onClick,
  children,
}: {
  selected: boolean;
  label: string;
  description?: string;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`w-full rounded-xl border p-3 text-left transition ${
        selected
          ? 'border-blue-600 bg-blue-50 text-blue-950 shadow-sm'
          : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50'
      }`}
    >
      <span className="block font-semibold">{label}</span>
      {description && <span className="mt-1 block text-xs text-slate-600">{description}</span>}
      {children}
    </button>
  );
}

export default function SentenceGameFilterFields({ config, onChange, sentenceLists, sentences }: SentenceGameFilterFieldsProps) {
  const update = (patch: Partial<SentenceGameSetupConfig>) => onChange({ ...config, ...patch });

  const [listsOpen, setListsOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  useBackLayer(listsOpen || statusOpen || sortOpen, () => {
    if (listsOpen) setListsOpen(false);
    else if (statusOpen) setStatusOpen(false);
    else setSortOpen(false);
  });

  const toggleList = (value: string) => {
    const next = config.listIds.includes(value)
      ? config.listIds.filter((item) => item !== value)
      : [...config.listIds, value];
    update({ listIds: next });
  };

  const toggleStatus = (value: SentenceLearningStatus) => {
    const next = config.statuses.includes(value)
      ? config.statuses.filter((item) => item !== value)
      : [...config.statuses, value];
    if (next.length > 0) update({ statuses: next });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-2">
        <FilterAccordion title="Cümle Listeleri" open={listsOpen} onToggle={() => setListsOpen((open) => !open)}>
          <SelectionButton
            selected={config.listIds.length === 0}
            label="Tüm cümleler"
            description="Tüm listelerdeki cümleleri kullan"
            onClick={() => update({ listIds: [] })}
          >
            <span className="mt-2 block">
              <LearningBattery progress={getSentenceProgress(sentences)} />
            </span>
          </SelectionButton>
          {sentenceLists.map((list) => {
            const listSentences = sentences.filter((sentence) => sentence.list_id === list.id);
            return (
              <SelectionButton
                key={list.id}
                selected={config.listIds.includes(list.id)}
                label={list.name}
                onClick={() => toggleList(list.id)}
              >
                <span className="mt-2 block">
                  <LearningBattery progress={getSentenceProgress(listSentences)} />
                </span>
              </SelectionButton>
            );
          })}
        </FilterAccordion>

        <FilterAccordion title="Öğrenme durumu" open={statusOpen} onToggle={() => setStatusOpen((open) => !open)}>
          {SENTENCE_LEARNING_STATUS_OPTIONS.map((option) => (
            <SelectionButton
              key={option.value}
              selected={config.statuses.includes(option.value)}
              label={option.label}
              onClick={() => toggleStatus(option.value)}
            />
          ))}
        </FilterAccordion>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <button
          type="button"
          aria-expanded={sortOpen}
          onClick={() => setSortOpen((open) => !open)}
          className="flex w-full items-center justify-between gap-3 bg-sky-100/70 px-4 py-4 text-left text-sm font-bold text-slate-900 transition hover:bg-sky-100"
        >
          <span>Cümle sıralaması</span>
          <ChevronDown className={`h-5 w-5 shrink-0 transition ${sortOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {sortOpen && (
          <div className="space-y-2 border-t border-slate-100 p-4">
            {SENTENCE_ORDER_OPTIONS.map((option) => {
              const active = config.order === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ order: option.value as SentenceOrder })}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left text-sm font-semibold transition ${
                    active ? 'border-blue-600 bg-blue-50 text-blue-950' : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                  }`}
                >
                  {option.label}
                  {active && <Check className="h-4 w-4 text-blue-700" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
