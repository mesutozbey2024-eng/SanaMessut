import type { Sentence } from '@/lib/sentences';

// Cümle dinleme ayarları kelime dinleme ayarlarından tamamen bağımsızdır
// ve kendi depolama anahtarını kullanır.
export const SENTENCE_LISTENING_SETTINGS_KEY = 'sanamessut.sentenceListeningSettings';

export type SentenceListeningOrder = 'fi_tr' | 'tr_fi' | 'fi_only' | 'tr_only';

export interface SentenceListeningSettings {
  fiTrOrder: Extract<SentenceListeningOrder, 'fi_tr' | 'fi_only'>;
  trFiOrder: Extract<SentenceListeningOrder, 'tr_fi' | 'tr_only'>;
  repeatCount: 1 | 2 | 3;
  languageGapSeconds: number;
  pauseSeconds: number;
  autoplay: boolean;
  rate: number;
  fiVoiceURI: string | null;
  trVoiceURI: string | null;
}

export const DEFAULT_SENTENCE_LISTENING_SETTINGS: SentenceListeningSettings = {
  fiTrOrder: 'fi_tr',
  trFiOrder: 'tr_fi',
  repeatCount: 1,
  languageGapSeconds: 0,
  pauseSeconds: 2,
  autoplay: true,
  rate: 0.9,
  fiVoiceURI: null,
  trVoiceURI: null,
};

export type SentenceSpeechStep =
  | { kind: 'speak'; language: 'fi' | 'tr'; text: string }
  | { kind: 'wait'; seconds: number };

export function getSentenceListeningOrder(
  gameId: SentenceGameIdArg,
  settings: SentenceListeningSettings,
): SentenceListeningOrder {
  return gameId === 'sentence-listen-fi-tr' ? settings.fiTrOrder : settings.trFiOrder;
}

type SentenceGameIdArg = 'sentence-listen-fi-tr' | 'sentence-listen-tr-fi';

export function buildSentenceSpeechSteps(
  sentence: Sentence,
  order: SentenceListeningOrder,
  settings: SentenceListeningSettings,
): SentenceSpeechStep[] {
  const finnishSteps: SentenceSpeechStep[] = Array.from({ length: settings.repeatCount }, () => ({
    kind: 'speak' as const,
    language: 'fi' as const,
    text: sentence.finnish,
  }));
  const turkishSteps: SentenceSpeechStep[] = [{ kind: 'speak', language: 'tr', text: sentence.turkish }];
  const join = (first: SentenceSpeechStep[], second: SentenceSpeechStep[]): SentenceSpeechStep[] =>
    settings.languageGapSeconds > 0
      ? [...first, { kind: 'wait', seconds: settings.languageGapSeconds }, ...second]
      : [...first, ...second];

  switch (order) {
    case 'fi_tr':
      return join(finnishSteps, turkishSteps);
    case 'tr_fi':
      return join(turkishSteps, finnishSteps);
    case 'fi_only':
      return finnishSteps;
    case 'tr_only':
      return turkishSteps;
  }
}
