package com.sanamessut.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android'in sistem ayarlarından seçilen varsayılan TTS motorunu kullanan basit köprü.
 * Capacitor eklenti kaydı gerektirmez; WebView'e bir JavascriptInterface olarak bağlanır.
 * Belirli bir motoru/ses modelini zorlamaz: Locale ile dili belirtir, motoru sistem seçer.
 */
public class SystemTtsPlugin {

    private final Context context;
    private final WebView webView;
    private TextToSpeech tts;
    private final AtomicBoolean ready = new AtomicBoolean(false);
    private String pendingCallbackId = null;

    public SystemTtsPlugin(Context context, WebView webView) {
        this.context = context;
        this.webView = webView;
    }

    private void initTts() {
        if (tts != null) return;
        tts = new TextToSpeech(context, status -> {
            boolean ok = status == TextToSpeech.SUCCESS;
            if (ok) {
                tts.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            }
            ready.set(ok);
            String js = ok
                ? "window.__SystemTtsReady && window.__SystemTtsReady(true);"
                : "window.__SystemTtsReady && window.__SystemTtsReady(false);";
            webView.post(() -> webView.evaluateJavascript(js, null));
        });
    }

    @JavascriptInterface
    public void prepare() {
        initTts();
    }

    @JavascriptInterface
    public boolean isReady() {
        return ready.get();
    }

    @JavascriptInterface
    public void speak(final String text, final String languageTag, final float rate, final String callbackId) {
        initTts();
        // TTS henüz hazır değilse hazır olana kadar bekleyip konuşur.
        if (!ready.get()) {
            waitForReadyAndSpeak(text, languageTag, rate, callbackId);
            return;
        }
        speakNow(text, languageTag, rate, callbackId);
    }

    private void waitForReadyAndSpeak(final String text, final String languageTag, final float rate, final String callbackId) {
        new Thread(() -> {
            for (int i = 0; i < 50; i++) {
                if (ready.get()) break;
                try { Thread.sleep(100); } catch (InterruptedException e) { return; }
                if (Thread.currentThread().isInterrupted()) return;
            }
            if (!ready.get()) {
                postJs(buildSpeakJs(callbackId, false, "TTS motoru başlatılamadı"));
                return;
            }
            speakNow(text, languageTag, rate, callbackId);
        }).start();
    }

    private void speakNow(String text, String languageTag, float rate, String callbackId) {
        Locale locale = Locale.forLanguageTag(languageTag);
        int result = tts.setLanguage(locale);
        if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
            // Dil verisi eksikse bile motorun varsayılanıyla denemeyi zorla; hata olarak bildir.
            postJs(buildSpeakJs(callbackId, false, "Dil desteklenmiyor: " + languageTag));
            return;
        }
        applyBestVoice(locale);
        tts.setSpeechRate(rate);

        pendingCallbackId = callbackId;
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {}

            @Override
            public void onDone(String utteranceId) {
                finishUtterance(utteranceId, true, null);
            }

            @Override
            @Deprecated
            public void onError(String utteranceId) {
                finishUtterance(utteranceId, false, "Seslendirme hatası");
            }

            @Override
            public void onStop(String utteranceId, boolean interrupted) {
                // tts.stop() ile kesilen konuşma onDone üretmez; bekleme yapmaması
                // için beklemedeki isteği hemen sonuçlandırıyoruz.
                finishUtterance(utteranceId, false, "Seslendirme kesildi");
            }
        });

        String tag = callbackId;
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, tag);
    }

    private synchronized void finishUtterance(String utteranceId, boolean ok, String error) {
        if (!utteranceId.equals(pendingCallbackId)) return;
        pendingCallbackId = null;
        postJs(buildSpeakJs(utteranceId, ok, error));
    }

    /** Motorun sunduğu en kaliteli sesi seçer: tam yerel eşleşme ve kaliteli
     * ses adları (neural/natural vb.) önceliklendirilir. */
    private void applyBestVoice(Locale locale) {
        try {
            java.util.Set<android.speech.tts.Voice> voices = tts.getVoices();
            if (voices == null || voices.isEmpty()) return;
            android.speech.tts.Voice best = null;
            int bestScore = Integer.MIN_VALUE;
            String lang = locale.getLanguage();
            for (android.speech.tts.Voice voice : voices) {
                Locale vLocale = voice.getLocale();
                if (vLocale == null) continue;
                int score = 0;
                if (vLocale.getLanguage().equals(lang)) {
                    score += 100;
                    if (vLocale.getCountry().equals(locale.getCountry())) score += 50;
                } else {
                    continue;
                }
                String name = voice.getName().toLowerCase(Locale.ROOT);
                if (name.contains("natural") || name.contains("neural") || name.contains("premium")
                    || name.contains("enhanced") || name.contains("wavenet") || name.contains("studio")) score += 30;
                if (name.contains("google")) score += 15;
                if (!voice.getNetworkConnectionRequired()) score += 5;
                if (score > bestScore) {
                    bestScore = score;
                    best = voice;
                }
            }
            if (best != null) tts.setVoice(best);
        } catch (Exception ignored) {
        }
    }

    private void postJs(String js) {
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private String buildSpeakJs(String callbackId, boolean ok, String error) {
        String json = error == null
            ? "null"
            : "\"" + error.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
        return "window.__SystemTtsResult && window.__SystemTtsResult('" + callbackId + "', " + ok + ", " + json + ");";
    }

    @JavascriptInterface
    public void stop() {
        if (tts != null) {
            pendingCallbackId = null;
            tts.stop();
        }
    }

    public void shutdown() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {
            }
            tts = null;
            ready.set(false);
        }
    }
}
