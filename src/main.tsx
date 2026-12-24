import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const isNativeCapacitor = Boolean(
  (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}}).Capacitor?.isNativePlatform?.()
);

if (isNativeCapacitor) {
  // Never leave a stale service worker caching old bundles across APK upgrades.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) reg.unregister().catch(() => undefined);
    }).catch(() => undefined);
  }
} else {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
