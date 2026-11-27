import type { Coordinates } from '../types/campus';

const DEFAULT_APP_ORIGIN = 'https://ilumina-ufsc.pages.dev';

export interface ExternalWalkingUrls {
  googleMapsUrl: string;
  appleMapsUrl: string;
}

export interface WhatsAppInviteInput {
  id: string;
  title: string;
  originLabel: string;
  destLabel: string;
  departureTime: string;
  meetingPoint?: string;
  womenOnly?: boolean;
  inviteToken?: string;
  appOrigin?: string;
}

export interface WhatsAppInviteResult {
  inviteText: string;
  whatsappUrl: string;
}

/** Validates that a coordinate tuple has finite latitude [-90, 90] and longitude [-180, 180]. */
export function isValidCoordinate(coord: Coordinates): boolean {
  const [lat, lng] = coord;
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/** Formats a coordinate tuple with 6 decimal places for external map query strings. */
export function formatCoordinate(coord: Coordinates): string {
  return `${coord[0].toFixed(6)},${coord[1].toFixed(6)}`;
}

/** Builds a Google Maps walking directions URL from numeric coordinates and optional waypoints. */
export function buildGoogleMapsWalkingUrl(
  origin: Coordinates,
  destination: Coordinates,
  waypoints: Coordinates[] = []
): string {
  const originStr = formatCoordinate(origin);
  const destinationStr = formatCoordinate(destination);
  const waypointParam = waypoints.map(formatCoordinate).join('|');

  return waypointParam
    ? `https://www.google.com/maps/dir/?api=1&origin=${originStr}&destination=${destinationStr}&waypoints=${encodeURIComponent(waypointParam)}&travelmode=walking`
    : `https://www.google.com/maps/dir/?api=1&origin=${originStr}&destination=${destinationStr}&travelmode=walking`;
}

/** Builds an Apple Maps walking directions URL from validated numeric origin and destination coordinates. */
export function buildAppleMapsWalkingUrl(
  origin: Coordinates,
  destination: Coordinates
): string {
  const originStr = formatCoordinate(origin);
  const destinationStr = formatCoordinate(destination);
  return `https://maps.apple.com/?saddr=${originStr}&daddr=${destinationStr}&dirflg=w`;
}

/**
 * Builds strictly validated numeric Google Maps & Apple Maps walking URLs
 * from route coordinates, sampling up to 3 intermediate waypoints.
 */
export function buildExternalWalkingUrls(
  coordinates: Coordinates[]
): ExternalWalkingUrls | null {
  const valid = coordinates.filter(isValidCoordinate);
  if (valid.length < 2) {
    return null;
  }

  const origin = valid[0]!;
  const destination = valid[valid.length - 1]!;
  const intermediate = valid.slice(1, -1);

  let sampled: Coordinates[] = [];
  if (intermediate.length <= 3) {
    sampled = intermediate;
  } else {
    const indices = [
      0,
      Math.floor((intermediate.length - 1) / 2),
      intermediate.length - 1,
    ];
    sampled = indices.map((idx) => intermediate[idx]!);
  }

  return {
    googleMapsUrl: buildGoogleMapsWalkingUrl(origin, destination, sampled),
    appleMapsUrl: buildAppleMapsWalkingUrl(origin, destination),
  };
}

/**
 * Builds a WhatsApp share URL (`https://wa.me/?text=...`) and copyable invite text.
 * For `womenOnly` groups, generates an opaque `?convite=` link so meeting point,
 * departure time, and route corridor are never leaked in plaintext.
 */
export function buildWhatsAppInvite(input: WhatsAppInviteInput): WhatsAppInviteResult {
  const resolvedOrigin =
    input.appOrigin ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : DEFAULT_APP_ORIGIN);

  // Privacidade Grupo Feminino: link opaco sem vazar ponto de encontro, horário nem trajeto em texto aberto
  const inviteText = input.womenOnly
    ? `Ilumina UFSC • Convite para Grupo Feminino verificado. Acesse com sua conta UFSC verificada para ver o ponto de encontro e horário: ${resolvedOrigin}/?convite=${encodeURIComponent(input.inviteToken ?? input.id)}`
    : [
        `Ilumina UFSC • ${input.title}`,
        `Trajeto: ${input.originLabel} → ${input.destLabel} às ${input.departureTime}`,
        input.meetingPoint ? `Encontro: ${input.meetingPoint}` : null,
      ]
        .filter(Boolean)
        .join(' • ');

  return {
    inviteText,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(inviteText)}`,
  };
}
