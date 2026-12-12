import { useState, type ReactNode } from 'react';
import { ChevronDown, Settings2, Volume2 } from 'lucide-react';
import { useSpeechSettings, useVoices } from '@/hooks/useSpeechSettings';
import { useBackLayer } from '@/hooks/useBackLayer';
import { speak, stopSpeech } from '@/lib/speech';
import {
  LANGUAGE_GAP_OPTIONS,
  type ListeningOrder,
  type ListeningSettings,
} from '@/lib/listening';

interface ListeningSettingsPanelProps {
  settings: ListeningSettings;
  onChange: (settings: ListeningSettings) => void;
  fiTrOrder: Extract<ListeningOrder, 'fi_tr' | 'fi_only'>;
  trFiOrder: Extract<ListeningOrder, 'tr_fi' | 'tr_only'>;
  onFiTrOrderChange: (order: Extract<ListeningOrder, 'fi_tr' | 'fi_only'>) => void;
  onTrFiOrderChange: (order: Extract<ListeningOrder, 'tr_fi' | 'tr_only'>) => void;
  defaultOpen?: boolean;
  hideHeader?: boolean;
}

const PAUSE_OPTIONS = [0, 1, 2, 3, 5];

const selectClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

function CollapsibleSection({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  // Alt ayar akordiyonu açıkken sistem geri tuşu önce onu kapatır.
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

function ListeningModeSelector<T extends Extract<ListeningOrder, 'fi_tr' | 'fi_only' | 'tr_fi' | 'tr_only'>>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; description: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="grid gap-2">
      {options.map((option) => (
        <label
          key={option.value}
          className={`cursor-pointer rounded-xl border p-3 transition ${
            value === option.value
              ? 'border-blue-600 bg-blue-50'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <input
            type="radio"
            name={`listening-mode-${options[0].value}`}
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

const FI_TR_OPTIONS: { value: Extract<ListeningOrder, 'fi_tr' | 'fi_only'>; label: string; description: string }[] = [
  { value: 'fi_tr', label: 'Önce Fince, sonra Türkçe', description: 'Kelimeden sonra anlamını da dinlersiniz.' },
  { value: 'fi_only', label: 'Sadece Fince dinle', description: 'Yalnızca Fince kelimeler okunur.' },
];

const TR_FI_OPTIONS: { value: Extract<ListeningOrder, 'tr_fi' | 'tr_only'>; label: string; description: string }[] = [
  { value: 'tr_fi', label: 'Önce Türkçe, sonra Fince', description: 'Anlamdan sonra Fince söylenişini dinlersiniz.' },
  { value: 'tr_only', label: 'Sadece Türkçe dinle', description: 'Yalnızca Türkçe anlamlar okunur.' },
];

export default function ListeningSettingsPanel({
  settings,
  onChange,
  fiTrOrder,
  trFiOrder,
  onFiTrOrderChange,
  onTrFiOrderChange,
  defaultOpen = false,
  hideHeader = false,
}: ListeningSettingsPanelProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const { settings: speech, updateSettings: updateSpeech } = useSpeechSettings();
  const finnishVoices = useVoices('fi');
  const turkishVoices = useVoices('tr');
  const update = (patch: Partial<ListeningSettings>) => onChange({ ...settings, ...patch });
  const isMixedOrder = settings.order === 'fi_tr' || settings.order === 'tr_fi';

  const handleVoiceChange = (language: 'fi' | 'tr', voiceURI: string) => {
    const selectedVoiceURI = voiceURI || null;
    if (language === 'fi') updateSpeech({ fiVoiceURI: selectedVoiceURI });
    else updateSpeech({ trVoiceURI: selectedVoiceURI });
    stopSpeech();
    void speak(
      language === 'fi' ? 'Tämä on suomenkielinen ääninäyte.' : 'Bu Türkçe ses için kısa bir örnektir.',
      { language, rate: speech.rate, voiceURI: selectedVoiceURI },
    );
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      {!hideHeader && (
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          aria-expanded={isOpen}
          className="flex w-full items-center justify-between gap-3 bg-sky-100/70 px-5 py-4 text-left transition hover:bg-sky-100/90"
        >
          <span className="inline-flex items-center gap-2 font-bold text-slate-900">
            <Settings2 className="h-5 w-5 text-blue-700" /> Dinleme ayarları
          </span>
          <ChevronDown className={`h-5 w-5 text-slate-600 transition ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      )}

      {(isOpen || hideHeader) && (
        <div className="space-y-4 border-t border-slate-100 px-5 py-5">
          <CollapsibleSection title="Konuşma hızı">
            <div>
              <label htmlFor="speed-range" className="mb-2 block text-sm font-semibold text-slate-700">
                Konuşma hızı: {speech.rate.toFixed(2)}
              </label>
              <input
                id="speed-range"
                type="range"
                min={0.5}
                max={1.5}
                step={0.05}
                value={speech.rate}
                onChange={(event) => updateSpeech({ rate: Number(event.target.value) })}
                className="w-full accent-blue-700"
              />
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Kelime tekrarı seçme">
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-700">Fince kelime tekrarı</p>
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
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="İki kelime arası bekleme">
            <div>
              <label htmlFor="pause-select" className="mb-2 block text-sm font-semibold text-slate-700">
                Bekleme süresi
              </label>
              <select
                id="pause-select"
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
                <label htmlFor="gap-select" className="mb-2 block text-sm font-semibold text-slate-700">
                  Fince ve Türkçe arasında bekleme
                </label>
                <select
                  id="gap-select"
                  value={settings.languageGapSeconds}
                  onChange={(event) => update({ languageGapSeconds: Number(event.target.value) })}
                  className={selectClass}
                >
                  {LANGUAGE_GAP_OPTIONS.map((seconds) => (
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
                <p className="text-sm text-slate-600">Kapalıysa her kelimeden sonra durur, siz devam ettirirsiniz.</p>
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
            <div className="inline-flex items-center gap-2 text-sm text-slate-500">
              <Volume2 className="h-4 w-4" />
              Fince ve Türkçe ses seçeneklerini buradan yönetin.
            </div>
            <div>
              <label htmlFor="fi-voice" className="mb-2 block text-sm font-semibold text-slate-700">Fince ses</label>
              <select
                id="fi-voice"
                value={speech.fiVoiceURI ?? ''}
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
              <label htmlFor="tr-voice" className="mb-2 block text-sm font-semibold text-slate-700">Türkçe ses</label>
              <select
                id="tr-voice"
                value={speech.trVoiceURI ?? ''}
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

          <CollapsibleSection title="11. Fince - Türkçe Dinle">
            <ListeningModeSelector value={fiTrOrder} options={FI_TR_OPTIONS} onChange={onFiTrOrderChange} />
          </CollapsibleSection>

          <CollapsibleSection title="12. Türkçe - Fince Dinle">
            <ListeningModeSelector value={trFiOrder} options={TR_FI_OPTIONS} onChange={onTrFiOrderChange} />
          </CollapsibleSection>
        </div>
      )}
    </section>
  );
}
