import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import L from 'leaflet';
import { X } from 'lucide-react';
import { pickTrioVariant } from '../mascot/TrioMascotBadge';
import { resolveMapTileConfig } from '../../utils/mapTiles';
import type {
  CompanionMatch, Coordinates, IncidentReport, LampPost, RouteMode, RouteResult,
} from '../../types/campus';
import { CAMPUS_BOUNDS, CAMPUS_CENTER, UFSC_LANDMARKS } from '../../data/ufscTrindade';
import {
  LAMP_STATUS_META,
  NODE_MAP,
  computeActiveReportNodes,
  computeDarkEdgeIds,
  getCampusBaseGeoJsonLayers,
  getCampusCircleOverlaySpecs,
  getCampusPolylineOverlaySpecs,
  projectToPercent,
  type MapLayerFilters,
} from './campusMapProjection';
import { CompanionMarker, LampPostMarker, LandmarkMarker, VectorFallbackSvg } from './CampusMapMarkers';

export type { MapLayerFilters };
export type MapStyle = 'osm' | 'satellite';

export interface CampusMapUserLocation {
  coords: Coordinates;
  accuracyMeters?: number | null;
}

export interface CampusMapProps {
  isNightMap: boolean;
  mapStyle?: MapStyle;
  activeOriginId: string;
  activeDestinationId: string;
  routeMode: RouteMode;
  activeRoute: RouteResult;
  comparisonRoute: RouteResult;
  posts: LampPost[];
  reports: IncidentReport[];
  companionMatches: CompanionMatch[];
  filters: MapLayerFilters;
  selectedPostId: string | null;
  userLocation?: CampusMapUserLocation | null;
  recenterNonce?: number;
  onSelectLandmark: (nodeId: string) => void;
  onSelectPost: (post: LampPost | null) => void;
  onSelectCompanion?: (companionId: string) => void;
}

const LEGEND_POST_ITEMS = [
  { label: 'Aceso', dotClass: 'bg-[#10B981]' },
  { label: 'Oscilando', dotClass: 'bg-[#F7C648]' },
  { label: 'Queimado', dotClass: 'bg-[#EF4444]' },
] as const;

function disposeTileLayer(layer: L.TileLayer | null): void {
  if (!layer) return;
  try {
    layer.off();
    layer.remove();
  } catch {
    // ignore cleanup errors in headless DOM
  }
}

function syncLeafletCampusVectors(
  group: L.LayerGroup,
  params: {
    isNightMap: boolean;
    routeMode: RouteMode;
    activeRoute: RouteResult;
    comparisonRoute: RouteResult;
    posts: LampPost[];
    filters: MapLayerFilters;
    darkEdgeIds: Set<string>;
    activeReportNodes: Set<string>;
  }
): void {
  group.clearLayers();
  for (const { data, style } of getCampusBaseGeoJsonLayers(params.isNightMap)) {
    L.geoJSON(data, { style, interactive: false }).addTo(group);
  }
  for (const { pts, ...options } of getCampusPolylineOverlaySpecs(params)) {
    L.polyline(pts, { ...options, interactive: false }).addTo(group);
  }
  for (const { coords, radius, ...style } of getCampusCircleOverlaySpecs(
    params.posts,
    params.activeReportNodes,
    params.filters,
    params.isNightMap
  )) {
    L.circle(coords, { radius, ...style, interactive: false }).addTo(group);
  }
}

/**
 * Interactive UFSC Trindade campus map powered by Leaflet (bounded to CAMPUS_BOUNDS)
 * with OSM / Esri Satellite tiles, RAF-throttled marker sync, and a GeoJSON/SVG vector fallback.
 */
