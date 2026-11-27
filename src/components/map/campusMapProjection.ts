import type React from 'react';
import type * as GeoJSON from 'geojson';
import { AlertTriangle, Flame, Zap } from 'lucide-react';
import type { TrioVariant } from '../mascot/TrioMascotBadge';
import type {
  CampusEdge,
  CampusNode,
  CampusNodeCategory,
  Coordinates,
  IncidentReport,
  LampPost,
  LampPostStatus,
  RouteMode,
  RouteResult,
} from '../../types/campus';
import {
  BOSQUE_RING,
  CAMPUS_BOUNDS,
  UFSC_EDGES,
  UFSC_LANDMARKS,
  UFSC_PERIMETER_RING,
  UFSC_WALKWAYS,
} from '../../data/ufscTrindade';

export interface MapLayerFilters {
  companions: boolean;
  posts: boolean;
  darkZones: boolean;
}

export const LANDMARK_CATEGORY_DOT: Record<CampusNodeCategory, string> = {
  centro: 'bg-[#2563EB]',
  servico: 'bg-[#10B981]',
  lazer: 'bg-[#059669]',
  entorno: 'bg-[#536878]',
};

export const LAMP_STATUS_META: Record<
  LampPostStatus,
  {
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    dayBadgeClass: string;
    nightBadgeClass: string;
  }
> = {
  aceso: {
    label: 'Aceso',
    Icon: Zap,
    dayBadgeClass: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
    nightBadgeClass: 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/45',
  },
  oscilando: {
    label: 'Oscilando',
    Icon: AlertTriangle,
    dayBadgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
    nightBadgeClass: 'bg-[#F7C648]/20 text-[#FFE270] border-[#F7C648]/45',
  },
  queimado: {
    label: 'Queimado',
    Icon: Flame,
    dayBadgeClass: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
    nightBadgeClass: 'bg-[#EF4444]/20 text-[#FCA5A5] border-[#EF4444]/45',
  },
};

export const TRIO_COMPANION_STYLES: Record<
  TrioVariant,
  { pillClass: string; dotClass: string }
> = {
  blue: {
    pillClass: 'bg-gradient-to-br from-[#87D7FA] to-[#5EC2F3] text-[#0F172A]',
    dotClass: 'bg-[#0369A1]',
  },
  gold: {
    pillClass: 'bg-gradient-to-br from-[#FFE270] to-[#F7C648] text-[#0F172A]',
    dotClass: 'bg-[#92400E]',
  },
  pink: {
    pillClass: 'bg-gradient-to-br from-[#F5A4CE] to-[#EE86BF] text-[#0F172A]',
    dotClass: 'bg-[#9D174D]',
  },
};

export const NODE_MAP: Map<string, CampusNode> = new Map(
  UFSC_LANDMARKS.map((node) => [node.id, node])
);

/**
 * Converts a closed coordinate ring into a GeoJSON Polygon feature ([lng, lat] order).
 */
export function toGeoJsonPolygon(ring: Coordinates[]): GeoJSON.Feature<GeoJSON.Polygon> {
  const closed = [...ring, ring[0]].map(([lat, lng]) => [lng, lat]);
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [closed],
    },
  };
}

export const UFSC_WALKWAYS_GEOJSON: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
  type: 'FeatureCollection',
  features: UFSC_WALKWAYS.map((line) => ({
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: line.map(([lat, lng]) => [lng, lat]),
    },
  })),
};

/**
 * Projects lat/lng coordinates to normalized percentages inside CAMPUS_BOUNDS.
 */
export function projectToPercent(
  coords: Coordinates,
  clamp = true
): { xPct: number; yPct: number } {
  const [[minLat, minLng], [maxLat, maxLng]] = CAMPUS_BOUNDS;
  const xPct = ((coords[1] - minLng) / (maxLng - minLng)) * 100;
  const yPct = ((maxLat - coords[0]) / (maxLat - minLat)) * 100;
  if (!clamp) {
    return { xPct, yPct };
  }
  return {
    xPct: Math.max(4, Math.min(96, xPct)),
    yPct: Math.max(8, Math.min(92, yPct)),
  };
}

function projectSvgPoint(coords: Coordinates, clamp = false): string {
  const { xPct, yPct } = projectToPercent(coords, clamp);
  return `${(xPct * 8).toFixed(1)},${(yPct * 6).toFixed(1)}`;
}

