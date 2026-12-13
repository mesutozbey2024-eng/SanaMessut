import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, LogOut, GraduationCap, Settings, Trash2, RotateCcw, ChevronDown, MessageSquareText, type LucideIcon } from 'lucide-react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import ConfirmModal from '@/components/ConfirmModal';
import StickyHeader from '@/components/StickyHeader';
import { AppHeaderProvider, type AppHeaderState } from '@/contexts/AppHeaderContext';
import { closeTopLayer } from '@/lib/modalStack';

import { useAuth } from '@/contexts/AuthContext';
import { useLibrary } from '@/contexts/LibraryContext';
import { useSentences } from '@/contexts/SentenceContext';
import { useAutoPickVoices } from '@/hooks/useSpeechSettings';
import { describeError } from '@/lib/errors';

export type TabId = 'games' | 'categories' | 'sentences' | 'settings';

interface Tab {
  id: TabId;
  label: string;
  icon: LucideIcon;
}

export const TABS: Tab[] = [
  { id: 'games', label: 'Oyunlar', icon: GraduationCap },
  { id: 'categories', label: 'Kelimeler', icon: BookOpen },
  { id: 'sentences', label: 'Cümleler', icon: MessageSquareText },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

const TAB_TITLES: Record<TabId, string> = {
  games: 'Oyunlar',
  categories: 'Kelimeler',
  sentences: 'Cümleler',
  settings: 'Ayarlar',
};

interface AppShellProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  children: ReactNode;
}

