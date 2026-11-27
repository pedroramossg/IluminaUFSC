import { assertSafeFetchUrl, fetchWithDedupAndTimeout } from './network';

export interface ErrorCaptureContext {
  source?: string;
  componentStack?: string;
}

export interface CapturedErrorEntry {
  id: string;
  name: string;
  message: string;
  stack?: string;
  componentStack?: string;
  source: string;
  timestamp: string;
}

const MAX_CAPTURED_ERRORS = 25;
const MAX_STACK_LENGTH = 2000;

const capturedErrorsBuffer: CapturedErrorEntry[] = [];
let errorSequence = 0;
let isMonitorInitialized = false;
let activeCleanup: (() => void) | null = null;

/**
 * Strips emails, Brazilian CPFs, Bearer/JWT tokens, and query strings before storing or shipping telemetry.
 */
export function sanitizeErrorText(input: string): string {
  const raw = typeof input === 'string' ? input : String(input ?? '');
  return raw
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, '[redacted-token]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '[redacted-token]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[redacted-cpf]')
    .replace(/\?[^\s)]+/g, '?[redacted]');
}

function extractNormalizedError(error: unknown): {
  name: string;
  message: string;
  stack?: string;
} {
  if (error instanceof Error) {
    return {
      name: sanitizeErrorText(error.name || 'Error'),
      message: sanitizeErrorText(error.message || 'Erro desconhecido'),
      stack: error.stack ? sanitizeErrorText(error.stack).slice(0, MAX_STACK_LENGTH) : undefined,
    };
  }

  if (typeof error === 'string') {
    return {
      name: 'Error',
      message: sanitizeErrorText(error || 'Erro desconhecido'),
    };
  }

  if (error && typeof error === 'object') {
    const record = error as { name?: unknown; message?: unknown; stack?: unknown };
    const name =
      typeof record.name === 'string' && record.name.trim()
        ? sanitizeErrorText(record.name)
        : 'Error';
    const message =
      typeof record.message === 'string' && record.message.trim()
        ? sanitizeErrorText(record.message)
        : sanitizeErrorText(safeJsonStringify(error));
    const stack =
      typeof record.stack === 'string' && record.stack.trim()
        ? sanitizeErrorText(record.stack).slice(0, MAX_STACK_LENGTH)
        : undefined;
    return { name, message, stack };
  }

  return {
    name: 'Error',
    message: sanitizeErrorText(String(error ?? 'Erro desconhecido')),
  };
}

function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? 'Erro desconhecido';
  } catch {
    return String(value ?? 'Erro desconhecido');
  }
}

// shortcut: configurar VITE_ERROR_REPORTING_ENDPOINT (ex.: Sentry Tunnel / OTLP) para telemetria remota de crashes
function dispatchRemoteErrorBeacon(entry: CapturedErrorEntry): void {
  const env = import.meta.env as { VITE_ERROR_REPORTING_ENDPOINT?: string } | undefined;
  const rawEndpoint = env?.VITE_ERROR_REPORTING_ENDPOINT?.trim();
  if (!rawEndpoint) return;

  let safeEndpoint: string;
  try {
    safeEndpoint = assertSafeFetchUrl(rawEndpoint);
  } catch {
    return;
  }

  const payload = JSON.stringify({
    app: 'ilumina-ufsc',
    id: entry.id,
    name: entry.name,
    message: entry.message,
    source: entry.source,
    stack: entry.stack,
    componentStack: entry.componentStack,
    timestamp: entry.timestamp,
  });

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(safeEndpoint, blob)) {
        return;
      }
    } catch {
      // Fall back to hardened fetch POST below
    }
  }

  void fetchWithDedupAndTimeout(safeEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    timeoutMs: 3000,
    responseType: 'text',
  }).catch(() => {
    // Never propagate telemetry network errors or re-trigger unhandledrejection
  });
}

/**
 * Captures and sanitizes an error into the 25-entry in-memory ring buffer and optionally sends a zero-PII beacon.
 */
export function captureError(
  error: unknown,
  context: ErrorCaptureContext = {}
): CapturedErrorEntry {
  const normalized = extractNormalizedError(error);
  errorSequence += 1;

  const entry: CapturedErrorEntry = {
    id: `err-${errorSequence}`,
    name: normalized.name,
    message: normalized.message,
    ...(normalized.stack ? { stack: normalized.stack } : {}),
    ...(context.componentStack
      ? {
          componentStack: sanitizeErrorText(context.componentStack).slice(0, MAX_STACK_LENGTH),
        }
      : {}),
    source: sanitizeErrorText(context.source ?? 'runtime'),
    timestamp: new Date().toISOString(),
  };

  if (capturedErrorsBuffer.length >= MAX_CAPTURED_ERRORS) {
    capturedErrorsBuffer.shift();
  }
  capturedErrorsBuffer.push(entry);

  dispatchRemoteErrorBeacon(entry);
  return entry;
}

/**
 * Returns an immutable snapshot of the most recent captured errors (max 25, zero PII).
 */
export function getRecentCapturedErrors(): ReadonlyArray<Readonly<CapturedErrorEntry>> {
  return Object.freeze(capturedErrorsBuffer.map((entry) => Object.freeze({ ...entry })));
}

/**
 * Clears the in-memory captured errors ring buffer (primarily for tests).
 */
export function clearCapturedErrors(): void {
  capturedErrorsBuffer.length = 0;
}

/**
 * Attaches global `error` and `unhandledrejection` listeners with zero-PII capture and returns a cleanup handle.
 */
export function initErrorMonitor(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  if (isMonitorInitialized && activeCleanup) {
    return activeCleanup;
  }

  const handleWindowError = (event: ErrorEvent) => {
    captureError(event.error ?? (event.message || 'Erro de execução não tratado'), {
      source: 'window.error',
    });
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    captureError(event.reason ?? 'Rejeição de Promise não tratada', {
      source: 'window.unhandledrejection',
    });
  };

  window.addEventListener('error', handleWindowError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);
  isMonitorInitialized = true;

  const cleanup = () => {
    window.removeEventListener('error', handleWindowError);
    window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    isMonitorInitialized = false;
    activeCleanup = null;
  };
  activeCleanup = cleanup;

  return cleanup;
}
