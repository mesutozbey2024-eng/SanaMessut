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
    getBridge()?.prepare();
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
      w.__SystemTtsResult = (id, ok, error) => {
        if (id !== callbackId) return;
        w.__SystemTtsResult = undefined;
        if (error) console.warn(`[Sistem TTS] ${error}`);
        resolve();
      };
      bridge.speak(text, languageTag, rate, callbackId);
      // Motor hiç yanıt vermezse 30 sn sonrapromise'i serbest bırak.
      window.setTimeout(() => {
        w.__SystemTtsResult = undefined;
        resolve();
      }, 30000);
    });
  });
}

export function systemStopSpeech(): void {
  getBridge()?.stop();
}