export default function AppShell({ activeTab, onTabChange, children }: AppShellProps) {
  const [pageHeader, setPageHeader] = useState<AppHeaderState | null>(null);
  const updatePageHeader = (next: AppHeaderState | null) => {
    setPageHeader((current) => (
      current?.title === next?.title &&
      current?.onBack === next?.onBack &&
      current?.hideChrome === next?.hideChrome
        ? current
        : next
    ));
  };
  useAutoPickVoices();
  const hideChrome = pageHeader?.hideChrome ?? false;

  // Telefonun sistem geri tuşu: üstteki geri tuşuyla aynı hiyerarşiyi izler.
  // 1) Aktif sayfanın geri işlemi varsa (oyun, kelime listesi vb.) onu yap.
  // 2) Sayfa içinde açık panel/ayar varsa onu kapat.
  // 3) Listeler/Kelimeler veya Ayarlar ana ekranındaysa Oyunlar menüsüne dön.
  // 4) Oyunlar ana menüsünde uygulamadan çık.
  const backRef = useRef<(() => void) | null>(null);
  backRef.current = pageHeader?.onBack ?? null;

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const onTabChangeRef = useRef(onTabChange);
  onTabChangeRef.current = onTabChange;

  const handleRootBack = () => {
    if (activeTabRef.current !== 'games') {
      onTabChangeRef.current('games');
      return true;
    }
    return false;
  };

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void import('@capacitor/app').then(({ App }) => {
      if (cancelled) return;
      const listener = App.addListener('backButton', () => {
        // Önce en üstteki açık panel/modal kapanır; sonra sayfa geri gider.
        if (closeTopLayer()) return;
        if (backRef.current) {
          backRef.current();
          return;
        }
        if (handleRootBack()) return;
        void CapacitorApp.exitApp();
      });
      listener.then((handle) => { if (cancelled) { void handle.remove(); } else { cleanup = () => { void handle.remove(); }; } });
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  // Tarayıcı/PWA tarafında sistem geri tuşu sayfa geçmişi üzerinden gelir.
  // Her panel/sekme/alt sayfa için bir geçmiş kaydı tutulur: panel kapanınca
  // katman bir geçmiş kaydını yeniden doldurur ki sayfa geçmişi tüketilmesin.
  const historyDepthRef = useRef(0);
  const programmaticPopRef = useRef(false);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    const onPopState = () => {
      if (programmaticPopRef.current) {
        programmaticPopRef.current = false;
        return;
      }
      historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      if (closeTopLayer()) {
        // Panel kapandı; sayfa geçmişini eski haline getirmek için kayıt ekleyin.
        window.history.pushState({ smNav: 'layer' }, '');
        historyDepthRef.current += 1;
        return;
      }
      if (backRef.current) {
        backRef.current();
        return;
      }
      handleRootBack();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const hasPageBack = !!pageHeader?.onBack;

  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    const desired = (activeTab !== 'games' ? 1 : 0) + (hasPageBack ? 1 : 0);
    const current = historyDepthRef.current;
    if (desired === current) return;
    if (desired > current) {
      for (let i = current; i < desired; i += 1) window.history.pushState({ smNav: i + 1 }, '');
      historyDepthRef.current = desired;
    } else {
      programmaticPopRef.current = true;
      window.history.go(desired - current);
      historyDepthRef.current = desired;
    }
  }, [activeTab, hasPageBack]);

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const previousRootOverscroll = root.style.overscrollBehavior;
    const previousBodyOverscroll = body.style.overscrollBehavior;

    if (hideChrome) {
      root.classList.add('overflow-hidden', 'overscroll-none');
      body.classList.add('overflow-hidden', 'overscroll-none');
      root.style.overscrollBehavior = 'none';
      body.style.overscrollBehavior = 'none';
    }

    return () => {
      root.classList.remove('overflow-hidden', 'overscroll-none');
      body.classList.remove('overflow-hidden', 'overscroll-none');
      root.style.overscrollBehavior = previousRootOverscroll;
      body.style.overscrollBehavior = previousBodyOverscroll;
    };
  }, [hideChrome]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <AppHeaderProvider value={updatePageHeader}>
        {!hideChrome && <StickyHeader title={pageHeader?.title ?? TAB_TITLES[activeTab]} onBack={pageHeader?.onBack} />}

        {!hideChrome && (
          <nav className="hidden border-b border-slate-200 bg-white/95 md:block" aria-label="Ana menü">
            <div className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-6 py-3">
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition ${
                      isActive ? 'bg-blue-100 text-blue-800' : 'text-slate-600 hover:bg-blue-50 hover:text-blue-800'
                    }`}
                  >
                    <tab.icon className="h-4.5 w-4.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        <main
          className={hideChrome
            ? 'w-full max-w-none overflow-hidden p-0'
            : 'mx-auto max-w-6xl px-4 pb-24 pt-4 sm:px-6 md:pb-10 md:pt-6'}
        >
          {children}
        </main>
      </AppHeaderProvider>

      {!hideChrome && <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden"
        aria-label="Ana menü"
      >
        <div className="mx-auto grid min-h-12 max-w-md grid-cols-4 px-2 pb-[calc(var(--safe-area-inset-bottom)+1px)]">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-0 text-[11px] font-semibold transition ${
                  isActive ? 'text-blue-800' : 'text-blue-600 hover:text-blue-800'
                }`}
              >
                <span className={`flex h-6 w-12 items-center justify-center rounded-full transition ${isActive ? 'bg-blue-100' : ''}`}>
                  <tab.icon className="h-4.5 w-4.5" />
                </span>
                <span className="leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>}
    </div>
  );
}

