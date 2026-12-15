// Android WebView içinde sistem TTS motoruna (Kullanıcı Ayarlar'ndan seçilen varsayılan motor)
// erişim köprüsü. Web tarayıcısında köprü yoksa web speech synthesis kullanılmaya devam eder.
// systemSpeak gerçek sonuç döndürür: yalnızca gerçek onDone durumunda true; başlatma
// hatası, desteklenmeyen dil/ses, seslendirme hatası, zaman aşımı ve iptal durumunda false.

export interface SystemTtsStatus {
  available: boolean;
}

let checked = false;
let bridgeAvailable = false;
let readySignal: Promise<boolean> | null = null;

interface SystemTtsBridge {
  prepare(): void;
  isReady(): boolean;
  speak(text: string, languageTag: string, rate: number, voiceName: string, callbackId: string): void;
  stop(): void;
}

function getBridge(): SystemTtsBridge | null {
  if (checked) return bridgeAvailable ? ((window as unknown as { SystemTts?: SystemTtsBridge }).SystemTts ?? null) : null;
  checked = true;
  const candidate = (window as unknown as { SystemTts?: SystemTtsBridge }).SystemTts;
  if (candidate && typeof candidate.speak === 'function') {
    bridgeAvailable = true;
    candidate.prepare();
  } else {
    bridgeAvailable = false;
  }
  return bridgeAvailable && candidate ? candidate : null;
}

export function isSystemTtsAvailable(): boolean {
  return getBridge() !== null;
}

function waitForReady(): Promise<boolean> {
  if (readySignal) return readySignal;
  const bridge = getBridge();
  if (bridge?.isReady()) return Promise.resolve(true);
  readySignal = new Promise<boolean>((resolve) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, 8000);
    (window as unknown as { __SystemTtsReady?: (ok: boolean) => void }).__SystemTtsReady = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      resolve(ok);
    };
    bridge?.prepare();
  });
  return readySignal;
}

let callbackCounter = 0;

// Dönüş değeri: konuşma gerçekten bittiyse (onDone) true. İptal (stop) durumunda
// false döner; çağıran taraf false'ta kuyruğu ilerletmemeli, böylece iptal edilen
// konuşma sonraki cümleyi otomatik başlatmaz.
export function systemSpeak(
  text: string,
  languageTag: string,
  rate: number,
  voiceName: string | null,
): Promise<boolean> {
  return new Promise((resolve) => {
    const bridge = getBridge();
    if (!bridge) {
      resolve(false);
      return;
    }
    void waitForReady().then((ready) => {
      if (!ready) {
        console.warn('[Sistem TTS] Motor başlatılamadı');
        resolve(false);
        return;
      }
      const callbackId = `tts-${Date.now()}-${callbackCounter++}`;
      const w = window as unknown as {
        __SystemTtsResult?: (id: string, ok: boolean, error: string | null) => void;
      };
      let settled = false;
      let timeoutId: number | null = null;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        w.__SystemTtsResult = undefined;
        resolve(ok);
      };
      w.__SystemTtsResult = (id, ok, error) => {
        if (id !== callbackId) return;
        if (error) console.warn(`[Sistem TTS] ${error}`);
        // Hata bildirimi gelen çağrılar başarısızlıktır; yalnızca hatasız onDone başarıdır.
        finish(ok && error === null);
      };
      bridge.speak(text, languageTag, rate, voiceName ?? '', callbackId);
      // Zaman aşımında başarı kabul edilmez: kesin olmayan durum false sayılır.
      timeoutId = window.setTimeout(() => {
        console.warn('[Sistem TTS] Zaman aşımı: konuşma tamamlanamadı');
        finish(false);
      }, 30000);
    });
  });
}

export function systemStopSpeech(): void {
  getBridge()?.stop();
}
