import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { GOOGLE_AI_SENTENCE_TRANSLATE_PROMPT, GOOGLE_AI_MODE_SEARCH_URL } from '@/lib/googleAiMode';

// Yalnızca Türkçe metin yapıştıran kullanıcı için: istem önceden doldurulur ve düzenlenebilir.
export default function GoogleAiSentenceTranslatePanel({ sourceText }: { sourceText?: string }) {
  const [prompt, setPrompt] = useState(GOOGLE_AI_SENTENCE_TRANSLATE_PROMPT);

  useEffect(() => {
    if (sourceText && sourceText.trim() !== '') {
      setPrompt(`${GOOGLE_AI_SENTENCE_TRANSLATE_PROMPT}\n\nMetin:\n${sourceText.trim()}`);
    }
  }, [sourceText]);

  const openAiMode = () => {
    window.open(`${GOOGLE_AI_MODE_SEARCH_URL}${encodeURIComponent(prompt)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={openAiMode}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-3 text-center text-sm font-semibold text-white transition hover:bg-slate-700"
      >
        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" /> Google AI Mode ile çevir
      </button>
      <details className="rounded-xl border border-slate-200 bg-white px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-slate-600">Yapay zekaya gönderilecek istemi düzenle</summary>
        <textarea
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          rows={8}
          className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
        <button
          type="button"
          onClick={() => setPrompt(GOOGLE_AI_SENTENCE_TRANSLATE_PROMPT)}
          className="mt-2 text-xs font-semibold text-blue-700 transition hover:text-blue-900"
        >
          Varsayılan isteme dön
        </button>
      </details>
    </div>
  );
}
