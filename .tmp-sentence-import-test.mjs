/* Geçici doğrulama betiği: ayrıştırıcıları özel karakterli verilerle çalıştırır. Silinir. */
import { execSync } from 'node:child_process';

const bundle = '/tmp/sentence-import-bundle.mjs';
execSync(
  `npx esbuild src/lib/sentenceImport.ts src/lib/sentenceExport.ts --bundle --format=esm --outdir=/tmp/sib --entry-names=[name]`,
  { stdio: 'pipe' },
);

const imp = await import('/tmp/sib/sentenceImport.js');
const exp = await import('/tmp/sib/sentenceExport.js');

let failures = 0;
const check = (name, cond, detail = '') => {
  if (!cond) failures += 1;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` -> ${detail}`}`);
};

const lists = [
  { id: 'l1', name: 'Peruskäsitteitä' },
  { id: 'l2', name: 'Aramızda' },
];

// 1) CSV noktalı virgül + tırnak içi ; , satır sonu + özel karakterler
const csvFi = 'Minä sanoin: "Tulen huomenna; ehkä."';
const csvFiQuoted = `"${csvFi.replace(/"/g, '""')}"`;
const csvText = `\uFEFFFince cümle;Türkçe anlamı;Cümle Listesi;Dilbilgisi notu;Odak ifade\r\n${csvFiQuoted};"Evet; hayır","Peruskäsitteitä","not: def。","öd: a; b"\r\nTulen myöhässä;"Geç gelirim; üzülürüm",Aramızda,,""`;
const csv = imp.parseSentenceCsv(csvText);
check('csv header found', csv.headers[0] === 'Fince cümle' && csv.rows.length === 2, JSON.stringify(csv.headers));
check('csv finnish quote preserved', csv.rows[0][0] === csvFi, JSON.stringify(csv.rows[0][0]));
check('csv semicolon-in-quotes', csv.rows[1][1] === 'Geç gelirim; üzülürüm', JSON.stringify(csv.rows[1][1]));
const csvPrev = imp.buildSentenceImportPreview(
  csv,
  imp.guessSentenceMapping(csv.headers),
  { listId: null },
  [],
  lists,
);
check('csv preview ready count', csvPrev.filter((r) => r.status === 'ready').length === 2, JSON.stringify(csvPrev.map((r) => [r.status, r.issues])));
check('csv list mapped', csvPrev[0].values?.list_id === 'l1', String(csvPrev[0].values?.list_id));
check('csv note kept', csvPrev[0].values?.grammar_note === 'not: def。', JSON.stringify(csvPrev[0].values?.grammar_note));
check('csv focus kept', csvPrev[0].values?.focus_expression === 'öd: a; b', JSON.stringify(csvPrev[0].values?.focus_expression));
check('csv empty focus null', csvPrev[1].values?.focus_expression === null, JSON.stringify(csvPrev[1].values?.focus_expression));

// 2) Virgül ayraçlı CSV
const commaCsv = 'finnish,turkish,list\nHei,Moi,"Aramızda"';
const parsedComma = imp.parseSentenceCsv(commaCsv);
check('comma separator', parsedComma.rows.length === 1 && parsedComma.rows[0][2] === 'Aramızda', JSON.stringify(parsedComma.rows));

// 3) Tırnak içi gerçek satır sonu
const nlCsv = 'finnish;turkish\n"birinci satır\nikinci satır";"anlam"';
const parsedNl = imp.parseSentenceCsv(nlCsv);
check('newline in quotes', parsedNl.rows[0][0] === 'birinci satır\nikinci satır', JSON.stringify(parsedNl.rows));

// 4) Liste bulunamadı + 'Liste seçilmedi' sorunu
const missingListTable = { headers: ['finnish', 'turkish', 'list'], rows: [['Hei', 'Moi', 'YokSuchListe']] };
const missingPrev = imp.buildSentenceImportPreview(
  missingListTable,
  imp.guessSentenceMapping(missingListTable.headers),
  { listId: null },
  [],
  lists,
);
check('unknown list flagged', missingPrev[0].status === 'invalid' && missingPrev[0].issues[0].startsWith('Liste bulunamadı'), JSON.stringify(missingPrev[0]));

const noListTable = { headers: ['finnish', 'turkish'], rows: [['Hei', 'Moi']] };
const noListPrev = imp.buildSentenceImportPreview(
  noListTable,
  imp.guessSentenceMapping(noListTable.headers),
  { listId: null },
  [],
  lists,
);
check('missing default list flagged', noListPrev[0].issues.includes('Liste seçilmedi'), JSON.stringify(noListPrev[0]));
const withDefault = imp.buildSentenceImportPreview(
  noListTable,
  imp.guessSentenceMapping(noListTable.headers),
  { listId: 'l2' },
  [],
  lists,
);
check('default list used', withDefault[0].values?.list_id === 'l2', String(withDefault[0].values?.list_id));

