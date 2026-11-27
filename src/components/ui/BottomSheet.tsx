import React, { useCallback, useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue } from 'motion/react';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';

export type SheetDetent = 'peek' | 'medium' | 'expanded';

export interface BottomSheetProps {
  detent?: SheetDetent;
  onDetentChange?: (detent: SheetDetent) => void;
  dark?: boolean;
  isModal?: boolean;
  grabberLabel?: string;
  children: React.ReactNode;
  className?: string;
}

const DETENT_HEIGHTS: Record<SheetDetent, string> = {
  peek: 'h-[140px]',
  medium: 'h-[50dvh]',
  expanded: 'h-[88dvh]',
};

const DRAG_THRESHOLD_PX = 8;
const SNAP_DISTANCE_PX = 36;
const SNAP_VELOCITY_PX_MS = 0.35;
const MAX_DRAG_OFFSET_PX = 120;
const EDGE_RUBBER_MAX_PX = 18;
const SCROLL_TOP_TOLERANCE_PX = 2;

const APPLE_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 38,
  mass: 0.9,
};

type GestureMode = 'undecided' | 'sheet-drag' | 'scroll';

interface GestureState {
  source: 'pointer' | 'touch';
  pointerId: number | null;
  startX: number;
  startY: number;
  dragOriginDeltaY: number;
  startScrollTop: number;
  lastY: number;
  gestureMode: GestureMode;
  samples: Array<{ y: number; t: number }>;
}

function isMatchingPointerGesture(
  gesture: GestureState | null,
  pointerId: number | undefined
): gesture is GestureState {
  if (!gesture || gesture.source !== 'pointer') return false;
  if (gesture.pointerId !== null && pointerId !== undefined && pointerId !== gesture.pointerId) {
    return false;
  }
  return true;
}

function resolveTargetElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target;
  if (target instanceof Node) return target.parentElement;
  return null;
}

function isExcludedDragTarget(target: EventTarget | null): boolean {
  const el = resolveTargetElement(target);
  if (!el) return false;
  return Boolean(
    el.closest(
      'input, select, textarea, option, [contenteditable="true"], [contenteditable=""], [data-no-sheet-drag]'
    )
  );
}

function resolveVerticalGestureMode(
  detent: SheetDetent,
  deltaY: number,
  startScrollTop: number,
  currentScrollTop: number
): GestureMode {
  if (deltaY < -DRAG_THRESHOLD_PX) {
    return detent === 'expanded' ? 'scroll' : 'sheet-drag';
  }
  const atScrollTop =
    startScrollTop <= SCROLL_TOP_TOLERANCE_PX &&
    currentScrollTop <= SCROLL_TOP_TOLERANCE_PX;
  return atScrollTop ? 'sheet-drag' : 'scroll';
}

function clampDragOffset(rawOffset: number, detent: SheetDetent): number {
  if (detent === 'peek' && rawOffset > 0) {
    return Math.min(EDGE_RUBBER_MAX_PX, rawOffset * 0.2);
  }
  if (detent === 'expanded' && rawOffset < 0) {
    return Math.max(-EDGE_RUBBER_MAX_PX, rawOffset * 0.2);
  }
  return Math.max(-MAX_DRAG_OFFSET_PX, Math.min(MAX_DRAG_OFFSET_PX, rawOffset));
}

function computeVelocityY(samples: Array<{ y: number; t: number }>, endTime: number): number {
  const recent = samples.filter((s) => endTime - s.t <= 100);
  if (recent.length < 2) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  if (endTime - last.t > 70) return 0;
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return (last.y - first.y) / dt;
}

