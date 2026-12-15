import { shuffle } from '@/lib/random';
import type { Sentence, SentenceGameId } from '@/lib/sentences';

// Sayfa (oyun başlatma kontrolü) ile oturum (soru üretimi) aynı havuz kurallarını
// paylaşır: bir oyun, geçerli soru üretilemiyorsa hiç başlamaz.

export type SentenceChoiceMode = 'fi' | 'tr' | 'listen-tr';

export interface SentenceChoiceQuestion {
  sentence: Sentence;
  prompt: string;
  speakPrompt: boolean;
  options: string[];
  answer: string;
}

export interface SentenceFocusSplit {
  before: string;
  focus: string;
  after: string;
}

export function foldSentenceText(text: string, language: 'fi' | 'tr'): string {
  return text.trim().toLocaleLowerCase(language === 'fi' ? 'fi-FI' : 'tr-TR').replace(/\s+/g, ' ');
}

// Dört seçenekli oyunlar: doğru cevap + birbirinden farklı üç yanlış metin.
// Aynı metne sahip kayıtlar tekrar seçenek olarak kullanılmaz; 3 benzersiz yanlış
// üretilemiyorsa soru geçersizdir (null).
export function buildSentenceChoiceQuestion(
  target: Sentence,
  pool: Sentence[],
  mode: SentenceChoiceMode,
): SentenceChoiceQuestion | null {
  const optionLanguage: 'fi' | 'tr' = mode === 'fi' ? 'fi' : 'tr';
  const getText = (sentence: Sentence) => (optionLanguage === 'fi' ? sentence.finnish : sentence.turkish);
  const answer = getText(target);
  const seen = new Set([foldSentenceText(answer, optionLanguage)]);
  const distractors: string[] = [];
  for (const item of shuffle(pool.filter((candidate) => candidate.id !== target.id))) {
    const text = getText(item).trim();
    if (!text) continue;
    const key = foldSentenceText(text, optionLanguage);
    if (seen.has(key)) continue;
    seen.add(key);
    distractors.push(text);
    if (distractors.length === 3) break;
  }
  if (distractors.length < 3) return null;

  if (mode === 'fi') {
    return { sentence: target, prompt: target.turkish, speakPrompt: false, options: shuffle([answer, ...distractors]), answer };
  }
  if (mode === 'listen-tr') {
    return { sentence: target, prompt: target.finnish, speakPrompt: true, options: shuffle([answer, ...distractors]), answer };
  }
  return { sentence: target, prompt: target.finnish, speakPrompt: false, options: shuffle([answer, ...distractors]), answer };
}

// Boşluk doldurma geçerliliği: odak ifade boş değil, Fince cümlede tam bir kez geçiyor.
export function getSentenceFocusSplit(sentence: Sentence): SentenceFocusSplit | null {
  const focus = sentence.focus_expression?.trim();
  if (!focus) return null;
  const haystack = sentence.finnish.toLocaleLowerCase('fi-FI');
  const needle = focus.toLocaleLowerCase('fi-FI');
  const first = haystack.indexOf(needle);
  if (first === -1) return null;
  if (haystack.indexOf(needle, first + 1) !== -1) return null;
  return {
    before: sentence.finnish.slice(0, first),
    focus: sentence.finnish.slice(first, first + focus.length),
    after: sentence.finnish.slice(first + focus.length),
  };
}

// Doğru odak ifade + kendi cümlesinde gerçekten geçen 3 benzersiz yanlış odak.
export function buildSentenceFocusDistractors(target: Sentence, pool: Sentence[]): string[] | null {
  const split = getSentenceFocusSplit(target);
  if (!split) return null;
  const seen = new Set([foldSentenceText(split.focus, 'fi')]);
  const distractors: string[] = [];
  for (const item of shuffle(pool.filter((candidate) => candidate.id !== target.id))) {
    const otherSplit = getSentenceFocusSplit(item);
    if (!otherSplit) continue;
    const key = foldSentenceText(otherSplit.focus, 'fi');
    if (seen.has(key)) continue;
    seen.add(key);
    distractors.push(otherSplit.focus);
    if (distractors.length === 3) break;
  }
  if (distractors.length < 3) return null;
  return distractors;
}

function isChoiceGameId(id: SentenceGameId): id is 'sentence-choose-fi' | 'sentence-choose-tr' | 'sentence-listen-choose-tr' {
  return id === 'sentence-choose-fi' || id === 'sentence-choose-tr' || id === 'sentence-listen-choose-tr';
}

// Oyunun gerçek oynanabilir havuzu: seçmeli oyunlarda benzersiz 4 cevap üretilebilen,
// boşluk doldurmada geçerli odak ifadesi + 3 benzersiz yanlış odak üretilebilen cümleler.
export function getPlayableSentencePool(gameId: SentenceGameId, sentences: Sentence[]): Sentence[] {
  if (isChoiceGameId(gameId)) {
    const mode: SentenceChoiceMode = gameId === 'sentence-choose-fi' ? 'fi'
      : gameId === 'sentence-choose-tr' ? 'tr'
        : 'listen-tr';
    return sentences.filter((sentence) => buildSentenceChoiceQuestion(sentence, sentences, mode) !== null);
  }
  if (gameId === 'sentence-fill-blank') {
    return sentences.filter((sentence) => buildSentenceFocusDistractors(sentence, sentences) !== null);
  }
  return sentences;
}
