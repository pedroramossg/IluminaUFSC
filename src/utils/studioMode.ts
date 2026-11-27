import { IS_DEMO_ALLOWED } from './envFlags';

export type StudioCursorMode = 'touch' | 'ripple' | 'arrow';
export type StudioBackdropId = 'alabaster' | 'white' | 'onyx' | 'ufsc' | 'chroma';

export type StudioBridgeMessage =
  | { type: 'ILUMINA_STUDIO_CURSOR'; mode: StudioCursorMode }
  | { type: 'ILUMINA_STUDIO_TOGGLE_HUD' };

const VALID_CURSOR_MODES = new Set<StudioCursorMode>(['touch', 'ripple', 'arrow']);

function toSearchParams(search?: string): URLSearchParams {
  const raw =
    search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const normalized = raw.startsWith('?') ? raw.slice(1) : raw;
  return new URLSearchParams(normalized);
}

/**
 * Returns true inside the inner iframe rendered inside the iPhone Studio frame.
 */
export function isStudioInnerMode(search?: string): boolean {
  if (!IS_DEMO_ALLOWED) return false;
  try {
    return toSearchParams(search).get('studioInner') === '1';
  } catch {
    return false;
  }
}

/**
 * Returns true when the top-level window was opened with `?studio=iphone`
 * (and is not already running inside the inner iframe).
 */
export function isStudioFrameMode(search?: string): boolean {
  if (!IS_DEMO_ALLOWED) return false;
  try {
    const params = toSearchParams(search);
    return params.get('studio') === 'iphone' && params.get('studioInner') !== '1';
  } catch {
    return false;
  }
}

/**
 * Parses the initial studio cursor mode from URL query params, defaulting to `'touch'`.
 */
export function getInitialStudioCursorMode(search?: string): StudioCursorMode {
  try {
    const raw = toSearchParams(search).get('studioCursor') as StudioCursorMode | null;
    if (raw && VALID_CURSOR_MODES.has(raw)) {
      return raw;
    }
  } catch {
    // fallback below
  }
  return 'touch';
}

export interface BuildStudioIframeSrcOptions {
  previewApp: boolean;
  cursorMode: StudioCursorMode;
  resetNonce?: number;
}

/**
 * Builds the inner iframe URL cleanly: strips `studio` to prevent nested framing,
 * locks `studioInner=1`, and applies preview + cursor options.
 */
export function buildStudioIframeSrc(
  pathname: string,
  search: string,
  { previewApp, cursorMode, resetNonce = 0 }: BuildStudioIframeSrcOptions
): string {
  const params = toSearchParams(search);
  params.delete('studio');
  params.set('studioInner', '1');
  params.set('studioCursor', cursorMode);

  if (previewApp) {
    params.set('preview', 'app');
  } else {
    params.delete('preview');
  }

  if (resetNonce > 0) {
    params.set('_r', String(resetNonce));
  } else {
    params.delete('_r');
  }

  const basePath = pathname || '/';
  return `${basePath}?${params.toString()}`;
}

function parseHexColor(hex: string, minAlpha = 0.05): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (clean.length === 3 || clean.length === 4) {
    const r = Number.parseInt(clean[0]! + clean[0]!, 16);
    const g = Number.parseInt(clean[1]! + clean[1]!, 16);
    const b = Number.parseInt(clean[2]! + clean[2]!, 16);
    const a = clean.length === 4 ? Number.parseInt(clean[3]! + clean[3]!, 16) / 255 : 1;
    return a > minAlpha ? [r, g, b] : null;
  }
  if (clean.length === 6 || clean.length === 8) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    const a = clean.length === 8 ? Number.parseInt(clean.slice(6, 8), 16) / 255 : 1;
    return a > minAlpha ? [r, g, b] : null;
  }
  return null;
}

/**
 * Extracts the first opaque RGB color from a computed CSS color or gradient string.
 */
export function parseFirstCssColor(
  value: string,
  minAlpha = 0.05
): [number, number, number] | null {
  if (!value || value === 'none' || value === 'transparent') return null;

  const rgbMatch = value.match(/rgba?\(([^)]+)\)/i);
  if (rgbMatch && rgbMatch[1]) {
    const parts = rgbMatch[1]
      .replace(/\//g, ' ')
      .split(/[\s,]+/)
      .filter(Boolean);
    if (parts.length >= 3) {
      const r = Number.parseFloat(parts[0]!);
      const g = Number.parseFloat(parts[1]!);
      const b = Number.parseFloat(parts[2]!);
      const a = parts[3] !== undefined ? Number.parseFloat(parts[3]) : 1;
      if (
        Number.isFinite(r) &&
        Number.isFinite(g) &&
        Number.isFinite(b) &&
        (!Number.isFinite(a) || a > minAlpha)
      ) {
        return [Math.round(r), Math.round(g), Math.round(b)];
      }
    }
  }

  const hexMatch = value.match(/#[0-9a-fA-F]{3,8}\b/);
  if (hexMatch) {
    return parseHexColor(hexMatch[0], minAlpha);
  }

  return null;
}

/**
 * Returns true when an RGB color is dark enough to require white iOS status bar icons.
 */
export function isDarkRgb([r, g, b]: [number, number, number]): boolean {
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance < 0.55;
}