/**
 * Converts lat/lng coordinates to a space-delimited SVG points string on an 800x600 canvas.
 */
export function toSvgPolylinePoints(coords: Coordinates[], clamp = false): string {
  return coords.map((coord) => projectSvgPoint(coord, clamp)).join(' ');
}

/**
 * Resolves the polyline coordinates for a campus walkway edge, preferring OSM waypoints.
 */
export function getEdgeCoordinates(edge: CampusEdge): Coordinates[] {
  if (edge.waypoints && edge.waypoints.length > 1) {
    return edge.waypoints;
  }
  const fromCoords = NODE_MAP.get(edge.from)?.coordinates;
  const toCoords = NODE_MAP.get(edge.to)?.coordinates;
  return fromCoords && toCoords ? [fromCoords, toCoords] : [];
}

/**
 * Shared route stroke palette so Leaflet vectors and the SVG fallback never drift.
 */
export function getRouteStrokeTheme(isNightMap: boolean, isWarnRoute: boolean) {
  return {
    haloColor: isWarnRoute ? '#F7C648' : isNightMap ? '#2563EB' : '#5EC2F3',
    haloOpacity: isNightMap ? 0.45 : 0.55,
    coreColor: isWarnRoute
      ? isNightMap
        ? '#FBBF24'
        : '#D97706'
      : isNightMap
        ? '#5EC2F3'
        : '#2563EB',
    comparisonColor: isNightMap ? '#94A3B8' : '#64748B',
  };
}

/**
 * Shared dark-zone hazard palette for Leaflet rings/edges and SVG fallback overlays.
 */
export function getDarkZoneTheme(isNightMap: boolean) {
  return {
    darkEdgeColor: isNightMap ? '#EF4444' : '#DC2626',
    burnedPoleColor: isNightMap ? '#FF3B30' : '#D70015',
    reportNodeColor: isNightMap ? '#FF9F0A' : '#D97706',
  };
}

export interface LeafletCircleSpec {
  coords: Coordinates;
  radius: number;
  color: string;
  weight: number;
  opacity?: number;
  dashArray?: string;
  fillColor: string;
  fillOpacity: number;
}

/**
 * Pure GeoJSON + style descriptors for the campus perimeter, Bosque do CFH, and OSM walkways.
 */
export function getCampusBaseGeoJsonLayers(isNightMap: boolean) {
  return [
    {
      data: toGeoJsonPolygon(UFSC_PERIMETER_RING) as GeoJSON.GeoJsonObject,
      style: {
        color: isNightMap ? '#536878' : '#CBD5E1',
        weight: 2,
        dashArray: '6 6',
        fillColor: isNightMap ? '#0A0A0A' : '#EEF3F9',
        fillOpacity: isNightMap ? 0.32 : 0.22,
      },
    },
    {
      data: toGeoJsonPolygon(BOSQUE_RING) as GeoJSON.GeoJsonObject,
      style: {
        color: isNightMap ? 'rgba(52, 211, 153, 0.45)' : '#10B981',
        weight: 1.5,
        fillColor: isNightMap ? '#065F46' : '#10B981',
        fillOpacity: isNightMap ? 0.28 : 0.16,
      },
    },
    {
      data: UFSC_WALKWAYS_GEOJSON as GeoJSON.GeoJsonObject,
      style: {
        color: isNightMap ? '#536878' : '#CBD5E1',
        weight: 1.5,
        opacity: isNightMap ? 0.42 : 0.72,
      },
    },
  ];
}

/**
 * Computes Leaflet circle descriptors for night-mode lit pole halos and dark-zone warning rings.
 */
export function getCampusCircleOverlaySpecs(
  posts: ReadonlyArray<{ coordinates: Coordinates; status: LampPostStatus }>,
  activeReportNodes: Set<string>,
  filters: MapLayerFilters,
  isNightMap: boolean
): LeafletCircleSpec[] {
  const darkTheme = getDarkZoneTheme(isNightMap);
  const specs: LeafletCircleSpec[] = [];

  for (const post of posts) {
    if (filters.posts && isNightMap && post.status === 'aceso') {
      specs.push({
        coords: post.coordinates,
        radius: 32,
        color: '#34D399',
        weight: 1,
        opacity: 0.4,
        fillColor: '#10B981',
        fillOpacity: 0.18,
      });
    } else if (filters.darkZones && post.status === 'queimado') {
      specs.push({
        coords: post.coordinates,
        radius: 42,
        color: darkTheme.burnedPoleColor,
        weight: 1.5,
        dashArray: '4 4',
        fillColor: darkTheme.burnedPoleColor,
        fillOpacity: 0.14,
      });
    }
  }

  if (filters.darkZones) {
    for (const nodeId of activeReportNodes) {
      const node = NODE_MAP.get(nodeId);
      if (!node) continue;
      specs.push({
        coords: node.coordinates,
        radius: 46,
        color: darkTheme.reportNodeColor,
        weight: 1.5,
        dashArray: '3 5',
        fillColor: darkTheme.reportNodeColor,
        fillOpacity: 0.12,
      });
    }
  }

  return specs;
}

