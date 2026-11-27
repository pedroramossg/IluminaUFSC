import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, MapPin, X } from 'lucide-react';
import { useCampusStore } from '../../hooks/useCampusStore';
import { useCampusGeolocation } from '../../hooks/useCampusGeolocation';
import { useHaptics } from '../../hooks/useHaptics';
import type { SheetDetent } from '../ui/BottomSheet';
import type { LampPost } from '../../types/campus';
import { CampusMap, MapLayerFilters, type MapStyle } from './CampusMap';
import { RouteControlsOverlay } from './RouteControlsOverlay';
import { RouteSheet } from './RouteSheet';

export interface MapTabProps {
  onOpenReportsShortcut?: () => void;
}

/**
 * Main interactive Map tab integrating:
 * - Bounded UFSC Trindade Leaflet + vector campus map
 * - Floating Liquid Glass RouteControlsOverlay
 * - Single unified RouteSheet with route comparison, Gov.br peers, and in-sheet chat
 */
export const MapTab: React.FC<MapTabProps> = ({ onOpenReportsShortcut }) => {
  const {
    activeOriginId,
    activeDestinationId,
    routeMode,
    brightestRoute,
    fastestRoute,
    activeRoute,
    posts,
    reports,
    companionMatches,
    chatMessages,
    isNightMap,
    darkMode,
    toggleNightMap,
    toggleDarkMode,
    setRouteEndpoints,
    swapEndpoints,
    setRouteMode,
    toggleJoinCompanion,
    sendChatMessage,
  } = useCampusStore();

  const { trigger } = useHaptics();
  const geo = useCampusGeolocation();
  const effectiveNightMap = darkMode || isNightMap;

  const [filters, setFilters] = useState<MapLayerFilters>({
    companions: false,
    posts: true,
    darkZones: true,
  });
  const [mapStyle, setMapStyle] = useState<MapStyle>('osm');
  const [detent, setDetent] = useState<SheetDetent>('medium');
  const [activeChatCompanionId, setActiveChatCompanionId] = useState<string | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const [geoBannerDismissed, setGeoBannerDismissed] = useState(false);

  const pendingOriginSnapRef = useRef(false);

  const comparisonRoute = routeMode === 'brightest' ? fastestRoute : brightestRoute;

  useEffect(() => {
    if (
      geo.status === 'denied' ||
      geo.status === 'unavailable' ||
      geo.status === 'error'
    ) {
      pendingOriginSnapRef.current = false;
      return;
    }

    if (
      geo.status !== 'active' ||
      !geo.coords ||
      !pendingOriginSnapRef.current
    ) {
      return;
    }

    pendingOriginSnapRef.current = false;

    if (geo.isWithinCampus && geo.nearestNode) {
      const nearestId = geo.nearestNode.node.id;
      const nextDest =
        activeDestinationId === nearestId
          ? nearestId === 'ru'
            ? 'bu'
            : 'ru'
          : activeDestinationId;

      if (activeOriginId !== nearestId || activeDestinationId !== nextDest) {
        setRouteEndpoints(nearestId, nextDest);
      }
      trigger('success');
    }
  }, [
    geo.status,
    geo.coords,
    geo.isWithinCampus,
    geo.nearestNode,
    activeOriginId,
    activeDestinationId,
    setRouteEndpoints,
    trigger,
  ]);

  const handleRequestMyLocation = () => {
    trigger('selection');
    setGeoBannerDismissed(false);
    pendingOriginSnapRef.current = true;
    setRecenterNonce((n) => n + 1);
    geo.requestLocation();
  };

  const handleManualEndpointsChange = (originId: string, destinationId: string) => {
    pendingOriginSnapRef.current = false;
    setRouteEndpoints(originId, destinationId);
  };

  const handleManualSwapEndpoints = () => {
    pendingOriginSnapRef.current = false;
    swapEndpoints();
  };

  const handleToggleFilter = (key: keyof MapLayerFilters) => {
    trigger('selection');
    setFilters((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleSelectLandmark = (nodeId: string) => {
    pendingOriginSnapRef.current = false;
    if (nodeId === activeDestinationId) {
      trigger('light');
      return;
    }
    if (nodeId === activeOriginId) {
      swapEndpoints();
      return;
    }
    setRouteEndpoints(activeOriginId, nodeId);
  };

  const handleSelectPost = (post: LampPost | null) => {
    trigger('light');
    setSelectedPostId(post ? post.id : null);
  };

  const handleOpenChat = (companionId: string) => {
    trigger('selection');
    setActiveChatCompanionId(companionId);
    setDetent('expanded');
  };

  const handleCloseChat = () => {
    trigger('light');
    setActiveChatCompanionId(null);
  };

  const handleToggleNightMap = () => {
    trigger('selection');
    if (darkMode) {
      toggleDarkMode();
      if (isNightMap) {
        toggleNightMap();
      }
    } else {
      toggleNightMap();
    }
  };

  const userLocation = geo.coords
    ? { coords: geo.coords, accuracyMeters: geo.accuracyMeters }
    : null;

  const geoBanner = (() => {
    if (geoBannerDismissed) return null;

    if (geo.errorMessage) {
      return (
        <div
          role="alert"
          className={`pointer-events-auto rounded-2xl px-3.5 py-2 border backdrop-blur-xl flex items-center justify-between gap-2 text-xs font-medium ${
            effectiveNightMap
              ? 'bg-[#2B1216]/92 text-[#FCA5A5] border-[#EF4444]/40 shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
              : 'bg-[#FEF2F2]/95 text-[#B91C1C] border-[#FECACA] shadow-[0_8px_24px_rgba(15,23,42,0.10)]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="leading-snug">{geo.errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setGeoBannerDismissed(true)}
            aria-label="Fechar aviso de localização"
            className="min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      );
    }

    if (geo.status === 'active' && geo.coords && !geo.isWithinCampus && geo.nearestNode) {
      const distKm = (geo.nearestNode.distanceMeters / 1000).toFixed(1);
      return (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-auto rounded-2xl px-3.5 py-2 border backdrop-blur-xl flex items-center justify-between gap-2 text-xs font-medium ${
            effectiveNightMap
              ? 'bg-[#0A0A0A]/90 text-[#F8FAFC] border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
              : 'bg-white/95 text-[#0F172A] border-[#D5E0EE] shadow-[0_8px_24px_rgba(15,23,42,0.10)]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <MapPin className="w-4 h-4 text-[#007AFF] shrink-0" aria-hidden="true" />
            <span className="leading-snug">
              Você está a {distKm} km do Campus Trindade (fora do raio de 1,5 km). Rota manual mantida.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setGeoBannerDismissed(true)}
            aria-label="Fechar aviso de localização"
            className="min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      );
    }

    return null;
  })();

  return (
    <section
      aria-label="Mapa de iluminação segura da UFSC"
      className="relative w-full h-[100dvh] min-h-[600px] overflow-hidden"
    >
      <CampusMap
        isNightMap={effectiveNightMap}
        mapStyle={mapStyle}
        activeOriginId={activeOriginId}
        activeDestinationId={activeDestinationId}
        routeMode={routeMode}
        activeRoute={activeRoute}
        comparisonRoute={comparisonRoute}
        posts={posts}
        reports={reports}
        companionMatches={companionMatches}
        filters={filters}
        selectedPostId={selectedPostId}
        userLocation={userLocation}
        recenterNonce={recenterNonce}
        onSelectLandmark={handleSelectLandmark}
        onSelectPost={handleSelectPost}
        onSelectCompanion={handleOpenChat}
      />

      <RouteControlsOverlay
        activeOriginId={activeOriginId}
        activeDestinationId={activeDestinationId}
        isNightMap={effectiveNightMap}
        mapStyle={mapStyle}
        filters={filters}
        onChangeEndpoints={handleManualEndpointsChange}
        onSwapEndpoints={handleManualSwapEndpoints}
        onToggleFilter={handleToggleFilter}
        onToggleNightMap={handleToggleNightMap}
        onToggleMapStyle={() => {
          trigger('selection');
          setMapStyle((prev) => (prev === 'osm' ? 'satellite' : 'osm'));
        }}
        onOpenReportsShortcut={onOpenReportsShortcut}
        onRequestMyLocation={handleRequestMyLocation}
        geoStatus={geo.status}
        hasUserLocation={geo.status === 'active' && Boolean(geo.coords)}
        geoBanner={geoBanner}
      />

      <RouteSheet
        detent={detent}
        onDetentChange={(nextDetent) => {
          trigger('selection');
          setDetent(nextDetent);
        }}
        isNightMap={effectiveNightMap}
        activeOriginId={activeOriginId}
        activeDestinationId={activeDestinationId}
        routeMode={routeMode}
        brightestRoute={brightestRoute}
        fastestRoute={fastestRoute}
        activeRoute={activeRoute}
        companionMatches={companionMatches}
        chatMessages={chatMessages}
        activeChatCompanionId={activeChatCompanionId}
        onSelectRouteMode={setRouteMode}
        onToggleJoinCompanion={toggleJoinCompanion}
        onOpenChat={handleOpenChat}
        onCloseChat={handleCloseChat}
        onSendChatMessage={sendChatMessage}
      />
    </section>
  );
};
