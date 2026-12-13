import { sortByAlphabet } from '@/lib/wordSort';
import type { SentenceList } from '@/lib/sentences';

export type SentenceListSortMode = 'manual' | 'alphabetical' | 'alphabetical_desc';

export const SENTENCE_LIST_SORT_KEY = 'sanamessut.sentenceListSort';

export const SENTENCE_LIST_SORT_OPTIONS: { value: SentenceListSortMode; label: string }[] = [
  { value: 'manual', label: 'Varsayılan sıralama' },
  { value: 'alphabetical', label: "A'dan Z'ye (Alfabetik)" },
  { value: 'alphabetical_desc', label: "Z'den A'ya (Ters Alfabetik)" },
];

export function orderSentenceLists(lists: SentenceList[], mode: SentenceListSortMode): SentenceList[] {
  if (mode === 'alphabetical') return sortByAlphabet(lists, (list) => list.name, 'turkish');
  if (mode === 'alphabetical_desc') {
    return [...lists].sort((a, b) => b.name.localeCompare(a.name, 'tr-TR'));
  }
  return [...lists].sort((a, b) => a.position - b.position);
}
