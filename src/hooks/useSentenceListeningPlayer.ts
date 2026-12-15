import { useCallback, useEffect, useState } from 'react';
import {
  buildSentenceSpeechSteps,
  getSentenceListeningOrder,
  type SentenceListeningSettings,
} from '@/lib/sentenceListening';
import { speakWithPreferredEngine, stopPreferredSpeech } from '@/lib/speech';
import type { Sentence } from '@/lib/sentences';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Kelime tarafındaki useListeningPlayer'ın cümle karşılığı; ses ayarlarını
// prop'tan alır (bağımsız depolama), kelime ayarlarına dokunmaz.
export function useSentenceListeningPlayer(
  queue: Sentence[],
  gameId: 'sentence-listen-fi-tr' | 'sentence-listen-tr-fi',
  settings: SentenceListeningSettings,
  onQueueFinished?: () => void,
) {
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [resumeKey, setResumeKey] = useState(0);
  const lastIndex = queue.length - 1;

  // Mevcut cümleyi baştan okumak için efekti yeniden tetikler.
  const replay = useCallback(() => setResumeKey((key) => key + 1), []);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') setResumeKey((key) => key + 1);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    const sentence = queue[index];
    if (!isPlaying || !sentence) return;

    let cancelled = false;

    const run = async () => {
      const order = getSentenceListeningOrder(gameId, settings);
      for (const step of buildSentenceSpeechSteps(sentence, order, settings)) {
        if (cancelled) return;
        if (step.kind === 'wait') {
          await wait(step.seconds * 1000);
        } else {
          const ok = await speakWithPreferredEngine(step.text, {
            language: step.language,
            rate: settings.rate,
            voiceURI: step.language === 'fi' ? settings.fiVoiceURI : settings.trVoiceURI,
          });
          // Ekran kapanması veya duraklatma gibi durumlarda konuşma kesilir;
          // kuyruk ilerlemez, oynat tuşuna basınca aynı adım yeniden başlar.
          if (!ok) return;
        }
      }
      if (cancelled) return;
      await wait(settings.pauseSeconds * 1000);
      if (cancelled) return;
      if (settings.autoplay && index < lastIndex) {
        setIndex(index + 1);
      } else {
        setIsPlaying(false);
        if (index >= lastIndex) onQueueFinished?.();
      }
    };

    void run();

    return () => {
      cancelled = true;
      stopPreferredSpeech();
    };
  }, [isPlaying, index, queue, lastIndex, settings, gameId, resumeKey, onQueueFinished]);

  const goTo = useCallback(
    (target: number) => setIndex(Math.min(Math.max(target, 0), lastIndex)),
    [lastIndex],
  );

  const play = useCallback(() => setIsPlaying(true), []);
  // Duraklatma anında sesi keser: setIsPlaying(false) yalnızca React durumunu
  // değiştirir; çalışan konuşmayı durduran stopPreferredSpeech'in kendisidir.
  const pause = useCallback(() => {
    setIsPlaying(false);
    stopPreferredSpeech();
  }, []);
  const togglePlaying = useCallback(() => setIsPlaying((playing) => !playing), []);

  return { index, isPlaying, play, pause, togglePlaying, goTo, replay, lastIndex };
}
