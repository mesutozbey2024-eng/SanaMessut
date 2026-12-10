import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sanamessut.app',
  appName: 'SanaMessut',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SystemBars: {
      // CSS modu: Capacitor, sistem çubuğu ve kamera deliği boşluklarını
      // --safe-area-inset-* CSS değişkenleri olarak sayfaya enjekte eder.
      // Böylece başlıklar ve alt düğmeler sistem çubuklarının altında kalmaz.
      insetsHandling: 'css',
    },
  },
};

export default config;
