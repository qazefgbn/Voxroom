const appUrl = process.env.APP_URL?.trim();

const config = {
  appId: 'app.voxroom.karaoke',
  appName: 'Voxroom',
  webDir: 'dist',
  // Point the Android shell to your hosted Voxroom URL so server-side /api/*
  // routes (YouTube search, charts, multi-source lyrics) and Google OAuth work
  // seamlessly inside the APK. Leave APP_URL empty to load bundled dist/ assets.
  ...(appUrl
    ? {
        server: {
          url: appUrl,
          cleartext: false,
        },
      }
    : {}),
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
