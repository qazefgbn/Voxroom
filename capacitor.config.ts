const rawAppUrl = process.env.APP_URL?.trim() || '';

function resolveSafeServerUrl(value: string): string | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') {
      console.warn(`[capacitor.config] Ignoring non-HTTPS APP_URL: ${value}`);
      return undefined;
    }
    if (/(^|\.)ais-(pre|dev)-/i.test(parsed.hostname)) {
      console.warn(
        `[capacitor.config] Ignoring unpublished AI Studio preview URL (${parsed.hostname}) to prevent ERR_HTTP_RESPONSE_CODE_FAILURE.`
      );
      return undefined;
    }
    return value;
  } catch {
    console.warn(`[capacitor.config] Ignoring invalid APP_URL: ${value}`);
    return undefined;
  }
}

const appUrl = resolveSafeServerUrl(rawAppUrl);

const config = {
  appId: 'app.voxroom.karaoke',
  appName: 'Voxroom',
  webDir: 'dist',
  server: {
    // Keep https://localhost for bundled builds so microphone access (getUserMedia),
    // YouTube oEmbed CORS, and YouTube IFrame embedding work inside Android WebView.
    androidScheme: 'https',
    ...(appUrl
      ? {
          url: appUrl,
          cleartext: false,
        }
      : {}),
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
