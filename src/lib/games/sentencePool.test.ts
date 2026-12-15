import { describe, expect, it } from 'vitest';
import {
  buildSentenceChoiceQuestion,
  buildSentenceFocusDistractors,
  getPlayableSentencePool,
  getSentenceFocusSplit,
} from '@/lib/games/sentencePool';
import type { Sentence } from '@/lib/sentences';

const NOW = '2026-12-15T10:00:00.000Z';

function makeSentence(id: string, finnish: string, turkish: string, focus: string | null = null): Sentence {
  return {
    id,
    finnish,
    turkish,
    list_id: null,
    grammar_note: null,
    focus_expression: focus,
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
  };
}

describe('cümle soru havuzu', () => {
  const pool = [
    makeSentence('a', 'Hei maailma.', 'Merhaba dünya.'),
    makeSentence('b', 'Hyvää huomenta.', 'Günaydın.'),
    makeSentence('c', 'Kiitos paljon.', 'Çok teşekkürler.'),
    makeSentence('d', 'Nähdään myöhemmin.', 'Sonra görüşürüz.'),
  ];

  it('dört seçenekli soru üretir: doğru cevap + 3 benzersiz yanlış', () => {
    const question = buildSentenceChoiceQuestion(pool[0], pool, 'tr');
    expect(question).not.toBeNull();
    expect(question?.options).toHaveLength(4);
    expect(question?.options).toContain(question?.answer);
    expect(new Set(question?.options).size).toBe(4);
    expect(question?.answer).toBe('Merhaba dünya.');
  });

  it('havuz yetersizse soru üretilemez (null)', () => {
    const small = pool.slice(0, 3); // hedef + en fazla 2 yanlış
    expect(buildSentenceChoiceQuestion(small[0], small, 'tr')).toBeNull();
  });

  it('aynı metne sahip kayıtlar yanlış olarak tekrar kullanılmaz', () => {
    const duplicate = makeSentence('e', 'Hei toinen.', 'Merhaba dünya.');
    const question = buildSentenceChoiceQuestion(pool[0], [...pool, duplicate], 'tr');
    expect(question).not.toBeNull();
    expect(question?.options.filter((option) => option === 'Merhaba dünya.')).toHaveLength(1);
  });

  it('oynanabilir havuz yetersiz cümleleri eler', () => {
    const playable = getPlayableSentencePool('sentence-choose-tr', pool);
    expect(playable).toHaveLength(4);
    const small = pool.slice(0, 2);
    expect(getPlayableSentencePool('sentence-choose-tr', small)).toHaveLength(0);
  });
});

describe('odak ifade kontrolü', () => {
  it('odak ifade tam bir kez geçiyorsa böler', () => {
    const sentence = makeSentence('f', 'Minä sanoin: "Tulen huomenna.", hän sanoi.', 'x', 'Tulen huomenna');
    const split = getSentenceFocusSplit(sentence);
    expect(split).toEqual({ before: 'Minä sanoin: "', focus: 'Tulen huomenna', after: '.", hän sanoi.' });
  });

  it('odak ifade boşsa veya birden çok kez geçiyorsa geçersizdir', () => {
    expect(getSentenceFocusSplit(makeSentence('g', 'Hei hei.', 'x', null))).toBeNull();
    expect(getSentenceFocusSplit(makeSentence('h', 'heipä hei, hei.', 'x', 'hei'))).toBeNull();
  });

  it('yanlış odaklar benzersiz ve kendi cümlesinde geçer olmalıdır', () => {
    const target = makeSentence('t', 'Minä rakastan suomi kirjallisuutta.', 'x', 'rakastan');
    const others = [
      makeSentence('o1', 'Hän rakastaa talvea.', 'x', 'rakastaa'),
      makeSentence('o2', 'Me rakastamme kesää.', 'x', 'rakastamme'),
      makeSentence('o3', 'He rakastavat syksyä.', 'x', 'rakastavat'),
      makeSentence('o4', 'Sinä rakastat kevättä.', 'x', 'rakastat'),
    ];
    const distractors = buildSentenceFocusDistractors(target, others);
    expect(distractors).toHaveLength(3);
    expect(new Set(distractors).size).toBe(3);
  });

  it('yeterli benzersiz yanlış odak yoksa null döner', () => {
    const target = makeSentence('t2', 'Minä rakastan suomea.', 'x', 'rakastan');
    expect(buildSentenceFocusDistractors(target, [target])).toBeNull();
  });
});