export interface LeafletPolylineSpec {
  pts: Coordinates[];
  color: string;
  weight: number;
  opacity: number;
  dashArray?: string;
  lineCap?: 'round' | 'butt' | 'square';
  lineJoin?: 'round' | 'miter' | 'bevel';
}

export function computeDarkEdgeIds(posts: ReadonlyArray<LampPost>): Set<string> {
  const ids = new Set<string>(UFSC_EDGES.filter((e) => e.baseIllumination < 50).map((e) => e.id));
  for (const post of posts) {
    if (post.status === 'queimado') post.connectedEdgeIds.forEach((eid) => ids.add(eid));
  }
  return ids;
}

export function computeActiveReportNodes(reports: ReadonlyArray<IncidentReport>): Set<string> {
  return new Set(
    reports
      .filter((r) => r.status !== 'resolvido' && Boolean(r.locationNodeId))
      .map((r) => r.locationNodeId as string)
  );
}

/**
 * Computes Leaflet polyline specs for campus edges, comparison route, and active route + halo.
 */
export function getCampusPolylineOverlaySpecs(params: {
  isNightMap: boolean;
  routeMode: RouteMode;
  activeRoute: RouteResult;
  comparisonRoute: RouteResult;
  filters: MapLayerFilters;
  darkEdgeIds: Set<string>;
}): LeafletPolylineSpec[] {
  const { isNightMap, routeMode, activeRoute, comparisonRoute, filters, darkEdgeIds } = params;
  const routeTheme = getRouteStrokeTheme(
    isNightMap,
    routeMode === 'fastest' && activeRoute.hasDarkWarning
  );
  const darkTheme = getDarkZoneTheme(isNightMap);
  const specs: LeafletPolylineSpec[] = [];

  for (const edge of UFSC_EDGES) {
    const pts = getEdgeCoordinates(edge);
    if (pts.length < 2) continue;
    const isDarkZone = filters.darkZones && darkEdgeIds.has(edge.id);
    specs.push({
      pts,
      color: isDarkZone ? darkTheme.darkEdgeColor : isNightMap ? '#536878' : '#94A3B8',
      weight: isDarkZone ? 4 : 2.5,
      dashArray: isDarkZone ? '4 6' : undefined,
      opacity: isDarkZone ? 0.88 : isNightMap ? 0.55 : 0.68,
    });
  }

  if (comparisonRoute.coordinates.length > 1) {
    specs.push({
      pts: comparisonRoute.coordinates,
      color: routeTheme.comparisonColor,
      weight: 3,
      dashArray: '6 7',
      opacity: 0.55,
    });
  }

  if (activeRoute.coordinates.length > 1) {
    specs.push({
      pts: activeRoute.coordinates,
      color: routeTheme.haloColor,
      weight: 12,
      opacity: routeTheme.haloOpacity,
      lineCap: 'round',
      lineJoin: 'round',
    });
    specs.push({
      pts: activeRoute.coordinates,
      color: routeTheme.coreColor,
      weight: 4.5,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round',
    });
  }

  return specs;
}

export const PERIMETER_SVG_POINTS = toSvgPolylinePoints(UFSC_PERIMETER_RING);
export const BOSQUE_SVG_POINTS = toSvgPolylinePoints(BOSQUE_RING);
export const WALKWAY_SVG_POLYLINES = UFSC_WALKWAYS.map((walkway) =>
  toSvgPolylinePoints(walkway)
);
export const EDGE_SVG_POLYLINES = UFSC_EDGES.map((edge) => ({
  id: edge.id,
  points: toSvgPolylinePoints(getEdgeCoordinates(edge)),
}));
