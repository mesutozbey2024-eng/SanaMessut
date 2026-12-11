import { useCallback, useEffect, useRef } from 'react';
import { createSilentWavUrl } from '@/lib/silentAudio';

export function useKeepAliveAudio(isActive: boolean) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const start = useCallback(() => {
    const audio = audioRef.current ?? new Audio(createSilentWavUrl());
    audioRef.current = audio;
    audio.loop = true;
    audio.preload = 'auto';
    void audio.play().catch(() => {});
  }, []);

  useEffect(() => {
    if (!isActive) return;
    start();
    return () => {
      const audio = audioRef.current;
      audioRef.current = null;
      if (!audio) return;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, [isActive, start]);

  return start;
}
