import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { speakWithPreferredEngine, stopPreferredSpeech } from '@/lib/speech';
import { useStoredState } from '@/hooks/useStoredState';
import {
  DEFAULT_SENTENCE_LISTENING_SETTINGS,
  SENTENCE_LISTENING_SETTINGS_KEY,
  type SentenceListeningSettings,
} from '@/lib/sentenceListening';

interface SentenceSpeakButtonProps {
  text: string;
  label?: string;
}

// Cümle tarafı ses düğmesi: hız ve sesi yalnızca cümle dinleme ayarlarından okur;
// kelime tarafındaki dinleme ayarlarından tamamen bağımsızdır.
export default function SentenceSpeakButton({ text, label = 'Fince cümleyi dinle' }: SentenceSpeakButtonProps) {
  const [storedSettings] = useStoredState<SentenceListeningSettings>(
    SENTENCE_LISTENING_SETTINGS_KEY,
    DEFAULT_SENTENCE_LISTENING_SETTINGS,
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const runRef = useRef(0);

  useEffect(() => {
    return () => {
      runRef.current += 1;
    };
  }, []);

  const handleClick = async () => {
    stopPreferredSpeech();
    const runId = runRef.current + 1;
    runRef.current = runId;
    setIsSpeaking(true);
    try {
      await speakWithPreferredEngine(text, {
        language: 'fi',
        rate: storedSettings.rate,
        voiceURI: storedSettings.fiVoiceURI,
      });
    } catch {
      // speechSynthesis hataları resolve edilir; bu yalnızca güvenlik ağıdır.
    }
    if (runRef.current === runId) setIsSpeaking(false);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      title={label}
      className={`h-9 w-9 inline-flex shrink-0 items-center justify-center rounded-full transition ${
        isSpeaking
          ? 'bg-amber-400 text-slate-900 animate-pulse'
          : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
      }`}
    >
      {isSpeaking ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
    </button>
  );
}