const CampusMapComponent: React.FC<CampusMapProps> = ({
  isNightMap,
  mapStyle = 'osm',
  activeOriginId,
  activeDestinationId,
  routeMode,
  activeRoute,
  comparisonRoute,
  posts,
  reports,
  companionMatches,
  filters,
  selectedPostId,
  userLocation = null,
  recenterNonce = 0,
  onSelectLandmark,
  onSelectPost,
  onSelectCompanion,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const vectorLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const userLocationLayerRef = useRef<L.LayerGroup | null>(null);
  const lastRecenteredNonceRef = useRef(0);

  const [hasMeasuredViewport, setHasMeasuredViewport] = useState(false);
  const [tilesOffline, setTilesOffline] = useState(false);
  const [, setProjectionVersion] = useState(0);

  const tileConfig = useMemo(() => resolveMapTileConfig(mapStyle), [mapStyle]);

  const darkEdgeIds = useMemo(() => computeDarkEdgeIds(posts), [posts]);
  const activeReportNodes = useMemo(() => computeActiveReportNodes(reports), [reports]);

  // Initialize Leaflet map once with RAF-throttled move/zoom viewport sync
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || leafletMapRef.current) return;

    let mapInstance: L.Map | null = null;
    let rafId: number | null = null;
    const applySync = () => {
      rafId = null;
      if (container.clientWidth > 0 && container.clientHeight > 0) setHasMeasuredViewport(true);
      setProjectionVersion((v) => v + 1);
    };
    const scheduleSync = () => {
      if (rafId !== null) return;
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        rafId = window.requestAnimationFrame(applySync);
      } else {
        applySync();
      }
    };

    try {
      mapInstance = L.map(container, {
        center: CAMPUS_CENTER,
        zoom: 16,
        minZoom: 15,
        maxZoom: 19,
        maxBounds: L.latLngBounds(CAMPUS_BOUNDS[0], CAMPUS_BOUNDS[1]),
        maxBoundsViscosity: 1.0,
        zoomControl: false,
        attributionControl: false,
      });
      leafletMapRef.current = mapInstance;
      vectorLayerGroupRef.current = L.layerGroup().addTo(mapInstance);
      userLocationLayerRef.current = L.layerGroup().addTo(mapInstance);
      mapInstance.on('move zoom moveend zoomend resize viewreset', scheduleSync);
      applySync();
    } catch {
      // Safe fallback to pure SVG vector layer when DOM/WebGL layout is unavailable (e.g. JSDOM)
      setHasMeasuredViewport(false);
    }

    return () => {
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      if (mapInstance) {
        try {
          mapInstance.off('move zoom moveend zoomend resize viewreset', scheduleSync);
          mapInstance.remove();
        } catch {
          // ignore cleanup errors in headless DOM
        }
      }
      leafletMapRef.current = null;
      tileLayerRef.current = null;
      vectorLayerGroupRef.current = null;
      userLocationLayerRef.current = null;
    };
  }, []);

  // Switch tile layer cleanly between configured provider / OSM fallback and Esri World Imagery
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return;

    let cancelled = false;
    let activeLayer: L.TileLayer | null = null;
    let customErrorCount = 0;
    let hasTileLoaded = false;
    let swappedToFallback = false;

    const cleanupCurrentLayer = () => {
      disposeTileLayer(tileLayerRef.current);
      tileLayerRef.current = null;
      disposeTileLayer(activeLayer);
      activeLayer = null;
    };
    const mountFallback = () => {
      swappedToFallback = true;
      try {
        mountLayer(tileConfig.fallbackUrl, true);
      } catch {
        setTilesOffline(true);
      }
    };
    const mountLayer = (tileUrl: string, isFallbackPass: boolean) => {
      cleanupCurrentLayer();
      if (cancelled) return;
      const layer = L.tileLayer(tileUrl, { maxZoom: 19, subdomains: 'abc', crossOrigin: 'anonymous' });
      layer.on('tileload', () => {
        if (cancelled) return;
        hasTileLoaded = true;
        setTilesOffline(false);
      });
      layer.on('tileerror', () => {
        if (cancelled) return;
        if (!isFallbackPass && tileConfig.isCustomProvider && !hasTileLoaded && !swappedToFallback) {
          customErrorCount += 1;
          if (customErrorCount >= 2) mountFallback();
          return;
        }
        setTilesOffline(true);
      });
      layer.addTo(map);
      activeLayer = layer;
      tileLayerRef.current = layer;
    };

    setTilesOffline(false);
    try {
      mountLayer(tileConfig.primaryUrl, !tileConfig.isCustomProvider);
    } catch {
      if (tileConfig.isCustomProvider && tileConfig.fallbackUrl !== tileConfig.primaryUrl) {
        mountFallback();
      } else {
        setTilesOffline(true);
      }
    }

    return () => {
      cancelled = true;
      cleanupCurrentLayer();
    };
  }, [tileConfig]);

  // Sync local GeoJSON footprint, walkways, routes, dark zones, and active pole halos inside Leaflet
  useEffect(() => {
    const group = vectorLayerGroupRef.current;
    if (!group) return;
    try {
      syncLeafletCampusVectors(group, {
        isNightMap, routeMode, activeRoute, comparisonRoute, posts, filters, darkEdgeIds, activeReportNodes,
      });
    } catch {
      // ignore Leaflet vector sync error in minimal DOMs
    }
  }, [isNightMap, activeRoute, comparisonRoute, routeMode, posts, filters, darkEdgeIds, activeReportNodes]);

  // Render real-time GPS accuracy halo in Leaflet without redrawing campus vectors
  useEffect(() => {
    const group = userLocationLayerRef.current;
    if (!group) return;
    try {
      group.clearLayers();
      if (!userLocation) return;
      L.circle(userLocation.coords, {
        radius: Math.min(Math.max(userLocation.accuracyMeters ?? 25, 10), 120),
        color: '#007AFF', weight: 1.5, opacity: 0.45, fillColor: '#007AFF', fillOpacity: 0.14, interactive: false,
      }).addTo(group);
    } catch {
      // ignore Leaflet layer sync error in minimal DOMs
    }
  }, [userLocation]);

  // Smoothly fly camera to user's GPS position when explicitly requested via recenterNonce
  useEffect(() => {
    if (!recenterNonce || recenterNonce <= 0 || !userLocation || lastRecenteredNonceRef.current === recenterNonce) return;
    lastRecenteredNonceRef.current = recenterNonce;
    try {
      leafletMapRef.current?.flyTo(userLocation.coords, 17, { duration: 0.6 });
    } catch {
      // ignore flyTo errors in headless DOM
    }
  }, [recenterNonce, userLocation]);

  const getMarkerPosition = useCallback(
    (coords: Coordinates, offsetPx: [number, number] = [0, 0]): { left: string; top: string } => {
      const map = leafletMapRef.current;
      const container = mapContainerRef.current;
      if (hasMeasuredViewport && map && container && container.clientWidth > 0) {
        try {
          const pt = map.latLngToContainerPoint(coords);
          return { left: `${Math.round(pt.x + offsetPx[0])}px`, top: `${Math.round(pt.y + offsetPx[1])}px` };
        } catch {
          // fallback to % projection
        }
      }
      const { xPct, yPct } = projectToPercent(coords);
      return {
        left: offsetPx[0] !== 0 ? `calc(${xPct.toFixed(2)}% + ${offsetPx[0]}px)` : `${xPct.toFixed(2)}%`,
        top: offsetPx[1] !== 0 ? `calc(${yPct.toFixed(2)}% + ${offsetPx[1]}px)` : `${yPct.toFixed(2)}%`,
      };
    },
    [hasMeasuredViewport]
  );

  const selectedPost = useMemo(() => posts.find((p) => p.id === selectedPostId) ?? null, [posts, selectedPostId]);
  const selectedPostMeta = selectedPost ? LAMP_STATUS_META[selectedPost.status] : null;
  const SelectedPostIcon = selectedPostMeta?.Icon;

  const tileThemeClass =
    mapStyle === 'satellite'
      ? isNightMap ? 'bg-[#0A0A0A] brightness-75 contrast-110' : 'bg-[#0A0A0A]'
      : isNightMap ? 'bg-[#0A0A0A] rua-escura-night-tiles' : 'bg-[#EEF3F9] rua-escura-day-tiles';

  return (
    <div
      data-testid="campus-map"
      data-night={String(isNightMap)}
      data-map-style={mapStyle}
      className={`relative isolate w-full h-full overflow-hidden select-none transition-colors duration-300 ${
        isNightMap ? 'bg-[#0A0A0A] text-[#F8FAFC]' : 'bg-[#EEF3F9] text-[#0F172A]'
      }`}
    >
      <div ref={mapContainerRef} aria-label="Mapa interativo do Campus Trindade da UFSC" className={`absolute inset-0 z-0 ${tileThemeClass}`} />

      {isNightMap && mapStyle === 'satellite' && (
        <div aria-hidden="true" className="absolute inset-0 z-[0] pointer-events-none bg-[#080E21]/40" />
      )}

      <VectorFallbackSvg
        visible={!hasMeasuredViewport || tilesOffline}
        isNightMap={isNightMap}
        routeMode={routeMode}
        activeRoute={activeRoute}
        comparisonRoute={comparisonRoute}
        posts={posts}
        filters={filters}
        darkEdgeIds={darkEdgeIds}
        activeReportNodes={activeReportNodes}
      />

      <div className="absolute inset-0 z-10 pointer-events-none">
        {UFSC_LANDMARKS.map((node) => {
          const pos = getMarkerPosition(node.coordinates);
          return (
            <LandmarkMarker
              key={node.id} node={node} isOrigin={node.id === activeOriginId} isDest={node.id === activeDestinationId}
              isNightMap={isNightMap} left={pos.left} top={pos.top} onSelect={onSelectLandmark}
            />
          );
        })}

        {filters.posts &&
          posts.map((post) => {
            const pos = getMarkerPosition(post.coordinates);
            return (
              <LampPostMarker
                key={post.id} post={post} isSelected={post.id === selectedPostId}
                isNightMap={isNightMap} left={pos.left} top={pos.top} onSelect={onSelectPost}
              />
            );
          })}

        {filters.companions &&
          companionMatches.map((comp, idx) => {
            const originNode = NODE_MAP.get(comp.originId);
            if (!originNode) return null;
            const pos = getMarkerPosition(originNode.coordinates, [20 + (idx % 2) * 8, -20]);
            return (
              <CompanionMarker
                key={comp.id} companion={comp} variant={pickTrioVariant(idx)}
                isNightMap={isNightMap} left={pos.left} top={pos.top} onSelect={onSelectCompanion}
              />
            );
          })}

        {userLocation && (
          <div
            role="img"
            aria-label="Sua localização atual no campus"
            data-testid="user-location-marker"
            style={getMarkerPosition(userLocation.coords)}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-[25] flex items-center justify-center"
          >
            <span aria-hidden="true" className="absolute w-9 h-9 rounded-full bg-[#007AFF]/22 motion-safe:animate-pulse" />
            <span aria-hidden="true" className="relative w-4 h-4 rounded-full bg-[#007AFF] border-[2.5px] border-white shadow-[0_2px_10px_rgba(0,122,255,0.55)]" />
          </div>
        )}
      </div>

      {/* Compact Map Legend Pill (above BottomSheet peek height) */}
      <div
        aria-label="Legenda do mapa"
        className={`pointer-events-auto absolute bottom-[156px] left-3 z-20 inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-2.5 py-1.5 rounded-full border backdrop-blur-xl text-[10px] font-medium max-w-[calc(100%-24px)] ${
          isNightMap
            ? 'bg-[#0A0A0A]/84 text-[#E2E8F0] border-white/15 shadow-[0_4px_16px_rgba(0,0,0,0.45)]'
            : 'bg-white/88 text-[#0F172A] border-[#CBD5E1]/90 shadow-[0_4px_14px_rgba(15,23,42,0.08)]'
        }`}
      >
        <span className="font-semibold opacity-80">Postes:</span>
        {LEGEND_POST_ITEMS.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1">
            <span aria-hidden="true" className={`w-2 h-2 rounded-full ${item.dotClass}`} />
            <span>{item.label}</span>
          </span>
        ))}
        <span aria-hidden="true" className="opacity-35">•</span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#2563EB]" />
          <span>Centros</span>
        </span>
      </div>

      {/* Discreet Tile Attribution / Offline Vector Status Badge */}
      <div
        data-testid="map-tile-attribution"
        className={`pointer-events-none absolute left-3 z-[450] px-2 py-0.5 rounded-full text-[10px] font-medium tracking-tight border backdrop-blur-md transition-colors duration-200 ${
          isNightMap
            ? 'bg-[#0A0A0A]/70 text-[#CBD5E1]/90 border-white/10'
            : 'bg-white/75 text-[#334155]/90 border-[#CBD5E1]/70'
        }`}
        style={{ bottom: 'calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 192px)' }}
      >
        {tilesOffline ? 'Mapa vetorial offline • UFSC' : tileConfig.attribution}
      </div>

      {/* Compact Lamp Post Status Summary Callout (Opaque Surface) */}
      {selectedPost && selectedPostMeta && SelectedPostIcon && (
        <div
          role="status"
          aria-live="polite"
          className={`absolute left-3 right-3 sm:left-auto sm:right-4 sm:w-80 top-[168px] sm:top-[152px] z-20 rounded-2xl p-3.5 border flex items-start justify-between gap-3 ${
            isNightMap
              ? 'bg-[#0A0A0A]/95 backdrop-blur-xl text-[#F8FAFC] border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.55)]'
              : 'bg-white/95 backdrop-blur-xl text-[#0F172A] border-[#CBD5E1]/90 shadow-[0_12px_32px_rgba(15,23,42,0.14)]'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${
                  isNightMap ? selectedPostMeta.nightBadgeClass : selectedPostMeta.dayBadgeClass
                }`}
              >
                <SelectedPostIcon className="w-3 h-3" aria-hidden="true" />
                <span>{selectedPostMeta.label}</span>
              </span>
              <span className="text-xs font-mono opacity-70">{selectedPost.id}</span>
            </div>
            <p className="text-sm font-medium mt-1.5 truncate">{selectedPost.name}</p>
          </div>
          <button
            type="button"
            onClick={() => onSelectPost(null)}
            aria-label="Fechar resumo do poste"
            className={`min-w-[44px] min-h-[44px] -my-1 -mr-1 rounded-full inline-flex items-center justify-center cursor-pointer transition-colors ${
              isNightMap ? 'hover:bg-white/10 text-[#F8FAFC]' : 'hover:bg-black/5 text-[#0F172A]'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};

export const CampusMap = React.memo(CampusMapComponent);
CampusMap.displayName = 'CampusMap';
