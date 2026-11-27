const DOUBLE_TAP_WINDOW_MS = 300;
const DOUBLE_TAP_MAX_DISTANCE_PX = 48;

const FORM_CONTROL_SELECTOR = 'input, select, textarea';
const INTERACTIVE_OR_EDITABLE_SELECTOR =
  'button, a, [role="button"], [role="tab"], [role="switch"], input, select, textarea, label, [contenteditable="true"]';

function toElement(target: EventTarget | null): Element | null {
  if (typeof Element !== 'undefined' && target instanceof Element) {
    return target;
  }
  if (typeof Node !== 'undefined' && target instanceof Node) {
    return target.parentElement;
  }
  return null;
}

/**
 * Checks whether an event target belongs to the interactive Leaflet map surface
 * so map pan/pinch/double-tap zoom gestures remain unrestricted.
 */
export function isInsideMapElement(target: EventTarget | null): boolean {
  const element = toElement(target);
  return Boolean(element?.closest('.leaflet-container'));
}

function getTouchList(
  event: Event,
  property: 'touches' | 'changedTouches'
): TouchList | undefined {
  if (!(property in event)) return undefined;
  return (event as TouchEvent)[property];
}

function preventIfCancelable(event: Event): void {
  if (event.cancelable) {
    event.preventDefault();
  }
}

/**
 * Registers global iOS/mobile PWA gesture guards that block accidental page zoom
 * (pinch gestures, multi-touch zoom, and rapid double-tap zoom) outside `.leaflet-container`
 * while preserving clicks on interactive controls and form inputs.
 */
export function initNativePwaGestures(): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  let lastTap: { time: number; x: number; y: number } | null = null;

  const handleGesture = (event: Event): void => {
    if (!isInsideMapElement(event.target)) {
      preventIfCancelable(event);
    }
  };

  const handleTouchMove = (event: Event): void => {
    const isTouchEvent =
      typeof TouchEvent !== 'undefined'
        ? event instanceof TouchEvent || 'touches' in event
        : 'touches' in event;
    if (!isTouchEvent) return;

    const touches = getTouchList(event, 'touches');
    if (touches && touches.length > 1 && !isInsideMapElement(event.target)) {
      preventIfCancelable(event);
    }
  };

  const handleTouchEnd = (event: Event): void => {
    const changedTouches = getTouchList(event, 'changedTouches');
    if (!changedTouches || changedTouches.length !== 1) return;

    const touches = getTouchList(event, 'touches');
    if (touches && touches.length > 1) return;

    if (isInsideMapElement(event.target)) return;

    const element = toElement(event.target);
    if (element?.closest(FORM_CONTROL_SELECTOR)) {
      lastTap = null;
      return;
    }

    const touch = changedTouches[0];
    const now = Date.now();
    const x = typeof touch?.clientX === 'number' && Number.isFinite(touch.clientX) ? touch.clientX : 0;
    const y = typeof touch?.clientY === 'number' && Number.isFinite(touch.clientY) ? touch.clientY : 0;

    const isInteractive = Boolean(element?.closest(INTERACTIVE_OR_EDITABLE_SELECTOR));

    if (
      lastTap !== null &&
      now - lastTap.time < DOUBLE_TAP_WINDOW_MS &&
      Math.hypot(x - lastTap.x, y - lastTap.y) < DOUBLE_TAP_MAX_DISTANCE_PX &&
      !isInteractive
    ) {
      preventIfCancelable(event);
    }

    lastTap = { time: now, x, y };
  };

  const listenerOptions: AddEventListenerOptions = { passive: false };
  document.addEventListener('gesturestart', handleGesture, listenerOptions);
  document.addEventListener('gesturechange', handleGesture, listenerOptions);
  document.addEventListener('gestureend', handleGesture, listenerOptions);
  document.addEventListener('touchmove', handleTouchMove, listenerOptions);
  document.addEventListener('touchend', handleTouchEnd, listenerOptions);

  return () => {
    document.removeEventListener('gesturestart', handleGesture);
    document.removeEventListener('gesturechange', handleGesture);
    document.removeEventListener('gestureend', handleGesture);
    document.removeEventListener('touchmove', handleTouchMove);
    document.removeEventListener('touchend', handleTouchEnd);
  };
}
