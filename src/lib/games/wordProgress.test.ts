import { describe, expect, it } from 'vitest';
import {
  getProgressPatch,
  getGameCompletionPatch,
  isGameMastered,
  isGameWrong,
  REVIEW_CORRECT_GAMES_THRESHOLD,
  REVIEW_INTERVAL_DAYS,
  LEARNING_GAME_IDS,
} from '@/lib/games/wordProgress';
import type { Word } from '@/lib/vocabulary';

const NOW = '2026-12-15T10:00:00.000Z';

function makeWord(overrides: Partial<Word> = {}): Word {
  return {
    id: 'w1',
    finnish: 'kissa',
    turkish: 'kedi',
    category_id: null,
    subcategory_id: null,
    image_url: null,
    image_source: null,
    image_credit: null,
    example_fi: null,
    example_tr: null,
    grammar_note: null,
    is_favorite: false,
    learning_status: 'not_studied',
    learning_status_manual: false,
    completed_game_types: [],
    game_progress: {},
    correct_count: 0,
    wrong_count: 0,
    review_count: 0,
    learned_at: null,
    last_studied_at: null,
    deleted_at: null,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

describe('kelime öğrenme ilerlemesi', () => {
  it('doğru cevap doğru sayacını artırır ve oyunu tamamlar', () => {
    const word = makeWord();
    const patch = getProgressPatch(word, 'choose-word', true, NOW);
    expect(patch.correct_count).toBe(1);
    expect(patch.wrong_count).toBe(0);
    expect(patch.game_progress['choose-word']).toEqual({ attempted: true, mastered: true, wrong: false });
    expect(patch.last_studied_at).toBe(NOW);
  });

  it('yanlış cevap yanlış sayacını artırır ve oyunu bozar', () => {
    const word = makeWord();
    const patch = getProgressPatch(word, 'choose-word', false, NOW);
    expect(patch.correct_count).toBe(0);
    expect(patch.wrong_count).toBe(1);
    expect(patch.game_progress['choose-word']).toEqual({ attempted: true, mastered: false, wrong: true });
  });

  it('yanlış cevap öğrenme durumunu düşürmez', () => {
    const word = makeWord();
    const patch = getProgressPatch(word, 'choose-word', false, NOW);
    expect(patch.learning_status).toBe('not_studied');
  });

  it('tüm oyunlar tamamlanınca kelime öğrenilir', () => {
    const progress = Object.fromEntries(
      LEARNING_GAME_IDS.filter((id) => id !== 'type-word').map((id) => [id, { attempted: true, mastered: true, wrong: false }]),
    );
    const word = makeWord({ game_progress: progress });
    const patch = getProgressPatch(word, 'type-word', true, NOW);
    expect(patch.learning_status).toBe('learned');
    expect(patch.learned_at).toBe(NOW);
    // Tam öğrenilme kısayolu: tüm oyunlar tamamlanmış işaretlenir.
    expect(LEARNING_GAME_IDS.every((id) => patch.game_progress[id]?.mastered === true)).toBe(true);
  });

  it('tekrar edilmeli kelime eşik sayıda oyunu bitirince öğrenilir', () => {
    const progress = Object.fromEntries(
      LEARNING_GAME_IDS.filter((id) => id !== 'choose-word' && id !== 'read-choose')
        .map((id) => [id, { attempted: true, mastered: true, wrong: false }]),
    );
    const word = makeWord({ learning_status: 'review', game_progress: progress });
    expect(REVIEW_CORRECT_GAMES_THRESHOLD).toBe(2);
    const patch = getProgressPatch(word, 'choose-word', true, NOW);
    expect(patch.learning_status).toBe('learned');
    expect(patch.review_count).toBe(1);
  });

  it('öğrenilmiş kelime öğrenilmiş kalır ve tekrar öğrenilmez', () => {
    const word = makeWord({ learning_status: 'learned', learned_at: '2026-01-01T00:00:00.000Z' });
    const patch = getProgressPatch(word, 'choose-word', true, NOW);
    expect(patch.learning_status).toBe('learned');
    expect(patch.learned_at).toBe('2026-01-01T00:00:00.000Z');
    expect(patch.review_count).toBe(0);
  });
});

describe('oyun tamamlaması', () => {
  it('yanlış sayacını değiştirmez, doğru sayacını artırır', () => {
    const word = makeWord({ wrong_count: 3 });
    const patch = getGameCompletionPatch(word, 'flashcards', NOW);
    expect(patch.correct_count).toBe(1);
    expect(patch.wrong_count).toBe(3);
    expect(patch.game_progress['flashcards']?.mastered).toBe(true);
  });
});

describe('tekrar aralıkları', () => {
  it('beklenen aralık listesi korunur', () => {
    expect(REVIEW_INTERVAL_DAYS).toEqual([1, 3, 7, 14, 30, 60, 120, 240, 365]);
  });
});

describe('yardımcı sorgular', () => {
  it('isGameMastered ve isGameWrong doğru çalışır', () => {
    const word = makeWord({
      game_progress: {
        'choose-word': { attempted: true, mastered: false, wrong: true },
        'read-choose': { attempted: true, mastered: true, wrong: false },
      },
    });
    expect(isGameMastered(word, 'read-choose')).toBe(true);
    expect(isGameMastered(word, 'choose-word')).toBe(false);
    expect(isGameWrong(word, 'choose-word')).toBe(true);
    expect(isGameWrong(word, 'read-choose')).toBe(false);
    expect(isGameWrong(word, 'type-word')).toBe(false);
  });
});
