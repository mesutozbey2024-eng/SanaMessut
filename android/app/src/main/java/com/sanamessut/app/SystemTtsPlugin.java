package com.sanamessut.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android'in sistem ayarlarından seçilen varsayılan TTS motorunu kullanan basit köprü.
 * Capacitor eklenti kaydı gerektirmez; WebView'e bir JavascriptInterface olarak bağlanır.
 * Belirli bir motoru zorlamaz; Locale ile dili belirtir, mevcut en kaliteli ses modelini seçer.
 * stop() sonrasında Android onDone'u tetiklemediği için bekleyen istek onStop ile sonuçlandırılır.
 */
public class SystemTtsPlugin {

    private final Context context;
    private final WebView webView;
    private TextToSpeech tts;
    private final AtomicBoolean ready = new AtomicBoolean(false);
    private String pendingCallbackId;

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
                if (callbackId.equals(utteranceId)) {
                    finishUtterance(callbackId, true, null);
                }
            }

            @Override
            @Deprecated
            public void onError(String utteranceId) {
                if (callbackId.equals(utteranceId)) {
                    finishUtterance(callbackId, false, "Seslendirme hatası");
                }
            }

            @Override
            public void onStop(String utteranceId, boolean interrupted) {
                if (callbackId.equals(utteranceId)) {
                    finishUtterance(callbackId, false, null);
                }
            }
        });

        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, callbackId);
    }

    private void finishUtterance(String callbackId, boolean ok, String error) {
        if (callbackId.equals(pendingCallbackId)) {
            pendingCallbackId = null;
        }
        postJs(buildSpeakJs(callbackId, ok, error));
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
            // stop() sonrası onDone gelmez; bekleyen isteği hemen sonuçlandırmak için
            // callback'i burada tetikleyip kuyruğu temizliyoruz.
            String callbackId = pendingCallbackId;
            if (callbackId != null) {
                pendingCallbackId = null;
                postJs(buildSpeakJs(callbackId, true, null));
            }
            tts.stop();
        }
    }

    public void shutdown() {
        if (tts != null) {
            String callbackId = pendingCallbackId;
            pendingCallbackId = null;
            if (callbackId != null) {
                postJs(buildSpeakJs(callbackId, true, null));
            }
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {
            }
            tts = null;
            ready.set(false);
        }
    }

    /** Kullanılabilir sesler arasından verilen dil için en kaliteli olanı seçer. */
    private void applyBestVoice(Locale locale) {
        try {
            Set<android.speech.tts.Voice> voices = tts.getVoices();
            if (voices == null || voices.isEmpty()) return;
            android.speech.tts.Voice best = null;
            int bestScore = Integer.MIN_VALUE;
            String langLower = locale.getLanguage().toLowerCase(Locale.ROOT);
            for (android.speech.tts.Voice voice : voices) {
                Locale voiceLocale = voice.getLocale();
                if (voiceLocale == null) continue;
                if (!langLower.equals(voiceLocale.getLanguage().toLowerCase(Locale.ROOT))) continue;
                int score = voice.getQuality();
                String nameLower = voice.getName() == null ? "" : voice.getName().toLowerCase(Locale.ROOT);
                if (nameLower.contains("natural") || nameLower.contains("neural")
                    || nameLower.contains("premium") || nameLower.contains("enhanced")
                    || nameLower.contains("wavenet") || nameLower.contains("studio")) score += 4;
                if (voiceLocale.equals(locale)) score += 2;
                if (score > bestScore) {
                    bestScore = score;
                    best = voice;
                }
            }
            if (best != null) {
                tts.setVoice(best);
            }
        } catch (Exception ignored) {
        }
    }
}
