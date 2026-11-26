import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';
import { hasPreviewBypass } from '../../hooks/usePwaStandalone';
import {
  buildStudioIframeSrc,
  getInitialStudioCursorMode,
  isDarkRgb,
  parseFirstCssColor,
  type StudioBackdropId,
  type StudioBridgeMessage,
  type StudioCursorMode,
} from '../../utils/studioMode';

const PHONE_CHASSIS_WIDTH = 430;
const PHONE_CHASSIS_HEIGHT = 902;

const BACKDROP_STYLES: Record<StudioBackdropId, { label: string; style: React.CSSProperties }> = {
  alabaster: {
    label: 'Alabaster',
    style: {
      background:
        'radial-gradient(circle at 50% 28%, #F8FAFF 0%, #E3EAF5 58%, #CFD9E8 100%)',
    },
  },
  white: {
    label: 'Branco',
    style: { backgroundColor: '#FFFFFF' },
  },
  onyx: {
    label: 'Onyx',
    style: {
      background:
        'radial-gradient(circle at 50% 24%, #1F2937 0%, #0D1117 56%, #05070B 100%)',
    },
  },
  ufsc: {
    label: 'UFSC',
    style: {
      background:
        'radial-gradient(circle at 50% 20%, #1D4ED8 0%, #173B8F 46%, #0B1530 100%)',
    },
  },
  chroma: {
    label: 'Chroma',
    style: { backgroundColor: '#00FF00' },
  },
};

function computeScale(): number {
  if (typeof window === 'undefined') return 1;
  return Math.max(0.55, Math.min(1, (window.innerHeight - 40) / 916));
}

/**
 * Full-viewport Apple Keynote / Shotbase recording stage framing Ilumina UFSC inside
 * a realistic 402x874 iPhone 16 Pro chassis with a dynamically color-synced iOS 9:41 status bar.
 */
