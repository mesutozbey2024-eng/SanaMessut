export type SpeechLanguage = 'fi' | 'tr';

import { isSystemTtsAvailable, systemSpeak, systemStopSpeech } from '@/lib/systemTts';

const LANGUAGE_TAGS: Record<SpeechLanguage, string> = {
  fi: 'fi-FI',
  tr: 'tr-TR',
};

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function getAllVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  const seenVoiceUris = new Set<string>();
  return window.speechSynthesis.getVoices().filter((voice) => {
    if (seenVoiceUris.has(voice.voiceURI)) return false;
    seenVoiceUris.add(voice.voiceURI);
    return true;
  });
}

export function matchesLanguage(voice: SpeechSynthesisVoice, language: SpeechLanguage): boolean {
  return voice.lang.toLowerCase().split('-')[0] === language;
}

export function getVoices(language: SpeechLanguage): SpeechSynthesisVoice[] {
  return getAllVoices().filter((voice) => matchesLanguage(voice, language));
}

export function subscribeToVoiceChanges(callback: () => void): () => void {
  if (!isSpeechSupported()) return () => {};
  const synth = window.speechSynthesis;
  synth.addEventListener('voiceschanged', callback);
  return () => synth.removeEventListener('voiceschanged', callback);
}

function isLocalVoice(voice: SpeechSynthesisVoice): boolean {
  return voice.localService === true;
}

function voiceQualityScore(voice: SpeechSynthesisVoice, language: SpeechLanguage): number {
  let score = 0;
  const langPrefix = LANGUAGE_TAGS[language].toLowerCase();

  if (voice.lang.toLowerCase() === langPrefix) score += 100;
  else if (voice.lang.toLowerCase().startsWith(langPrefix.slice(0, 2))) score += 50;

  if (isLocalVoice(voice)) score += 30;
  if (voice.default) score += 10;

  const nameLower = voice.name.toLowerCase();
  if (/natural|neural|premium|enhanced|wavenet|studio/.test(nameLower)) score += 20;
  if (/google/.test(nameLower)) score += 15;
  if (/microsoft/.test(nameLower)) score += 10;

  return score;
}

export function pickBestVoice(language: SpeechLanguage): SpeechSynthesisVoice | null {
  const voices = getVoices(language);
  if (voices.length === 0) return null;
  let best = voices[0];
  let bestScore = voiceQualityScore(best, language);
  for (let i = 1; i < voices.length; i += 1) {
    const score = voiceQualityScore(voices[i], language);
    if (score > bestScore) {
      best = voices[i];
      bestScore = score;
    }
  }
  return best;
}

interface SpeakOptions {
  language: SpeechLanguage;
  rate: number;
  voiceURI: string | null;
}

// Dönüş değeri: konuşma başarıyla bittiyse true. Ekran kapanması gibi durumlarda
// tarayıcı konuşmayı error ile keser; çağıran taraf başarısızlıkta kuyruğu ilerletmemeli.
export function speak(text: string, { language, rate, voiceURI }: SpeakOptions): Promise<boolean> {
  const attempt = (resolve: (ok: boolean) => void, attemptIndex: number) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = LANGUAGE_TAGS[language];
    utterance.rate = rate;

    const voices = getAllVoices();
    let voice: SpeechSynthesisVoice | undefined;
    if (voiceURI) {
      voice = voices.find((item) => item.voiceURI === voiceURI);
    }
    if (!voice) {
      const best = pickBestVoice(language);
      if (best) voice = best;
    }
    if (voice) utterance.voice = voice;

    const synthesis = window.speechSynthesis;
    utterance.onend = () => resolve(true);
    utterance.onerror = (event) => {
      // İptal/duraklatma bir hata denemesi değildir: yeniden denemek iptal
      // edilen cümleyi tekrar okutur (durdurma çalışmaz, çift telaffiz olur).
      if (event.error === 'canceled' || event.error === 'interrupted') {
        resolve(false);
        return;
      }
      if (attemptIndex < 3) {
        window.setTimeout(() => attempt(resolve, attemptIndex + 1), 200);
      } else {
        resolve(false);
      }
    };
    window.setTimeout(() => synthesis.speak(utterance), 0);
  };

  return new Promise((resolve) => {
    if (!isSpeechSupported()) {
      resolve(false);
      return;
    }
    attempt(resolve, 1);
  });
}

// Android köprüsü varsa sistem TTS'i, yoksa web speech synthesis kullanılır.
// Her iki yol da gerçek başarı bilgisi döndürür; köprüde konuşma iptal edildiyse
// veya hata verdiyse false döner ve çağıran taraf kuyruğu ilerletmez.
export function speakWithPreferredEngine(
  text: string,
  options: SpeakOptions,
): Promise<boolean> {
  if (isSystemTtsAvailable()) {
    return systemSpeak(text, LANGUAGE_TAGS[options.language], options.rate, options.voiceURI);
  }
  if (isSpeechSupported()) {
    return speak(text, options);
  }
  return Promise.resolve(false);
}

export function stopPreferredSpeech(): void {
  if (isSystemTtsAvailable()) {
    systemStopSpeech();
    return;
  }
  stopSpeech();
}

export function stopSpeech(): void {
  if (isSpeechSupported()) window.speechSynthesis.cancel();
}
