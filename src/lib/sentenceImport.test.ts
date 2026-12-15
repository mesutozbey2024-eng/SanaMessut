import { describe, expect, it } from 'vitest';
import { parseSentenceCsv, parseSentenceImportFile, guessSentenceMapping, buildSentenceImportPreview } from '@/lib/sentenceImport';
import { createSentenceFileBlob } from '@/lib/sentenceExport';
import type { Sentence, SentenceList } from '@/lib/sentences';

const NOW = '2026-12-15T10:00:00.000Z';

const lists: SentenceList[] = [
  { id: 'l1', name: 'Peruskäsitteitä', position: 0, created_at: NOW },
  { id: 'l2', name: 'Aramızda', position: 1, created_at: NOW },
];

function makeSentence(id: string, finnish: string, turkish: string, overrides: Partial<Sentence> = {}): Sentence {
  return {
    id,
    finnish,
    turkish,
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
    ...overrides,
  };
}

describe('CSV ayrıştırma', () => {
  it('noktalı virgül ayraçlı CSV başlıkla okunur', () => {
    const table = parseSentenceImportFile('finnish;turkish\nHei;Moi', 'csv');
    expect(table.headers).toEqual(['finnish', 'turkish']);
    expect(table.rows).toEqual([['Hei', 'Moi']]);
  });

  it('virgül ayraçlı CSV otomatik tanınır', () => {
    const table = parseSentenceCsv('finnish,turkish,list\nHei,Moi,"Aramızda"');
    expect(table.rows[0]).toEqual(['Hei', 'Moi', 'Aramızda']);
  });

  it('tırnak içindeki ayraç ve satır sonu korunur', () => {
    const table = parseSentenceCsv('finnish;turkish\n"Minä sanoin: ""Tulen huomenna; ehkä.""";anlam\n"satır1\nsatır2";anlam2');
    expect(table.rows[0][0]).toBe('Minä sanoin: "Tulen huomenna; ehkä."');
    expect(table.rows[1][0]).toBe('satır1\nsatır2');
  });

  it('kapanmamış tırnak hata verir', () => {
    expect(() => parseSentenceCsv('finnish;turkish\n"bozuk')).toThrow();
  });

  it('BOM temizlenir', () => {
    const table = parseSentenceCsv('\uFEFFfinnish;turkish\nHei;Moi');
    expect(table.rows).toHaveLength(1);
  });
});

describe('JSON içe aktarma', () => {
  it('dizi biçimi okunur', () => {
    const table = parseSentenceImportFile(JSON.stringify([{ finnish: 'Hei', turkish: 'Moi' }]), 'json');
    expect(table.rows).toEqual([['Hei', 'Moi', '', '', '']]);
  });

  it('sentences sarmalayıcısı ve tüm alanlar okunur', () => {
    const table = parseSentenceImportFile(
      JSON.stringify({ sentences: [{ finnish: 'A', turkish: 'B', grammar_note: 'not', focus_expression: 'odak', list: 'Peruskäsitteitä' }] }),
      'json',
    );
    expect(table.rows[0]).toEqual(['A', 'B', 'not', 'odak', 'Peruskäsitteitä']);
  });

  it('geçersiz JSON hata verir', () => {
    expect(() => parseSentenceImportFile('{bozuk', 'json')).toThrow();
  });
});

describe('alan eşleştirme', () => {
  it('başlıklardan beş alan tahmin edilir', () => {
    const mapping = guessSentenceMapping(['finnish', 'turkish', 'grammar_note', 'focus_expression', 'list']);
    expect(mapping).toEqual({ finnish: 0, turkish: 1, grammar_note: 2, focus_expression: 3, list: 4 });
  });

  it('Türkçe başlıklar tanınır', () => {
    const mapping = guessSentenceMapping(['Fince cümle', 'Türkçe anlamı', 'Dilbilgisi notu', 'Odak ifade', 'Cümle Listesi']);
    expect(mapping).toEqual({ finnish: 0, turkish: 1, grammar_note: 2, focus_expression: 3, list: 4 });
  });

  it('başlıksız veride konumsal fallback kullanılır', () => {
    const mapping = guessSentenceMapping(['Sütun 1', 'Sütun 2']);
    expect(mapping).toEqual({ finnish: 0, turkish: 1 });
  });
});

