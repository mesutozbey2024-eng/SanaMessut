import { useCallback } from 'react';
import { speakWithPreferredEngine, stopPreferredSpeech, type SpeechLanguage } from '@/lib/speech';
import { getStoredSpeechSettings, useSpeechSettings } from '@/hooks/useSpeechSettings';

export function useSpeaker() {
  const { settings } = useSpeechSettings();
  return useCallback(
    (text: string, language: SpeechLanguage) => {
      stopPreferredSpeech();
      const currentSettings = getStoredSpeechSettings(settings);
      // Android'de sistem TTS köprüsü devreye girer; köprü yoksa web konuşma sentezi kullanılır.
      // Köprü, kullanıcının Ayarlar'dan seçtiği varsayılan motoru kullanır.
      void speakWithPreferredEngine(text, {
        language,
        rate: currentSettings.rate,
        // Köprüde ses seçimi yok (motoru sistem seçer); web sentezinde kullanıcı sesi geçerli.
        voiceURI: language === 'fi' ? currentSettings.fiVoiceURI : currentSettings.trVoiceURI,
      });
    },
    [settings],
  );
}
