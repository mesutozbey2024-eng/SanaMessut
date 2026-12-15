package com.sanamessut.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Android'in sistem ayarlarından seçilen varsayılan TTS motorunu kullanan köprü.
 * Capacitor eklenti kaydı gerektirmez; WebView'e bir JavascriptInterface olarak bağlanır.
 * JS tarafı bir ses adı (voiceURI) gönderirse önce o ses denenir; desteklenmiyorsa
 * "ses desteklenmiyor" hatasıyla false bildirilir (kullanıcıya seçilen sesin
 * kullanılamadığı doğru şekilde gösterilir, sessizce başka bir ses seçilmez).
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
    public void speak(final String text, final String languageTag, final float rate,
                      final String voiceName, final String callbackId) {
        initTts();
        // TTS henüz hazır değilse hazır olana kadar bekleyip konuşur.
        if (!ready.get()) {
            waitForReadyAndSpeak(text, languageTag, rate, voiceName, callbackId);
            return;
        }
        speakNow(text, languageTag, rate, voiceName, callbackId);
    }

    private void waitForReadyAndSpeak(final String text, final String languageTag, final float rate,
                                      final String voiceName, final String callbackId) {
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
            speakNow(text, languageTag, rate, voiceName, callbackId);
        }).start();
    }

    private void speakNow(String text, String languageTag, float rate, String voiceName, String callbackId) {
        Locale locale = Locale.forLanguageTag(languageTag);
        int result = tts.setLanguage(locale);
        if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
            postJs(buildSpeakJs(callbackId, false, "Dil desteklenmiyor: " + languageTag));
            return;
        }
        String voiceError = applyRequestedVoice(voiceName, locale);
        if (voiceError != null) {
            postJs(buildSpeakJs(callbackId, false, voiceError));
            return;
        }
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
                    // İptal edilen konuşma başarısız sayılır: JS tarafı kuyruğu ilerletmez.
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
            // stop() sonrası onDone gelmez; bekleyen isteği başarısız olarak
            // sonuçlandırıp kuyruğu temizliyoruz (iptal = başarı değil).
            String callbackId = pendingCallbackId;
            if (callbackId != null) {
                pendingCallbackId = null;
                postJs(buildSpeakJs(callbackId, false, null));
            }
            tts.stop();
        }
    }

    public void shutdown() {
        if (tts != null) {
            String callbackId = pendingCallbackId;
            pendingCallbackId = null;
            if (callbackId != null) {
                postJs(buildSpeakJs(callbackId, false, null));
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

    /**
     * JS tarafının seçtiği sesi uygular. Ses bulunursa null döner; bulunamazsa
     * hata mesajı döner ve sessizce başka bir sese düşülmez.
     */
    private String applyRequestedVoice(String voiceName, Locale locale) {
        if (voiceName == null || voiceName.trim().isEmpty()) {
            // Kullanıcı belirli bir ses seçmemiş: motorun bu dil için varsayılan sesi kullanılır.
            return null;
        }
        try {
            Set<Voice> voices = tts.getVoices();
            if (voices != null) {
                for (Voice voice : voices) {
                    if (voiceName.equals(voice.getName())) {
                        if (voice.getLocale() != null
                            && !locale.getLanguage().equalsIgnoreCase(voice.getLocale().getLanguage())) {
                            return "Seçilen ses bu dili desteklemiyor: " + voiceName;
                        }
                        tts.setVoice(voice);
                        return null;
                    }
                }
            }
            return "Seçilen ses bu cihazda yok: " + voiceName;
        } catch (Exception e) {
            return "Ses uygulanamadı: " + voiceName;
        }
    }
}