// 5) JSON: list + not + odak alanları
const jsonText = JSON.stringify({
  sentences: [
    { finnish: 'Minä sanoin: "Hei."', turkish: '"Merhaba" dedim.', grammar_note: 'not; nokta', focus_expression: 'odak', list: 'Peruskäsitteitä' },
    { finnish: 'Toinen.', turkish: 'İkinci.' },
  ],
});
const parsedJson = imp.parseSentenceImportFile(jsonText, 'json');
const jsonPrev = imp.buildSentenceImportPreview(
  parsedJson,
  imp.guessSentenceMapping(parsedJson.headers),
  { listId: 'l1' },
  [],
  lists,
);
check('json ready count', jsonPrev.filter((r) => r.status === 'ready').length === 2, JSON.stringify(jsonPrev.map((r) => [r.status, r.issues])));
check('json list resolved', jsonPrev[0].values?.list_id === 'l1', String(jsonPrev[0].values?.list_id));
check('json default list', jsonPrev[1].values?.list_id === 'l1', String(jsonPrev[1].values?.list_id));
check('json note kept', jsonPrev[0].values?.grammar_note === 'not; nokta', JSON.stringify(jsonPrev[0].values?.grammar_note));
check('json focus kept', jsonPrev[0].values?.focus_expression === 'odak', JSON.stringify(jsonPrev[0].values?.focus_expression));

// 6) TXT yalnız fince + türkçe dışa aktarım, boş hücre filtresi yok
const sentenceList = [
  {
    id: 's1', finnish: 'Minä sanoin: "Tulen huomenna; ehkä."', turkish: '"Yarın; belki geleceğim" dedim.',
    list_id: 'l1', grammar_note: null, focus_expression: null, image_url: null, image_source: null,
    image_credit: null, is_favorite: false, learning_status: 'not_studied', learning_status_manual: false,
    completed_game_types: [], game_progress: {}, correct_count: 0, wrong_count: 0, review_count: 0,
    learned_at: null, last_studied_at: null, deleted_at: null, created_at: '', updated_at: '',
  },
  {
    id: 's2', finnish: 'Toinen lause.', turkish: 'İkinci cümle.',
    list_id: null, grammar_note: 'not', focus_expression: 'odak', image_url: null, image_source: null,
    image_credit: null, is_favorite: false, learning_status: 'not_studied', learning_status_manual: false,
    completed_game_types: [], game_progress: {}, correct_count: 0, wrong_count: 0, review_count: 0,
    learned_at: null, last_studied_at: null, deleted_at: null, created_at: '', updated_at: '',
  },
];
const txtBlob = await exp.createSentenceFileBlob(
  sentenceList,
  ['finnish', 'turkish', 'list', 'grammar_note', 'focus_expression'],
  'txt',
  lists,
);
const txt = await txtBlob.text();
const txtLines = txt.split('\n');
check('txt two columns', txtLines[0] === 'Minä sanoin: "Tulen huomenna; ehkä." | "Yarın; belki geleceğim" dedim.', JSON.stringify(txtLines[0]));
check('txt line2 keeps pipe position', txtLines[1] === 'Toinen lause. | İkinci cümle.', JSON.stringify(txtLines[1]));
check('txt drops empty-column loss', !txtLines[1].includes('not | odak'), JSON.stringify(txtLines[1]));

// 7) Round-trip: CSV dışa aktar -> yeniden içe aktar
const allFields = ['finnish', 'turkish', 'list', 'grammar_note', 'focus_expression'];
const csvBlob = await exp.createSentenceFileBlob(sentenceList, allFields, 'csv', lists);
const csvBack = imp.parseSentenceImportFile(await csvBlob.text(), 'csv');
const csvBackPrev = imp.buildSentenceImportPreview(
  csvBack,
  imp.guessSentenceMapping(csvBack.headers),
  { listId: null },
  [],
  lists,
);
check('roundtrip csv ready', csvBackPrev.every((r) => r.status === 'ready'), JSON.stringify(csvBackPrev.map((r) => [r.status, r.issues])));
check('roundtrip csv finnish', csvBackPrev[0].values?.finnish === sentenceList[0].finnish, JSON.stringify(csvBackPrev[0].values));
check('roundtrip csv turkish', csvBackPrev[0].values?.turkish === sentenceList[0].turkish, JSON.stringify(csvBackPrev[0].values));
check('roundtrip csv list', csvBackPrev[0].values?.list_id === 'l1', String(csvBackPrev[0].values?.list_id));
check('roundtrip csv note', csvBackPrev[1].values?.grammar_note === 'not', JSON.stringify(csvBackPrev[1].values?.grammar_note));
check('roundtrip csv focus', csvBackPrev[1].values?.focus_expression === 'odak', JSON.stringify(csvBackPrev[1].values?.focus_expression));

// 8) Round-trip: JSON dışa aktar -> yeniden içe aktar
const jsonBlob = await exp.createSentenceFileBlob(sentenceList, allFields, 'json', lists);
const jsonBack = imp.parseSentenceImportFile(await jsonBlob.text(), 'json');
const jsonBackPrev = imp.buildSentenceImportPreview(
  jsonBack,
  imp.guessSentenceMapping(jsonBack.headers),
  { listId: null },
  [],
  lists,
);
check('roundtrip json ready', jsonBackPrev.every((r) => r.status === 'ready'), JSON.stringify(jsonBackPrev.map((r) => [r.status, r.issues])));
check('roundtrip json finnish', jsonBackPrev[0].values?.finnish === sentenceList[0].finnish, JSON.stringify(jsonBackPrev[0].values));
check('roundtrip json note/focus', jsonBackPrev[1].values?.grammar_note === 'not' && jsonBackPrev[1].values?.focus_expression === 'odak', JSON.stringify(jsonBackPrev[1].values));

// 9) Kapanmamış tırnak hatası
let unclosedThrew = false;
try {
  imp.parseSentenceCsv('finnish;turkish\n"bozuk; kayıt');
} catch {
  unclosedThrew = true;
}
check('unclosed quote throws', unclosedThrew);

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
