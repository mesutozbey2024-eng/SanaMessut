// Android WebView içinde sistem TTS motoruna (Kullanıcı Ayarlar'ndan seçilen varsayılan motor)
// erişim köprüsü. Web tarayıcısında köprü yoksa web speech synthesis kullanılmaya devam eder.

export interface SystemTtsStatus {
  available: boolean;
}

let checked = false;
let bridgeAvailable = false;
let readySignal: Promise<boolean> | null = null;

interface SystemTtsBridge {
  prepare(): void;
  isReady(): boolean;
  speak(text: string, languageTag: string, rate: number, callbackId: string): void;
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

export function systemSpeak(
  text: string,
  languageTag: string,
  rate: number,
): Promise<void> {
  return new Promise((resolve) => {
    const bridge = getBridge();
    if (!bridge) {
      resolve();
      return;
    }
    void waitForReady().then((ready) => {
      if (!ready) {
        resolve();
        return;
      }
      const callbackId = `tts-${Date.now()}-${callbackCounter++}`;
      const w = window as unknown as {
        __SystemTtsResult?: (id: string, ok: boolean, error: string | null) => void;
      };
      let settled = false;
      let timeoutId: number | null = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        if (w.__SystemTtsResult === handler) w.__SystemTtsResult = undefined;
        resolve();
      };
      const handler = (id: string, _ok: boolean, error: string | null) => {
        if (id !== callbackId) return;
        if (error) console.warn(`[Sistem TTS] ${error}`);
        finish();
      };
      w.__SystemTtsResult = handler;
      bridge.speak(text, languageTag, rate, callbackId);
      // Konuşma genelde 30 sn'den kısa sürer; takılan isteği kurtarmak için
      // zaman aşımını düşürdük ve sessizce bıraktık (kuyruk ilerlemesini
      // bekleyen arayüz kilitlenmesin diye).
      timeoutId = window.setTimeout(finish, 30000);
    });
  });
}

export function systemStopSpeech(): void {
  getBridge()?.stop();
}
