import React, { useEffect, useRef, useState } from 'react';
import {
  getInitialStudioCursorMode,
  type StudioBridgeMessage,
  type StudioCursorMode,
} from '../../utils/studioMode';

interface TapRipple {
  id: number;
  x: number;
  y: number;
}

const VALID_MODES = new Set<StudioCursorMode>(['touch', 'ripple', 'arrow']);

/**
 * Mounted inside the `?studioInner=1` iPhone iframe to replace the desktop cursor
 * with an iOS-like frosted fingertip circle and expanding click ripples.
 */
export const StudioTouchOverlay: React.FC = () => {
  const [cursorMode, setCursorMode] = useState<StudioCursorMode>(() =>
    getInitialStudioCursorMode()
  );
  const [ripples, setRipples] = useState<TapRipple[]>([]);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const pressedRef = useRef(false);
  const visibleRef = useRef(false);
  const posRef = useRef({ x: -100, y: -100 });
  const rippleIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.studioInner = 'true';
    root.dataset.studioCursor = cursorMode;

    return () => {
      delete root.dataset.studioInner;
      delete root.dataset.studioCursor;
    };
  }, [cursorMode]);

  useEffect(() => {
    const applyDotTransform = () => {
      const el = dotRef.current;
      if (!el) return;
      if (!visibleRef.current || cursorMode !== 'touch') {
        el.style.opacity = '0';
        return;
      }
      const scale = pressedRef.current ? 0.8 : 1;
      el.style.opacity = pressedRef.current ? '0.96' : '0.84';
      el.style.transform = `translate3d(${posRef.current.x - 17}px, ${posRef.current.y - 17}px, 0) scale(${scale})`;
    };

    const handlePointerMove = (event: PointerEvent) => {
      posRef.current = { x: event.clientX, y: event.clientY };
      visibleRef.current = true;
      applyDotTransform();
    };

    const handlePointerDown = (event: PointerEvent) => {
      posRef.current = { x: event.clientX, y: event.clientY };
      visibleRef.current = true;
      pressedRef.current = true;
      applyDotTransform();

      if (cursorMode === 'touch' || cursorMode === 'ripple') {
        const id = rippleIdRef.current++;
        setRipples((prev) => [...prev.slice(-2), { id, x: event.clientX, y: event.clientY }]);
        const timer = window.setTimeout(() => {
          setRipples((prev) => prev.filter((item) => item.id !== id));
          timersRef.current = timersRef.current.filter((t) => t !== timer);
        }, 380);
        timersRef.current.push(timer);
      }
    };

    const handlePointerUp = () => {
      pressedRef.current = false;
      applyDotTransform();
    };

    const handlePointerLeave = () => {
      visibleRef.current = false;
      pressedRef.current = false;
      applyDotTransform();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      document.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [cursorMode]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent<StudioBridgeMessage>) => {
      if (event.origin && event.origin !== window.location.origin) return;
      if (
        event.data?.type === 'ILUMINA_STUDIO_CURSOR' &&
        VALID_MODES.has(event.data.mode)
      ) {
        setCursorMode(event.data.mode);
      }
    };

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
      window.parent?.postMessage(
        { type: 'ILUMINA_STUDIO_TOGGLE_HUD' } satisfies StudioBridgeMessage,
        window.location.origin
      );
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current = [];
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      data-testid="studio-touch-overlay"
      className="pointer-events-none fixed inset-0 z-[99999] overflow-hidden select-none"
    >
      {cursorMode === 'touch' && (
        <div
          ref={dotRef}
          className="fixed top-0 left-0 w-[34px] h-[34px] rounded-full transition-[opacity,transform] duration-75 ease-out will-change-transform"
          style={{
            opacity: 0,
            background:
              'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.68) 0%, rgba(255,255,255,0.28) 65%, rgba(15,23,42,0.16) 100%)',
            border: '1.5px solid rgba(15, 23, 42, 0.28)',
            boxShadow:
              '0 4px 14px rgba(15, 23, 42, 0.18), inset 0 1px 1px rgba(255, 255, 255, 0.8)',
            backdropFilter: 'blur(4px)',
          }}
        />
      )}

      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          className="studio-tap-ripple fixed w-[34px] h-[34px] rounded-full border-2 border-[#2563EB]/65 bg-[#2563EB]/15"
          style={{ left: ripple.x, top: ripple.y }}
        />
      ))}
    </div>
  );
};