export function SettingsPage() {
  const { user, signOut } = useAuth();
  const { getDeletedWords, restoreWord, restoreWords, permanentlyDeleteWord, permanentlyDeleteWords } = useLibrary();
  const { deletedSentences, restoreSentence, permanentlyDeleteSentence, permanentlyDeleteSentences } = useSentences();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [recycleOpen, setRecycleOpen] = useState(false);
  const [recycleError, setRecycleError] = useState<string | null>(null);
  const [confirmPurge, setConfirmPurge] = useState<string | null>(null);
  const [confirmPurgeMany, setConfirmPurgeMany] = useState<string[] | null>(null);
  const [sentenceRecycleOpen, setSentenceRecycleOpen] = useState(false);
  const [sentenceRecycleError, setSentenceRecycleError] = useState<string | null>(null);
  const [confirmSentencePurge, setConfirmSentencePurge] = useState<string | null>(null);
  const [confirmSentencePurgeMany, setConfirmSentencePurgeMany] = useState<string[] | null>(null);

  const deletedWords = getDeletedWords();

  const handleSignOut = async () => {
    setSignOutError(null);
    try {
      await signOut();
    } catch (err) {
      setSignOutError(describeError(err));
    }
  };

  const handleRestore = async (id: string) => {
    setRecycleError(null);
    try {
      await restoreWord(id);
    } catch (err) {
      setRecycleError(describeError(err));
    }
  };

  const handlePurge = async (id: string) => {
    setRecycleError(null);
    try {
      await permanentlyDeleteWord(id);
      setConfirmPurge(null);
    } catch (err) {
      setRecycleError(describeError(err));
    }
  };

  const handleRestoreMany = async (ids: string[]) => {
    setRecycleError(null);
    try {
      await restoreWords(ids);
    } catch (err) {
      setRecycleError(describeError(err));
    }
  };

  const handlePurgeMany = async (ids: string[]) => {
    setRecycleError(null);
    try {
      await permanentlyDeleteWords(ids);
      setConfirmPurgeMany(null);
    } catch (err) {
      setRecycleError(describeError(err));
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <img src="/icons/icon-192.png" alt="" aria-hidden="true" className="h-10 w-10 rounded-xl" />
          <span className="text-xl font-bold text-slate-900">SanaMessut</span>
        </div>

        <div className="rounded-xl bg-slate-50 px-4 py-3">
          <p className="text-xs font-medium text-slate-500">Oturum açmış hesap</p>
          <p className="truncate text-sm font-semibold text-slate-900">{user?.email ?? 'Bilinmiyor'}</p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" />
          Çıkış yap
        </button>
        {signOutError && (
          <p role="alert" className="text-sm text-rose-700">{signOutError}</p>
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setRecycleOpen((open) => !open)}
          aria-expanded={recycleOpen}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50"
        >
          <span className="inline-flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Trash2 className="h-5 w-5" />
            </span>
            <span>
              <span className="block font-bold text-slate-900">Geri Dönüşüm Kutusu</span>
              <span className="block text-sm text-slate-500">
                {deletedWords.length > 0 ? `${deletedWords.length} silinmiş kelime` : 'Silinmiş kelime yok'}
              </span>
            </span>
          </span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition ${recycleOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {recycleOpen && (
          <div className="border-t border-slate-100 p-4 sm:p-5">
            {deletedWords.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                Geri dönüşüm kutusu boş. Sildiğiniz kelimeler burada görünür ve istediğinizde geri yükleyebilirsiniz.
              </p>
            ) : (
              <div className="space-y-2">
                {deletedWords.map((word) => (
                  <div
                    key={word.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{word.finnish}</p>
                      <p className="truncate text-sm text-slate-500">{word.turkish}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRestore(word.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
                      >
                        <RotateCcw className="h-4 w-4" /> Geri yükle
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmPurge(word.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        <Trash2 className="h-4 w-4" /> Kalıcı sil
                      </button>
                    </div>
                  </div>
                ))}
                {deletedWords.length > 1 && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleRestoreMany(deletedWords.map((word) => word.id))}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
                    >
                      <RotateCcw className="h-4 w-4" /> Tümünü geri yükle
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPurgeMany(deletedWords.map((word) => word.id))}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" /> Tümünü kalıcı sil
                    </button>
                  </div>
                )}
                {recycleError && (
                  <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{recycleError}</p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {confirmPurge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Kalıcı olarak sil</h2>
            <p className="mt-2 text-sm text-slate-600">
              Bu kelime kalıcı olarak silinecek ve geri yüklenemeyecek. Emin misiniz?
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmPurge(null)}
                className="rounded-xl border border-slate-300 px-5 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Vazgeç
              </button>
              <button
                type="button"
                onClick={() => handlePurge(confirmPurge)}
                className="rounded-xl bg-rose-600 px-5 py-2.5 font-semibold text-white transition hover:bg-rose-700"
              >
                Evet, kalıcı sil
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmPurgeMany && (
        <ConfirmModal
          title="Tümünü kalıcı olarak sil"
          message={`${confirmPurgeMany.length} kelime kalıcı olarak silinecek ve geri yüklenemeyecek. Emin misiniz?`}
          confirmLabel="Evet, tümünü kalıcı sil"
          onConfirm={() => handlePurgeMany(confirmPurgeMany)}
          onClose={() => setConfirmPurgeMany(null)}
        />
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setSentenceRecycleOpen((open) => !open)}
          aria-expanded={sentenceRecycleOpen}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50"
        >
          <span className="inline-flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <Trash2 className="h-5 w-5" />
            </span>
            <span>
              <span className="block font-bold text-slate-900">Cümle Geri Dönüşüm Kutusu</span>
              <span className="block text-sm text-slate-500">
                {deletedSentences.length > 0 ? `${deletedSentences.length} silinmiş cümle` : 'Silinmiş cümle yok'}
              </span>
            </span>
          </span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition ${sentenceRecycleOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {sentenceRecycleOpen && (
          <div className="border-t border-slate-100 p-4 sm:p-5">
            {deletedSentences.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                Cümle geri dönüşüm kutusu boş. Sildiğiniz cümleler burada görünür ve istediğinizde geri yükleyebilirsiniz.
              </p>
            ) : (
              <div className="space-y-2">
                {deletedSentences.map((sentence) => (
                  <div
                    key={sentence.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{sentence.finnish}</p>
                      <p className="truncate text-sm text-slate-500">{sentence.turkish}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSentenceRecycleError(null);
                          void restoreSentence(sentence.id).catch((err) => setSentenceRecycleError(describeError(err)));
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
                      >
                        <RotateCcw className="h-4 w-4" /> Geri yükle
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmSentencePurge(sentence.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        <Trash2 className="h-4 w-4" /> Kalıcı sil
                      </button>
                    </div>
                  </div>
                ))}
                {deletedSentences.length > 1 && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSentenceRecycleError(null);
                        void Promise.all(deletedSentences.map((sentence) => restoreSentence(sentence.id)))
                          .catch((err) => setSentenceRecycleError(describeError(err)));
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-100"
                    >
                      <RotateCcw className="h-4 w-4" /> Tümünü geri yükle
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSentencePurgeMany(deletedSentences.map((sentence) => sentence.id))}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" /> Tümünü kalıcı sil
                    </button>
                  </div>
                )}
                {sentenceRecycleError && (
                  <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{sentenceRecycleError}</p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {confirmSentencePurge && (
        <ConfirmModal
          title="Cümleyi kalıcı olarak sil"
          message="Bu cümle kalıcı olarak silinecek ve geri yüklenemeyecek. Emin misiniz?"
          confirmLabel="Evet, kalıcı sil"
          tone="danger"
          onConfirm={async () => {
            setSentenceRecycleError(null);
            try {
              await permanentlyDeleteSentence(confirmSentencePurge);
              setConfirmSentencePurge(null);
            } catch (err) {
              setSentenceRecycleError(describeError(err));
              setConfirmSentencePurge(null);
            }
          }}
          onClose={() => setConfirmSentencePurge(null)}
        />
      )}

      {confirmSentencePurgeMany && (
        <ConfirmModal
          title="Tümünü kalıcı olarak sil"
          message={`${confirmSentencePurgeMany.length} cümle kalıcı olarak silinecek ve geri yüklenemeyecek. Emin misiniz?`}
          confirmLabel="Evet, tümünü kalıcı sil"
          tone="danger"
          onConfirm={async () => {
            setSentenceRecycleError(null);
            try {
              await permanentlyDeleteSentences(confirmSentencePurgeMany);
              setConfirmSentencePurgeMany(null);
            } catch (err) {
              setSentenceRecycleError(describeError(err));
              setConfirmSentencePurgeMany(null);
            }
          }}
          onClose={() => setConfirmSentencePurgeMany(null)}
        />
      )}

    </div>
  );
}