export const StudioIphoneStage: React.FC = () => {
  const [previewApp, setPreviewApp] = useState<boolean>(() =>
    typeof window !== 'undefined' ? hasPreviewBypass(window.location.search) : true
  );
  const [initialCursorMode] = useState<StudioCursorMode>(() =>
    typeof window !== 'undefined' ? getInitialStudioCursorMode(window.location.search) : 'touch'
  );
  const [cursorMode, setCursorMode] = useState<StudioCursorMode>(initialCursorMode);
  const cursorModeRef = useRef<StudioCursorMode>(initialCursorMode);
  const [backdrop, setBackdrop] = useState<StudioBackdropId>('alabaster');
  const [hudVisible, setHudVisible] = useState(true);
  const [resetNonce, setResetNonce] = useState(0);
  const [scale, setScale] = useState<number>(() => computeScale());

  const [statusBarBg, setStatusBarBg] = useState<string>(() =>
    typeof window !== 'undefined' && hasPreviewBypass(window.location.search)
      ? '#FFFFFF'
      : '#D7ECFF'
  );
  const [statusBarIsDark, setStatusBarIsDark] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);

  const iframeSrc = useMemo(() => {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    const search = typeof window !== 'undefined' ? window.location.search : '';
    return buildStudioIframeSrc(pathname, search, {
      previewApp,
      cursorMode: initialCursorMode,
      resetNonce,
    });
  }, [previewApp, initialCursorMode, resetNonce]);

  useEffect(() => {
    const handleResize = () => setScale(computeScale());
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const postCursorMode = useCallback((mode: StudioCursorMode) => {
    const targetWindow = iframeRef.current?.contentWindow;
    if (!targetWindow || typeof window === 'undefined') return;
    targetWindow.postMessage(
      { type: 'ILUMINA_STUDIO_CURSOR', mode } satisfies StudioBridgeMessage,
      window.location.origin
    );
  }, []);

  const handleCursorModeChange = (nextMode: StudioCursorMode) => {
    cursorModeRef.current = nextMode;
    setCursorMode(nextMode);
    postCursorMode(nextMode);
  };

  const syncStatusBar = useCallback(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;

    try {
      const win = doc.defaultView;
      let sampled: [number, number, number] | null = null;

      if (win && typeof doc.elementsFromPoint === 'function') {
        const stack = doc.elementsFromPoint(201, 6);
        for (const node of stack) {
          if (!(node instanceof win.HTMLElement)) continue;
          if (node.dataset.testid === 'studio-touch-overlay') continue;
          if (node === doc.documentElement) continue;

          const computed = win.getComputedStyle(node);
          const bgImgRgb = parseFirstCssColor(computed.backgroundImage);
          if (bgImgRgb) {
            sampled = bgImgRgb;
            break;
          }
          const bgRgb = parseFirstCssColor(computed.backgroundColor);
          if (bgRgb) {
            sampled = bgRgb;
            break;
          }
        }
      }

      if (sampled) {
        setStatusBarBg(`rgb(${sampled[0]}, ${sampled[1]}, ${sampled[2]})`);
        setStatusBarIsDark(isDarkRgb(sampled));
        return;
      }

      const themeDark = doc.documentElement?.dataset?.theme === 'dark';
      setStatusBarBg(themeDark ? '#0A0A0A' : '#FFFFFF');
      setStatusBarIsDark(themeDark);
    } catch {
      // Ignore cross-origin or mid-navigation document reads
    }
  }, []);

  const attachIframeObservers = useCallback(() => {
    observerRef.current?.disconnect();
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;

    syncStatusBar();
    postCursorMode(cursorModeRef.current);

    if (typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(() => syncStatusBar());
      observer.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'class', 'style'],
        subtree: true,
        childList: true,
      });
      observerRef.current = observer;
    }
  }, [postCursorMode, syncStatusBar]);

  useEffect(() => {
    const interval = window.setInterval(syncStatusBar, 250);
    return () => {
      window.clearInterval(interval);
      observerRef.current?.disconnect();
    };
  }, [syncStatusBar]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'h') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      setHudVisible((prev) => !prev);
    };

    const handleMessage = (event: MessageEvent<StudioBridgeMessage>) => {
      if (event.origin && event.origin !== window.location.origin) return;
      if (event.data?.type === 'ILUMINA_STUDIO_TOGGLE_HUD') {
        setHudVisible((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const handleResetDemo = () => {
    try {
      window.localStorage.clear();
      iframeRef.current?.contentWindow?.localStorage?.clear();
    } catch {
      // Ignore storage failures
    }
    setResetNonce((prev) => prev + 1);
  };

  const statusFg = statusBarIsDark ? '#FFFFFF' : '#0F172A';
  const scaledWidth = Math.round(PHONE_CHASSIS_WIDTH * scale);
  const scaledHeight = Math.round(PHONE_CHASSIS_HEIGHT * scale);

  return (
    <main
      aria-label="Modo Studio iPhone 16 Pro — Ilumina UFSC"
      data-testid="studio-iphone-stage"
      className="relative min-h-[100dvh] w-full flex items-center justify-center overflow-hidden select-none p-4"
      style={BACKDROP_STYLES[backdrop].style}
    >
      {/* Scaled Wrapper keeping hardware chassis perfectly centered without overflow */}
      <div
        className="relative shrink-0"
        style={{ width: scaledWidth, height: scaledHeight }}
      >
        <div
          className="relative origin-top-left"
          style={{
            width: PHONE_CHASSIS_WIDTH,
            height: PHONE_CHASSIS_HEIGHT,
            transform: `scale(${scale})`,
          }}
        >
          {/* Left Titanium Hardware Buttons (Action + Volume Up / Down) */}
          <div
            aria-hidden="true"
            className="absolute -left-[3px] top-[142px] w-[4px] h-[28px] rounded-l-[3px] bg-gradient-to-b from-[#71717A] via-[#3F3F46] to-[#27272A]"
          />
          <div
            aria-hidden="true"
            className="absolute -left-[3px] top-[194px] w-[4px] h-[52px] rounded-l-[3px] bg-gradient-to-b from-[#71717A] via-[#3F3F46] to-[#27272A]"
          />
          <div
            aria-hidden="true"
            className="absolute -left-[3px] top-[260px] w-[4px] h-[52px] rounded-l-[3px] bg-gradient-to-b from-[#71717A] via-[#3F3F46] to-[#27272A]"
          />

          {/* Right Titanium Hardware Button (Side / Power) */}
          <div
            aria-hidden="true"
            className="absolute -right-[3px] top-[214px] w-[4px] h-[78px] rounded-r-[3px] bg-gradient-to-b from-[#71717A] via-[#3F3F46] to-[#27272A]"
          />

          {/* iPhone 16 Pro Natural/Dark Titanium Outer Frame */}
          <div
            className="w-[430px] h-[902px] rounded-[60px] p-[4px] relative"
            style={{
              background:
                'linear-gradient(145deg, #52525B 0%, #27272A 28%, #18181B 68%, #3F3F46 100%)',
              boxShadow:
                '0 38px 90px -18px rgba(15, 23, 42, 0.36), 0 18px 36px -14px rgba(15, 23, 42, 0.22), inset 0 1px 1px rgba(255, 255, 255, 0.34)',
            }}
          >
            {/* Inner Black OLED Bezel */}
            <div className="w-full h-full rounded-[56px] bg-[#09090B] p-[10px] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]">
              {/* True 402x874 Display Surface */}
              <div className="w-[402px] h-[874px] rounded-[46px] overflow-hidden relative flex flex-col bg-white">
                {/* Color-Synced iOS Status Bar (52px) + Dynamic Island */}
                <div
                  aria-label="Barra de status do iPhone"
                  className="h-[52px] w-full px-7 flex items-center justify-between relative shrink-0 transition-colors duration-200 z-20"
                  style={{
                    backgroundColor: statusBarBg,
                    color: statusFg,
                  }}
                >
                  <span className="w-[54px] text-center font-semibold text-[15px] leading-none tabular-nums tracking-[-0.02em]">
                    9:41
                  </span>

                  {/* Dynamic Island Pill */}
                  <div
                    aria-hidden="true"
                    className="w-[122px] h-[34px] rounded-full bg-[#070709] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] flex items-center justify-end pr-3"
                  >
                    <span
                      className="w-[10px] h-[10px] rounded-full"
                      style={{
                        background:
                          'radial-gradient(circle at 35% 35%, #3B82F6 0%, #1E293B 45%, #020617 100%)',
                      }}
                    />
                  </div>

                  {/* Cellular + Wi-Fi + 100% Battery */}
                  <div className="w-[68px] flex items-center justify-end gap-1.5" aria-hidden="true">
                    {/* Cellular Signal */}
                    <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor">
                      <rect x="0.5" y="7" width="2.8" height="4" rx="1" />
                      <rect x="4.7" y="5" width="2.8" height="6" rx="1" />
                      <rect x="8.9" y="2.5" width="2.8" height="8.5" rx="1" />
                      <rect x="13.1" y="0" width="2.8" height="11" rx="1" />
                    </svg>
                    {/* Wi-Fi */}
                    <svg width="15" height="11" viewBox="0 0 16 12" fill="none">
                      <path
                        d="M1.5 3.8C5.2 0.8 10.8 0.8 14.5 3.8"
                        stroke="currentColor"
                        strokeWidth="1.65"
                        strokeLinecap="round"
                      />
                      <path
                        d="M4.2 6.8C6.4 5 9.6 5 11.8 6.8"
                        stroke="currentColor"
                        strokeWidth="1.65"
                        strokeLinecap="round"
                      />
                      <circle cx="8" cy="10" r="1.4" fill="currentColor" />
                    </svg>
                    {/* Battery */}
                    <svg width="25" height="12" viewBox="0 0 25 12" fill="none">
                      <rect
                        x="0.75"
                        y="1"
                        width="20.5"
                        height="10"
                        rx="3"
                        stroke="currentColor"
                        strokeOpacity="0.45"
                        strokeWidth="1.1"
                      />
                      <rect x="2.2" y="2.4" width="17.6" height="7.2" rx="1.6" fill="currentColor" />
                      <path
                        d="M22.8 4.2V7.8C23.5 7.5 23.9 6.8 23.9 6C23.9 5.2 23.5 4.5 22.8 4.2Z"
                        fill="currentColor"
                        fillOpacity="0.5"
                      />
                    </svg>
                  </div>
                </div>

                {/* Isolated 402x822 App Viewport */}
                <iframe
                  ref={iframeRef}
                  title="Ilumina UFSC — Simulação iPhone"
                  src={iframeSrc}
                  onLoad={attachIframeObservers}
                  className="w-[402px] h-[822px] border-0 block bg-white"
                />

                {/* iOS Home Indicator */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-[8px] left-1/2 -translate-x-1/2 w-[136px] h-[5px] rounded-full transition-colors duration-200 z-30"
                  style={{
                    backgroundColor: statusBarIsDark
                      ? 'rgba(255, 255, 255, 0.86)'
                      : 'rgba(15, 23, 42, 0.82)',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Recording Controls Dock (hideable with H before recording) */}
      {hudVisible ? (
        <aside
          aria-label="Controles do modo Studio"
          className="fixed bottom-4 left-4 z-40 w-[264px] rounded-2xl bg-[#0F172A]/90 text-white border border-white/15 backdrop-blur-xl p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.35)] space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[12px] tracking-tight text-white">
              Studio iPhone 16 Pro
            </span>
            <button
              type="button"
              onClick={() => setHudVisible(false)}
              className="min-h-[30px] px-2.5 rounded-full bg-white/10 hover:bg-white/18 text-[11px] font-medium text-white/90 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <EyeOff className="w-3 h-3" aria-hidden="true" />
              <span>Ocultar (H)</span>
            </button>
          </div>

          {/* Fluxo */}
          <div className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
              Fluxo exibido
            </span>
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-white/8">
              <button
                type="button"
                aria-pressed={previewApp}
                onClick={() => setPreviewApp(true)}
                className={`min-h-[32px] rounded-lg font-medium cursor-pointer transition-colors ${
                  previewApp
                    ? 'bg-[#2563EB] text-white'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                App (Demo)
              </button>
              <button
                type="button"
                aria-pressed={!previewApp}
                onClick={() => setPreviewApp(false)}
                className={`min-h-[32px] rounded-lg font-medium cursor-pointer transition-colors ${
                  !previewApp
                    ? 'bg-[#2563EB] text-white'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Gate PWA
              </button>
            </div>
          </div>

          {/* Cursor Mode */}
          <div className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
              Cursor na tela
            </span>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-white/8">
              {(
                [
                  { id: 'touch', label: 'Toque' },
                  { id: 'ripple', label: 'Só clique' },
                  { id: 'arrow', label: 'Seta' },
                ] as const
              ).map((item) => {
                const active = cursorMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleCursorModeChange(item.id)}
                    className={`min-h-[32px] rounded-lg font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-white text-[#0F172A]'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stage Backdrop */}
          <div className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
              Fundo da cena
            </span>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(BACKDROP_STYLES) as StudioBackdropId[]).map((id) => {
                const active = backdrop === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBackdrop(id)}
                    className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-white text-[#0F172A]'
                        : 'bg-white/10 text-white/80 hover:bg-white/18'
                    }`}
                  >
                    {BACKDROP_STYLES[id].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reset Demo */}
          <button
            type="button"
            onClick={handleResetDemo}
            className="w-full min-h-[34px] rounded-xl bg-white/12 hover:bg-white/20 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Resetar Demo</span>
          </button>
        </aside>
      ) : (
        <button
          type="button"
          onClick={() => setHudVisible(true)}
          aria-label="Mostrar controles (H)"
          className="fixed top-4 left-4 z-40 min-h-[34px] px-3 rounded-full bg-[#0F172A]/75 text-white text-[11px] font-medium backdrop-blur-md border border-white/15 opacity-0 hover:opacity-100 focus:opacity-100 transition-opacity inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Mostrar controles (H)</span>
        </button>
      )}
    </main>
  );
};
