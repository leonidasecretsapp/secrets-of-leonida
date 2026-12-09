import type { CapacitorConfig } from "@capacitor/cli";

// Test-only wrapper (NOT published to any store).
// appId com.leonidasecrets.app — chosen for the future store listing;
// the app name and default language (EN) match the web prototype.
const config: CapacitorConfig = {
  appId: "com.leonidasecrets.app",
  appName: "Secrets of Leonida",
  webDir: "www",
  backgroundColor: "#12082e",
  server: {
    // Capacitor serves the bundled www/ over https://localhost on Android.
    // The bundled client talks only to the local offline-actions shim
    // (./actions intercepted in www/offline-actions.js) — it never needs
    // the hosted Muse space, so it works offline on the test phones.
    androidScheme: "https",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      backgroundColor: "#12082e",
      showSpinner: false,
    },
  },
};

export default config;
