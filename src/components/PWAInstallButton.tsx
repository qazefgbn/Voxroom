import {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const {isInstallable, isInstalled, isIOS, promptInstall} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isIOS) {
      setShowIOSGuide(true);
      return;
    }
    await promptInstall();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install Voxroom app"
        title="Install app on your device"
        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
          color: 'var(--fg)',
        }}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">Install</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install Voxroom on iPhone or iPad"
        >
          <button
            type="button"
            aria-label="Close install instructions"
            onClick={() => setShowIOSGuide(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px] cursor-pointer"
          />
          <div
            className="relative z-10 w-full max-w-sm rounded-2xl border p-5 shadow-2xl"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold">Install Voxroom</h2>
                <p className="mt-1 text-xs" style={{color: 'var(--muted)'}}>
                  Add Voxroom to your Home Screen for full-screen karaoke playback.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border cursor-pointer"
                style={{borderColor: 'var(--border)', color: 'var(--muted)'}}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 text-xs" style={{color: 'var(--fg)'}}>
              <li className="flex items-center gap-2.5">
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono-num text-[11px] font-semibold"
                  style={{backgroundColor: 'var(--accent-soft)', color: 'var(--accent)'}}
                >
                  1
                </span>
                <span className="flex items-center gap-1">
                  Tap the <Share className="inline h-3.5 w-3.5" /> Share button in Safari.
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono-num text-[11px] font-semibold"
                  style={{backgroundColor: 'var(--accent-soft)', color: 'var(--accent)'}}
                >
                  2
                </span>
                <span>Scroll down and choose “Add to Home Screen”.</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono-num text-[11px] font-semibold"
                  style={{backgroundColor: 'var(--accent-soft)', color: 'var(--accent)'}}
                >
                  3
                </span>
                <span>Tap “Add” to launch Voxroom like a native app.</span>
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
