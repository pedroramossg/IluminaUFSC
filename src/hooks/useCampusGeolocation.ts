import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UFSC_LANDMARKS } from '../data/ufscTrindade';
import type { CampusNode, Coordinates } from '../types/campus';

const EARTH_RADIUS_METERS = 6371000;
const DEFAULT_MAX_CAMPUS_RADIUS_METERS = 1500;

const GEOLOCATION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 10000,
  timeout: 10000,
};

export type GeoStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export interface NearestCampusNode {
  node: CampusNode;
  distanceMeters: number;
}

export interface UseCampusGeolocationOptions {
  maxRadiusMeters?: number;
}

export interface UseCampusGeolocationReturn {
  status: GeoStatus;
  coords: Coordinates | null;
  accuracyMeters: number | null;
  nearestNode: NearestCampusNode | null;
  isWithinCampus: boolean;
  errorMessage: string | null;
  requestLocation: () => void;
  stopWatching: () => void;
}

/**
 * Computes great-circle distance in meters between two [lat, lng] coordinates using the Haversine formula.
 */
export function haversineDistanceMeters(a: Coordinates, b: Coordinates): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(b[0] - a[0]);
  const deltaLng = toRadians(b[1] - a[1]);
  const lat1 = toRadians(a[0]);
  const lat2 = toRadians(b[0]);

  const sinHalfLat = Math.sin(deltaLat / 2);
  const sinHalfLng = Math.sin(deltaLng / 2);

  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng;
  const centralAngle = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_METERS * centralAngle;
}

/**
 * Finds the nearest UFSC Trindade landmark node to the given coordinates.
 */
export function findNearestCampusNode(coords: Coordinates): NearestCampusNode {
  let closestNode = UFSC_LANDMARKS[0]!;
  let minDistance = haversineDistanceMeters(coords, closestNode.coordinates);

  for (let i = 1; i < UFSC_LANDMARKS.length; i += 1) {
    const candidate = UFSC_LANDMARKS[i]!;
    const dist = haversineDistanceMeters(coords, candidate.coordinates);
    if (dist < minDistance) {
      closestNode = candidate;
      minDistance = dist;
    }
  }

  return {
    node: closestNode,
    distanceMeters: minDistance,
  };
}

/**
 * Opt-in browser Geolocation hook for Ilumina UFSC.
 * Privacy rule: never prompts for GPS on mount; only runs when `requestLocation()` is called explicitly.
 */
export function useCampusGeolocation(
  options?: UseCampusGeolocationOptions
): UseCampusGeolocationReturn {
  const maxRadiusMeters = options?.maxRadiusMeters ?? DEFAULT_MAX_CAMPUS_RADIUS_METERS;

  const [status, setStatus] = useState<GeoStatus>('idle');
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const clearActiveWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation &&
      typeof navigator.geolocation.clearWatch === 'function'
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearActiveWatch();
    };
  }, [clearActiveWatch]);

  const stopWatching = useCallback(() => {
    clearActiveWatch();
    if (mountedRef.current) {
      setStatus('idle');
    }
  }, [clearActiveWatch]);

  const requestLocation = useCallback(() => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.geolocation ||
      typeof navigator.geolocation.getCurrentPosition !== 'function'
    ) {
      setStatus('unavailable');
      setErrorMessage('Geolocalização não disponível neste navegador.');
      return;
    }

    clearActiveWatch();
    setStatus('requesting');
    setErrorMessage(null);

    let deniedSynchronously = false;

    const handleSuccess = (position: GeolocationPosition) => {
      if (!mountedRef.current) return;
      const nextCoords: Coordinates = [
        position.coords.latitude,
        position.coords.longitude,
      ];
      const nextAccuracy = Number.isFinite(position.coords.accuracy)
        ? position.coords.accuracy
        : null;
      setCoords(nextCoords);
      setAccuracyMeters(nextAccuracy);
      setStatus('active');
      setErrorMessage(null);
    };

    const handleError = (err: GeolocationPositionError) => {
      if (err.code === 1) {
        deniedSynchronously = true;
        clearActiveWatch();
        if (!mountedRef.current) return;
        setStatus('denied');
        setErrorMessage(
          'Permissão de localização negada. Ative o GPS nas configurações do navegador.'
        );
        return;
      }

      if (!mountedRef.current) return;

      if (err.code === 2) {
        setStatus('unavailable');
        setErrorMessage(
          'Sinal de localização indisponível no momento. Tente novamente em área aberta.'
        );
        return;
      }

      if (err.code === 3) {
        setStatus('error');
        setErrorMessage('Tempo esgotado ao buscar sua localização GPS.');
        return;
      }

      setStatus('error');
      setErrorMessage('Não foi possível obter sua localização.');
    };

    navigator.geolocation.getCurrentPosition(
      handleSuccess,
      handleError,
      GEOLOCATION_OPTIONS
    );

    if (
      !deniedSynchronously &&
      typeof navigator.geolocation.watchPosition === 'function'
    ) {
      const watchId = navigator.geolocation.watchPosition(
        handleSuccess,
        handleError,
        GEOLOCATION_OPTIONS
      );
      if (typeof watchId === 'number') {
        watchIdRef.current = watchId;
      }
    }
  }, [clearActiveWatch]);

  const nearestNode = useMemo(
    () => (coords ? findNearestCampusNode(coords) : null),
    [coords]
  );

  const isWithinCampus =
    nearestNode !== null && nearestNode.distanceMeters <= maxRadiusMeters;

  return {
    status,
    coords,
    accuracyMeters,
    nearestNode,
    isWithinCampus,
    errorMessage,
    requestLocation,
    stopWatching,
  };
}
