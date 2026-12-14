import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useVoices } from '@/hooks/useSpeechSettings';
import { useBackLayer } from '@/hooks/useBackLayer';
import { speakWithPreferredEngine, stopPreferredSpeech } from '@/lib/speech';
import type { SentenceListeningSettings, SentenceListeningOrder } from '@/lib/sentenceListening';

interface SentenceListeningSettingsPanelProps {
  settings: SentenceListeningSettings;
  onChange: (settings: SentenceListeningSettings) => void;
}

const PAUSE_OPTIONS = [0, 1, 2, 3, 5];
const GAP_OPTIONS = [0, 1, 2, 3, 5];

const selectClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

function CollapsibleSection({ title, children }: { title: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  useBackLayer(isOpen, () => setIsOpen(false));
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 bg-sky-100/70 px-4 py-3 text-left transition hover:bg-sky-100/90"
      >
        <span className="text-sm font-semibold text-slate-800">{title}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-600 transition ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && <div className="space-y-4 border-t border-slate-100 px-4 py-4">{children}</div>}
    </div>
  );
}

function ModeSelector({ value, options, onChange }: {
  value: SentenceListeningOrder;
  options: { value: SentenceListeningOrder; label: string; description: string }[];
  onChange: (value: SentenceListeningOrder) => void;
}) {
  return (
    <div className="grid gap-2">
      {options.map((option) => (
        <label
          key={option.value}
          className={`cursor-pointer rounded-xl border p-3 transition ${
            value === option.value ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <input
            type="radio"
            name={`sentence-listening-${option.value}`}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          <span className="block font-semibold text-slate-900">{option.label}</span>
          <span className="block text-xs text-slate-600">{option.description}</span>
        </label>
      ))}
    </div>
  );
}

const FI_TR_OPTIONS: { value: SentenceListeningOrder; label: string; description: string }[] = [
  { value: 'fi_tr', label: 'Önce Fince, sonra Türkçe', description: 'Cümleden sonra anlamını da dinlersiniz.' },
  { value: 'fi_only', label: 'Sadece Fince dinle', description: 'Yalnızca Fince cümleler okunur.' },
];

const TR_FI_OPTIONS: { value: SentenceListeningOrder; label: string; description: string }[] = [
  { value: 'tr_fi', label: 'Önce Türkçe, sonra Fince', description: 'Anlamdan sonra Fince cümleyi dinlersiniz.' },
  { value: 'tr_only', label: 'Sadece Türkçe dinle', description: 'Yalnızca Türkçe cümleler okunur.' },
];

export default function SentenceListeningSettingsPanel({ settings, onChange }: SentenceListeningSettingsPanelProps) {
  const finnishVoices = useVoices('fi');
  const turkishVoices = useVoices('tr');
  const update = (patch: Partial<SentenceListeningSettings>) => onChange({ ...settings, ...patch });
  const isMixedOrder = settings.fiTrOrder === 'fi_tr' || settings.trFiOrder === 'tr_fi';

  const handleVoiceChange = (language: 'fi' | 'tr', voiceURI: string) => {
    const selectedVoiceURI = voiceURI || null;
    stopPreferredSpeech();
    if (language === 'fi') update({ fiVoiceURI: selectedVoiceURI });
    else update({ trVoiceURI: selectedVoiceURI });
    void speakWithPreferredEngine(
      language === 'fi' ? 'Tämä on suomenkielinen ääninäyte.' : 'Bu Türkçe ses için kısa bir örnektir.',
      { language, rate: settings.rate, voiceURI: selectedVoiceURI },
    );
  };

  return (
    <div className="space-y-3">
      <CollapsibleSection title="Konuşma hızı">
        <label htmlFor="sentence-speed-range" className="mb-2 block text-sm font-semibold text-slate-700">
          Konuşma hızı: {settings.rate.toFixed(2)}
        </label>
        <input
          id="sentence-speed-range"
          type="range"
          min={0.5}
          max={1.5}
          step={0.05}
          value={settings.rate}
          onChange={(event) => update({ rate: Number(event.target.value) })}
          className="w-full accent-blue-700"
        />
      </CollapsibleSection>

      <CollapsibleSection title="Cümle tekrarı">
        <p className="mb-2 text-sm font-semibold text-slate-700">Fince cümle tekrarı</p>
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {([1, 2, 3] as const).map((count) => (
            <button
              key={count}
              type="button"
              onClick={() => update({ repeatCount: count })}
              className={`min-w-14 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                settings.repeatCount === count ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {count} kez
            </button>
          ))}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Bekleme süreleri">
        <div>
          <label htmlFor="sentence-pause-select" className="mb-2 block text-sm font-semibold text-slate-700">
            Kayıtlar arası bekleme
          </label>
          <select
            id="sentence-pause-select"
            value={settings.pauseSeconds}
            onChange={(event) => update({ pauseSeconds: Number(event.target.value) })}
            className={selectClass}
          >
            {PAUSE_OPTIONS.map((seconds) => (
              <option key={seconds} value={seconds}>
                {seconds === 0 ? 'Bekleme yok' : `${seconds} saniye`}
              </option>
            ))}
          </select>
        </div>
        {isMixedOrder && (
          <div>
            <label htmlFor="sentence-gap-select" className="mb-2 block text-sm font-semibold text-slate-700">
              Fince ve Türkçe arasında bekleme
            </label>
            <select
              id="sentence-gap-select"
              value={settings.languageGapSeconds}
              onChange={(event) => update({ languageGapSeconds: Number(event.target.value) })}
              className={selectClass}
            >
              {GAP_OPTIONS.map((seconds) => (
                <option key={seconds} value={seconds}>
                  {seconds === 0 ? 'Bekleme yok' : `${seconds} saniye`}
                </option>
              ))}
            </select>
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection title="Otomatik oynatma">
        <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3">
          <div>
            <p className="font-semibold text-slate-900">Otomatik oynatma</p>
            <p className="text-sm text-slate-600">Kapalıysa her cümleden sonra durur, siz devam ettirirsiniz.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoplay}
            onClick={() => update({ autoplay: !settings.autoplay })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${settings.autoplay ? 'bg-blue-700' : 'bg-slate-300'}`}
          >
            <span
              className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${
                settings.autoplay ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Ses">
        <div>
          <label htmlFor="sentence-fi-voice" className="mb-2 block text-sm font-semibold text-slate-700">Fince ses</label>
          <select
            id="sentence-fi-voice"
            value={settings.fiVoiceURI ?? ''}
            onChange={(event) => handleVoiceChange('fi', event.target.value)}
            className={selectClass}
          >
            {finnishVoices.length === 0 ? (
              <option value="">Cihazın varsayılan Fince sesi</option>
            ) : (
              finnishVoices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>{`${voice.name} (${voice.lang})`}</option>
              ))
            )}
          </select>
          {finnishVoices.length === 0 && (
            <p className="mt-2 text-xs text-amber-800">Bu cihazda Fince ses bulunamadı.</p>
          )}
        </div>
        <div>
          <label htmlFor="sentence-tr-voice" className="mb-2 block text-sm font-semibold text-slate-700">Türkçe ses</label>
          <select
            id="sentence-tr-voice"
            value={settings.trVoiceURI ?? ''}
            onChange={(event) => handleVoiceChange('tr', event.target.value)}
            className={selectClass}
          >
            {turkishVoices.length === 0 ? (
              <option value="">Cihazın varsayılan Türkçe sesi</option>
            ) : (
              turkishVoices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>{`${voice.name} (${voice.lang})`}</option>
              ))
            )}
          </select>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Fince - Türkçe Dinleme modu">
        <ModeSelector value={settings.fiTrOrder} options={FI_TR_OPTIONS} onChange={(order) => update({ fiTrOrder: order as 'fi_tr' | 'fi_only' })} />
      </CollapsibleSection>

      <CollapsibleSection title="Türkçe - Fince Dinleme modu">
        <ModeSelector value={settings.trFiOrder} options={TR_FI_OPTIONS} onChange={(order) => update({ trFiOrder: order as 'tr_fi' | 'tr_only' })} />
      </CollapsibleSection>
    </div>
  );
}
