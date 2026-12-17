import { describe, expect, it } from 'vitest';
import {
  getSentenceQuizPatch,
  getSentenceGameCompletionPatch,
  SENTENCE_LEARNING_GAME_IDS,
} from '@/lib/sentences';
import type { Sentence } from '@/lib/sentences';

const NOW = '2026-12-15T10:00:00.000Z';

function makeSentence(overrides: Partial<Sentence> = {}): Sentence {
  return {
    id: 's1',
    finnish: 'Minä menen kauppaan.',
    turkish: 'Markete gidiyorum.',
    list_id: null,
    grammar_note: null,
    focus_expression: null,
    image_url: null,
    image_source: null,
    image_credit: null,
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
    added_seq: null,
    ...overrides,
  };
}

describe('cümle quiz yaması', () => {
  it('doğru cevap sayaçlarını doğru günceller', () => {
    const patch = getSentenceQuizPatch(makeSentence(), 'sentence-choose-fi', true, NOW);
    expect(patch.correct_count).toBe(1);
    expect(patch.wrong_count).toBe(0);
    expect(patch.game_progress['sentence-choose-fi']).toEqual({ attempted: true, mastered: true, wrong: false });
  });

  it('yanlış cevap yanlış sayacını artırır', () => {
    const patch = getSentenceQuizPatch(makeSentence(), 'sentence-choose-fi', false, NOW);
    expect(patch.correct_count).toBe(0);
    expect(patch.wrong_count).toBe(1);
    expect(patch.game_progress['sentence-choose-fi']).toEqual({ attempted: true, mastered: false, wrong: true });
  });

  it('tüm oyunlar tamamlanınca cümle öğrenilir ve tüm oyunlar tamamlanır', () => {
    const progress = Object.fromEntries(
      SENTENCE_LEARNING_GAME_IDS.filter((id) => id !== 'sentence-type-fi')
        .map((id) => [id, { attempted: true, mastered: true, wrong: false }]),
    );
    const sentence = makeSentence({ game_progress: progress });
    const patch = getSentenceQuizPatch(sentence, 'sentence-type-fi', true, NOW);
    expect(patch.learning_status).toBe('learned');
    expect(patch.learned_at).toBe(NOW);
    expect(SENTENCE_LEARNING_GAME_IDS.every((id) => patch.game_progress[id]?.mastered === true)).toBe(true);
    expect(patch.completed_game_types).toEqual(expect.arrayContaining(SENTENCE_LEARNING_GAME_IDS));
  });

  it('tekrar edilmeli cümle iki oyunu bitirince öğrenilir ve tekrar sayacı artar', () => {
    const progress = Object.fromEntries(
      SENTENCE_LEARNING_GAME_IDS.filter((id) => id !== 'sentence-choose-fi' && id !== 'sentence-choose-tr')
        .map((id) => [id, { attempted: true, mastered: true, wrong: false }]),
    );
    const sentence = makeSentence({ learning_status: 'review', game_progress: progress });
    const patch = getSentenceQuizPatch(sentence, 'sentence-choose-fi', true, NOW);
    expect(patch.learning_status).toBe('learned');
    expect(patch.review_count).toBe(1);
  });
});

describe('cümle oyun tamamlaması', () => {
  it('doğru sayısını artırır, yanlış sayacına dokunmaz', () => {
    const sentence = makeSentence({ wrong_count: 2 });
    const patch = getSentenceGameCompletionPatch(sentence, 'sentence-flashcards', NOW);
    expect(patch.correct_count).toBe(1);
    expect(patch.wrong_count).toBe(2);
  });

  it('flashcard tamamlaması oyunu tamamlar', () => {
    const patch = getSentenceGameCompletionPatch(makeSentence(), 'sentence-flashcards', NOW);
    expect(patch.game_progress['sentence-flashcards']?.mastered).toBe(true);
    expect(patch.last_studied_at).toBe(NOW);
  });
});