function resolveNextDetent(
  current: SheetDetent,
  deltaY: number,
  velocityY: number
): SheetDetent | null {
  if (deltaY < -SNAP_DISTANCE_PX || velocityY < -SNAP_VELOCITY_PX_MS) {
    if (current === 'peek') return 'medium';
    if (current === 'medium') return 'expanded';
    return null;
  }
  if (deltaY > SNAP_DISTANCE_PX || velocityY > SNAP_VELOCITY_PX_MS) {
    if (current === 'expanded') return 'medium';
    if (current === 'medium') return 'peek';
    return null;
  }
  return null;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  detent: controlledDetent,
  onDetentChange,
  dark = false,
  isModal = false,
  grabberLabel = 'Alternar tamanho do painel',
  children,
  className = '',
}) => {
  const [internalDetent, setInternalDetent] = useState<SheetDetent>('peek');
  const isControlled = controlledDetent !== undefined;
  const currentDetent = isControlled ? controlledDetent : internalDetent;
  const prefersReducedMotion = usePrefersReducedMotion();

  const sheetRef = useRef<HTMLElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const yDrag = useMotionValue(0);

  const gestureRef = useRef<GestureState | null>(null);
  const didDragRef = useRef(false);
  const clickResetTimerRef = useRef<number | null>(null);
  const windowListenersCleanupRef = useRef<(() => void) | null>(null);

  const currentDetentRef = useRef(currentDetent);
  currentDetentRef.current = currentDetent;

  const isControlledRef = useRef(isControlled);
  isControlledRef.current = isControlled;

  const onDetentChangeRef = useRef(onDetentChange);
  onDetentChangeRef.current = onDetentChange;

  const prefersReducedMotionRef = useRef(prefersReducedMotion);
  prefersReducedMotionRef.current = prefersReducedMotion;

  const updateDetent = useCallback((nextDetent: SheetDetent) => {
    if (!isControlledRef.current) {
      setInternalDetent(nextDetent);
    }
    if (nextDetent === 'peek' && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    onDetentChangeRef.current?.(nextDetent);
  }, []);

  const clearClickSuppressTimer = useCallback(() => {
    if (clickResetTimerRef.current !== null) {
      window.clearTimeout(clickResetTimerRef.current);
      clickResetTimerRef.current = null;
    }
  }, []);

  const scheduleClearClickSuppress = useCallback(() => {
    clearClickSuppressTimer();
    clickResetTimerRef.current = window.setTimeout(() => {
      didDragRef.current = false;
      clickResetTimerRef.current = null;
    }, 50);
  }, [clearClickSuppressTimer]);

  const resetDragPosition = useCallback(() => {
    if (prefersReducedMotionRef.current) {
      yDrag.jump(0);
      return;
    }
    animate(yDrag, 0, APPLE_SPRING);
  }, [yDrag]);

  const detachWindowPointerListeners = useCallback(() => {
    windowListenersCleanupRef.current?.();
    windowListenersCleanupRef.current = null;
  }, []);

  const beginGesture = useCallback(
    (
      source: 'pointer' | 'touch',
      pointerId: number | null,
      clientX: number,
      clientY: number,
      timeStamp: number
    ) => {
      clearClickSuppressTimer();
      didDragRef.current = false;
      yDrag.stop();

      const now = timeStamp > 0 ? timeStamp : performance.now();
      const startScrollTop = scrollContainerRef.current?.scrollTop ?? 0;

      gestureRef.current = {
        source,
        pointerId,
        startX: clientX,
        startY: clientY,
        dragOriginDeltaY: 0,
        startScrollTop,
        lastY: clientY,
        gestureMode: 'undecided',
        samples: [{ y: clientY, t: now }],
      };
    },
    [clearClickSuppressTimer, yDrag]
  );

  const updateGesture = useCallback(
    (clientX: number, clientY: number, timeStamp: number, touchEvent?: TouchEvent) => {
      const gesture = gestureRef.current;
      if (!gesture) return;

      const now = timeStamp > 0 ? timeStamp : performance.now();
      const deltaX = clientX - gesture.startX;
      const deltaY = clientY - gesture.startY;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);
      const detent = currentDetentRef.current;
      const currentScrollTop = scrollContainerRef.current?.scrollTop ?? 0;

      if (gesture.gestureMode === 'undecided') {
        // Prevent iOS Safari overscroll bounce before 8px commit when pulling down from scroll top in expanded mode
        if (
          touchEvent &&
          touchEvent.cancelable &&
          absY > 2 &&
          absY > absX &&
          ((detent !== 'expanded' && gesture.startScrollTop <= SCROLL_TOP_TOLERANCE_PX) ||
            (detent === 'expanded' && deltaY > 0 && currentScrollTop <= SCROLL_TOP_TOLERANCE_PX))
        ) {
          touchEvent.preventDefault();
        }

        if (absX <= DRAG_THRESHOLD_PX && absY <= DRAG_THRESHOLD_PX) {
          gesture.lastY = clientY;
          return;
        }

        if (absX >= absY) {
          gesture.gestureMode = 'scroll';
          return;
        }

        gesture.gestureMode = resolveVerticalGestureMode(
          detent,
          deltaY,
          gesture.startScrollTop,
          currentScrollTop
        );

        if (gesture.gestureMode === 'sheet-drag') {
          didDragRef.current = true;
          gesture.dragOriginDeltaY = Math.sign(deltaY) * DRAG_THRESHOLD_PX;
        }
      }

      if (gesture.gestureMode !== 'sheet-drag') {
        return;
      }

      if (touchEvent && touchEvent.cancelable) {
        touchEvent.preventDefault();
      }

      const clampedOffset = clampDragOffset(deltaY - gesture.dragOriginDeltaY, detent);
      yDrag.set(clampedOffset);

      gesture.lastY = clientY;
      gesture.samples.push({ y: clientY, t: now });
      if (gesture.samples.length > 10) {
        gesture.samples.shift();
      }
    },
    [yDrag]
  );

  const finishGesture = useCallback(
    (clientY: number | undefined, timeStamp: number, cancelled = false) => {
      const gesture = gestureRef.current;
      gestureRef.current = null;
      if (!gesture) return;

      const wasSheetDrag = gesture.gestureMode === 'sheet-drag';
      if (!wasSheetDrag) return;

      if (!cancelled) {
        const now = timeStamp > 0 ? timeStamp : performance.now();
        const endY = clientY ?? gesture.lastY;
        if (clientY !== undefined) {
          gesture.samples.push({ y: clientY, t: now });
        }
        const deltaY = endY - gesture.startY;
        const velocityY = computeVelocityY(gesture.samples, now);
        const nextDetent = resolveNextDetent(currentDetentRef.current, deltaY, velocityY);
        if (nextDetent) {
          updateDetent(nextDetent);
        }
      }

      resetDragPosition();
      scheduleClearClickSuppress();
    },
    [resetDragPosition, scheduleClearClickSuppress, updateDetent]
  );

  const attachWindowPointerListeners = useCallback(() => {
    detachWindowPointerListeners();

    const handleWindowMove = (e: PointerEvent) => {
      if (!isMatchingPointerGesture(gestureRef.current, e.pointerId)) return;
      const sheet = sheetRef.current;
      if (sheet && e.target instanceof Node && sheet.contains(e.target)) return;
      updateGesture(e.clientX, e.clientY, e.timeStamp);
    };

    const handleWindowEnd = (e: PointerEvent) => {
      if (!isMatchingPointerGesture(gestureRef.current, e.pointerId)) return;
      const sheet = sheetRef.current;
      if (sheet && e.target instanceof Node && sheet.contains(e.target)) return;
      detachWindowPointerListeners();
      finishGesture(e.clientY, e.timeStamp, e.type === 'pointercancel');
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowEnd);
    window.addEventListener('pointercancel', handleWindowEnd);

    windowListenersCleanupRef.current = () => {
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowEnd);
      window.removeEventListener('pointercancel', handleWindowEnd);
    };
  }, [detachWindowPointerListeners, finishGesture, updateGesture]);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (gestureRef.current?.source === 'touch') {
          finishGesture(undefined, e.timeStamp, true);
        }
        return;
      }
      if (isExcludedDragTarget(e.target)) return;
      const touch = e.touches[0];
      if (!touch) return;

      // Upgrade pointerdown from the same touch so non-passive touchmove can prevent iOS scroll hijack
      if (gestureRef.current?.source === 'pointer') {
        detachWindowPointerListeners();
        gestureRef.current.source = 'touch';
        gestureRef.current.pointerId = null;
        return;
      }

      beginGesture('touch', null, touch.clientX, touch.clientY, e.timeStamp);
    };

    const handleTouchMove = (e: TouchEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.source !== 'touch' || e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (!touch) return;
      updateGesture(touch.clientX, touch.clientY, e.timeStamp, e);
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.source !== 'touch') return;
      const touch = e.changedTouches[0];
      finishGesture(touch?.clientY, e.timeStamp, e.type === 'touchcancel');
    };

    sheet.addEventListener('touchstart', handleTouchStart, { passive: true });
    sheet.addEventListener('touchmove', handleTouchMove, { passive: false });
    sheet.addEventListener('touchend', handleTouchEnd, { passive: true });
    sheet.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      sheet.removeEventListener('touchstart', handleTouchStart);
      sheet.removeEventListener('touchmove', handleTouchMove);
      sheet.removeEventListener('touchend', handleTouchEnd);
      sheet.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [beginGesture, detachWindowPointerListeners, finishGesture, updateGesture]);

  useEffect(() => {
    return () => {
      detachWindowPointerListeners();
      clearClickSuppressTimer();
    };
  }, [clearClickSuppressTimer, detachWindowPointerListeners]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.isPrimary === false) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (isExcludedDragTarget(e.target)) return;
    if (gestureRef.current?.source === 'touch') return;

    beginGesture('pointer', e.pointerId ?? null, e.clientX, e.clientY, e.timeStamp);
    attachWindowPointerListeners();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!isMatchingPointerGesture(gestureRef.current, e.pointerId)) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      detachWindowPointerListeners();
      finishGesture(e.clientY, e.timeStamp, false);
      return;
    }
    updateGesture(e.clientX, e.clientY, e.timeStamp);
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLElement>) => {
    if (!isMatchingPointerGesture(gestureRef.current, e.pointerId)) return;
    detachWindowPointerListeners();
    finishGesture(e.clientY, e.timeStamp, e.type === 'pointercancel');
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (!didDragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    didDragRef.current = false;
    clearClickSuppressTimer();
  };

  const handleCycle = () => {
    let nextDetent: SheetDetent = 'medium';
    if (currentDetent === 'peek') {
      nextDetent = 'medium';
    } else if (currentDetent === 'medium') {
      nextDetent = 'expanded';
    } else {
      nextDetent = 'peek';
    }
    updateDetent(nextDetent);
  };

  const sheetThemeClasses = dark
    ? 'bg-[#0B1120] text-[#F8FAFC] border-t border-[#1E293B] shadow-[0_-12px_36px_rgba(0,0,0,0.45)] after:bg-[#0B1120]'
    : 'bg-white text-[#111827] border-t border-[#E5EAF4] shadow-[0_-12px_32px_rgba(17,24,39,0.08)] after:bg-white';

  const skirtClasses =
    "after:content-[''] after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-[260px]";

  const grabberPillClass = dark
    ? 'bg-[#60A5FA]/70 group-hover:bg-[#60A5FA]'
    : 'bg-[#CBD5E1] group-hover:bg-[#94A3B8]';

  return (
    <motion.aside
      ref={sheetRef}
      data-testid="bottom-sheet"
      data-detent={currentDetent}
      role={isModal ? 'dialog' : undefined}
      aria-modal={isModal ? 'true' : undefined}
      aria-label={isModal ? grabberLabel : 'Painel de detalhes'}
      style={{ y: yDrag }}
      animate={{
        height:
          currentDetent === 'peek'
            ? 140
            : currentDetent === 'medium'
              ? '50dvh'
              : '88dvh',
      }}
      transition={prefersReducedMotion ? { duration: 0.01 } : APPLE_SPRING}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      onClickCapture={handleClickCapture}
      className={`fixed inset-x-0 bottom-0 z-40 rounded-t-[32px] flex flex-col will-change-[height,transform] ${skirtClasses} ${sheetThemeClasses} ${DETENT_HEIGHTS[currentDetent]} ${className}`.trim()}
    >
      {/* Clickable grabber hit target >= 44px; whole sheet is also draggable */}
      <button
        type="button"
        aria-label={grabberLabel}
        onClick={handleCycle}
        className={`group w-full min-h-[44px] h-11 flex items-center justify-center cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-[-4px] ${
          dark ? 'focus-visible:outline-[#B9FC01]' : 'focus-visible:outline-[#0131CD]'
        } select-none py-3 touch-none`}
      >
        <span
          className={`w-10 h-1 rounded-full pointer-events-none transition-colors duration-150 ${grabberPillClass}`}
        />
      </button>

      {/* Sheet content container with bottom safe-area clearance above FloatingTabBar */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] pt-1 ${
          currentDetent === 'expanded' ? 'touch-pan-y' : 'touch-pan-x'
        }`}
      >
        {children}
      </div>
    </motion.aside>
  );
};