describe('önizleme', () => {
  it('not ve odak alanları kayıpsız taşınır', () => {
    const table = parseSentenceImportFile(
      JSON.stringify([{ finnish: 'Hei', turkish: 'Moi', grammar_note: 'not; nokta', focus_expression: 'odak', list: 'Peruskäsitteitä' }]),
      'json',
    );
    const rows = buildSentenceImportPreview(table, guessSentenceMapping(table.headers), { listId: null }, [], lists);
    expect(rows[0].status).toBe('ready');
    expect(rows[0].values?.grammar_note).toBe('not; nokta');
    expect(rows[0].values?.focus_expression).toBe('odak');
    expect(rows[0].values?.list_id).toBe('l1');
  });

  it('bilinmeyen liste adı hatalı işaretlenir', () => {
    const table = { headers: ['finnish', 'turkish', 'list'], rows: [['Hei', 'Moi', 'YokOyleListe']] };
    const rows = buildSentenceImportPreview(table, guessSentenceMapping(table.headers), { listId: null }, [], lists);
    expect(rows[0].status).toBe('invalid');
    expect(rows[0].issues[0]).toContain('Liste bulunamadı');
  });

  it('liste sütunu yoksa varsayılan liste kullanılır; seçilmezse uyarı üretilir', () => {
    const table = { headers: ['finnish', 'turkish'], rows: [['Hei', 'Moi']] };
    const mapping = guessSentenceMapping(table.headers);
    const withDefault = buildSentenceImportPreview(table, mapping, { listId: 'l2' }, [], lists);
    expect(withDefault[0].values?.list_id).toBe('l2');
    const withoutDefault = buildSentenceImportPreview(table, mapping, { listId: null }, [], lists);
    expect(withoutDefault[0].issues).toContain('Liste seçilmedi');
  });

  it('dosya içi ve veritabanı mükerrerleri ayırt edilir', () => {
    const table = { headers: ['finnish', 'turkish'], rows: [['Hei', 'Moi'], ['hei', 'moi'], ['Uusi lause', 'yeni']] };
    const mapping = guessSentenceMapping(table.headers);
    const existing = [makeSentence('x', 'Hei', 'eski')];
    const rows = buildSentenceImportPreview(table, mapping, { listId: 'l1' }, existing, lists);
    expect(rows[0].status).toBe('duplicate');
    expect(rows[1].status).toBe('duplicate');
    expect(rows[2].status).toBe('ready');  });
});

describe('dışa aktarma ve round-trip', () => {
  const data = [
    makeSentence('s1', 'Minä sanoin: "Tulen huomenna; ehkä."', '"Yarın; belki geleceğim" dedim.', { list_id: 'l1', grammar_note: 'not; ille', focus_expression: 'huomenna' }),
    makeSentence('s2', 'Toinen lause.', 'İkinci cümle.', { list_id: null, grammar_note: null, focus_expression: null }),
  ];
  const allFields = ['finnish', 'turkish', 'list', 'grammar_note', 'focus_expression'] as const;

  it('CSV round-trip tüm alanları korur', async () => {
    const blob = await createSentenceFileBlob(data, [...allFields], 'csv', lists);
    const table = parseSentenceImportFile(await blob.text(), 'csv');
    const rows = buildSentenceImportPreview(table, guessSentenceMapping(table.headers), { listId: 'l1' }, [], lists);
    expect(rows.every((row) => row.status === 'ready')).toBe(true);
    expect(rows[0].values?.finnish).toBe(data[0].finnish);
    expect(rows[0].values?.turkish).toBe(data[0].turkish);
    expect(rows[0].values?.list_id).toBe('l1');
    expect(rows[0].values?.grammar_note).toBe('not; ille');
    expect(rows[0].values?.focus_expression).toBe('huomenna');
    expect(rows[1].values?.list_id).toBe('l1');
    expect(rows[1].values?.grammar_note).toBeNull();
  });

  it('JSON round-trip tüm alanları korur', async () => {
    const blob = await createSentenceFileBlob(data, [...allFields], 'json', lists);
    const table = parseSentenceImportFile(await blob.text(), 'json');
    const rows = buildSentenceImportPreview(table, guessSentenceMapping(table.headers), { listId: 'l1' }, [], lists);
    expect(rows.every((row) => row.status === 'ready')).toBe(true);
    expect(rows[0].values?.finnish).toBe(data[0].finnish);
    expect(rows[0].values?.grammar_note).toBe('not; ille');
    expect(rows[1].values?.focus_expression).toBeNull();
  });

  it('TXT yalnızca Fince ve Türkçe alanlarını destekler, boş sütun kaydırmaz', async () => {
    const blob = await createSentenceFileBlob(data, [...allFields], 'txt', lists);
    const text = await blob.text();
    const lines = text.split('\n');
    expect(lines[0]).toBe('Minä sanoin: "Tulen huomenna; ehkä." | "Yarın; belki geleceğim" dedim.');
    expect(lines[1]).toBe('Toinen lause. | İkinci cümle.');
  });
});
