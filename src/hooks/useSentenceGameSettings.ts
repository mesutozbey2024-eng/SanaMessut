import { useCallback } from 'react';
import { useStoredState } from '@/hooks/useStoredState';

export const SENTENCE_GAME_SETTINGS_KEY = 'sanamessut.sentenceGameSettings';

export interface SentenceGameSetupConfig {
  listIds: string[];
  favoritesOnly: boolean;
  wrongOnly: boolean;
}

export const DEFAULT_SENTENCE_GAME_CONFIG: SentenceGameSetupConfig = {
  listIds: [],
  favoritesOnly: false,
  wrongOnly: false,
};

export function useSentenceGameSettings(): {
  config: SentenceGameSetupConfig;
  updateConfig: (next: SentenceGameSetupConfig) => void;
} {
  const [config, setConfig] = useStoredState<SentenceGameSetupConfig>(
    SENTENCE_GAME_SETTINGS_KEY,
    DEFAULT_SENTENCE_GAME_CONFIG,
  );

  const updateConfig = useCallback(
    (next: SentenceGameSetupConfig) => {
      setConfig({ ...DEFAULT_SENTENCE_GAME_CONFIG, ...next });
    },
    [setConfig],
  );

  return { config: { ...DEFAULT_SENTENCE_GAME_CONFIG, ...config }, updateConfig };
}
