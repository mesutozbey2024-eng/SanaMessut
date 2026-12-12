import { useCallback, useEffect, useState } from 'react';
import { buildSpeechSteps, type ListeningSettings } from '@/lib/listening';
import { speakWithPreferredEngine, stopPreferredSpeech } from '@/lib/speech';
import type { Word } from '@/lib/vocabulary';
import { getStoredSpeechSettings, useSpeechSettings } from '@/hooks/useSpeechSettings';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function useListeningPlayer(queue: Word[], settings: ListeningSettings, onQueueFinished?: () => void) {
  const { settings: speech } = useSpeechSettings();
  const [index, setIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [resumeKey, setResumeKey] = useState(0);
  const lastIndex = queue.length - 1;

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') setResumeKey((key) => key + 1);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    const word = queue[index];
    if (!isPlaying || !word) return;

    let cancelled = false;

    const run = async () => {
      for (const step of buildSpeechSteps(word, settings)) {
        if (cancelled) return;
        if (step.kind === 'wait') {
          await wait(step.seconds * 1000);
        } else {
          const currentSpeech = getStoredSpeechSettings(speech);
          const ok = await speakWithPreferredEngine(step.text, {
            language: step.language,
            rate: currentSpeech.rate,
            voiceURI: step.language === 'fi' ? currentSpeech.fiVoiceURI : currentSpeech.trVoiceURI,
          });
          // Ekran kapanması gibi durumlarda konuşma kesilir; kuyruk ilerlemez,
          // uygulama tekrar görünür olunca aynı adım kaldığı yerden yeniden başlar.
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
  }, [isPlaying, index, queue, lastIndex, settings, speech, resumeKey, onQueueFinished]);

  const goTo = useCallback(
    (target: number) => setIndex(Math.min(Math.max(target, 0), lastIndex)),
    [lastIndex],
  );

  const play = useCallback(() => setIsPlaying(true), []);
  const pause = useCallback(() => setIsPlaying(false), []);
  const togglePlaying = useCallback(() => setIsPlaying((playing) => !playing), []);

  return { index, isPlaying, play, pause, togglePlaying, goTo, lastIndex };
}
