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
    // Sekme/uygulama arka plana alındığında Chrome ses odağını düşürebilir;
    // yeniden play() ile medya oturumunu canlı tutuyoruz.
    const handleVisibility = () => {
      const audio = audioRef.current;
      if (document.visibilityState === 'hidden' && audio) {
        void audio.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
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
