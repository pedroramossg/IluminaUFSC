import React, { useMemo } from 'react';
import type { TrioVariant } from '../mascot/TrioMascotBadge';
import type {
  CampusNode,
  CompanionMatch,
  LampPost,
  RouteMode,
  RouteResult,
} from '../../types/campus';
import {
  BOSQUE_SVG_POINTS,
  EDGE_SVG_POLYLINES,
  LAMP_STATUS_META,
  LANDMARK_CATEGORY_DOT,
  NODE_MAP,
  PERIMETER_SVG_POINTS,
  TRIO_COMPANION_STYLES,
  WALKWAY_SVG_POLYLINES,
  getDarkZoneTheme,
  getRouteStrokeTheme,
  projectToPercent,
  toSvgPolylinePoints,
  type MapLayerFilters,
} from './campusMapProjection';

export interface VectorFallbackSvgProps {
  visible: boolean;
  isNightMap: boolean;
  routeMode: RouteMode;
  activeRoute: RouteResult;
  comparisonRoute: RouteResult;
  posts: LampPost[];
  filters: MapLayerFilters;
  darkEdgeIds: Set<string>;
  activeReportNodes: Set<string>;
}

/**
 * Resilient local SVG vector campus map used when Leaflet tiles are offline or unmeasured (e.g. JSDOM).
 */
export const VectorFallbackSvg = React.memo<VectorFallbackSvgProps>(
  ({
    visible,
    isNightMap,
    routeMode,
    activeRoute,
    comparisonRoute,
    posts,
    filters,
    darkEdgeIds,
    activeReportNodes,
  }) => {
    const isWarnRoute = routeMode === 'fastest' && activeRoute.hasDarkWarning;
    const routeTheme = getRouteStrokeTheme(isNightMap, isWarnRoute);
    const darkTheme = getDarkZoneTheme(isNightMap);

    return (
      <svg
        data-testid="campus-vector-fallback"
        viewBox="0 0 800 600"
        preserveAspectRatio="none"
        aria-hidden="true"
        className={`absolute inset-0 w-full h-full z-[1] pointer-events-none transition-opacity duration-300 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <defs>
          <radialGradient id="pole-halo-emerald" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#34D399" stopOpacity="0.45" />
            <stop offset="60%" stopColor="#10B981" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Campus Perimeter Polygon */}
        <polygon
          points={PERIMETER_SVG_POINTS}
          fill={isNightMap ? '#0A0A0A' : '#FFFFFF'}
          fillOpacity={isNightMap ? 0.84 : 0.85}
          stroke={isNightMap ? '#536878' : '#CBD5E1'}
          strokeOpacity={isNightMap ? 0.55 : 1}
          strokeWidth="2"
          strokeDasharray="8 6"
        />

        {/* Bosque do CFH Green Polygon */}
        <polygon
          points={BOSQUE_SVG_POINTS}
          fill={isNightMap ? '#065F46' : '#10B981'}
          fillOpacity={isNightMap ? 0.34 : 0.16}
          stroke={isNightMap ? '#34D399' : '#10B981'}
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />

        {/* OSM Campus Sidewalks & Pedestrian Walkways */}
        {WALKWAY_SVG_POLYLINES.map((points, idx) => (
          <polyline
            key={`walkway-${idx}`}
            points={points}
            fill="none"
            stroke={isNightMap ? '#24303D' : '#E2E8F0'}
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}

        {/* Routable Campus Walkway Edges */}
        {EDGE_SVG_POLYLINES.map(({ id, points }) => {
          if (!points) return null;
          const showAsDark = filters.darkZones && darkEdgeIds.has(id);

          return (
            <polyline
              key={id}
              points={points}
              fill="none"
              stroke={
                showAsDark
                  ? darkTheme.darkEdgeColor
                  : isNightMap
                    ? '#536878'
                    : '#CBD5E1'
              }
              strokeOpacity={showAsDark ? 0.9 : isNightMap ? 0.52 : 1}
              strokeWidth={showAsDark ? 3.5 : 2}
              strokeDasharray={showAsDark ? '5 5' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {/* Comparison Route (Subtle Dashed) */}
        {comparisonRoute.coordinates.length > 1 && (
          <polyline
            points={toSvgPolylinePoints(comparisonRoute.coordinates, true)}
            fill="none"
            stroke={routeTheme.comparisonColor}
            strokeWidth="2.5"
            strokeDasharray="6 7"
            strokeOpacity="0.6"
          />
        )}

        {/* Active Route Luminous Line */}
        {activeRoute.coordinates.length > 1 && (
          <>
            <polyline
              points={toSvgPolylinePoints(activeRoute.coordinates, true)}
              fill="none"
              stroke={routeTheme.haloColor}
              strokeWidth="12"
              strokeOpacity={routeTheme.haloOpacity}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={toSvgPolylinePoints(activeRoute.coordinates, true)}
              fill="none"
              stroke={routeTheme.coreColor}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}

        {/* Night-mode luminous halos around active poles */}
        {filters.posts &&
          isNightMap &&
          posts
            .filter((p) => p.status === 'aceso')
            .map((p) => {
              const { xPct, yPct } = projectToPercent(p.coordinates);
              return (
                <circle
                  key={`halo-${p.id}`}
                  cx={xPct * 8}
                  cy={yPct * 6}
                  r="26"
                  fill="url(#pole-halo-emerald)"
                />
              );
            })}

        {/* Dark zone hazard rings around burned poles & active report nodes */}
        {filters.darkZones &&
          posts
            .filter((p) => p.status === 'queimado')
            .map((p) => {
              const { xPct, yPct } = projectToPercent(p.coordinates);
              return (
                <circle
                  key={`dark-post-${p.id}`}
                  cx={xPct * 8}
                  cy={yPct * 6}
                  r="26"
                  fill={darkTheme.burnedPoleColor}
                  fillOpacity="0.14"
                  stroke={darkTheme.burnedPoleColor}
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
              );
            })}

        {filters.darkZones &&
          Array.from(activeReportNodes).map((nodeId) => {
            const node = NODE_MAP.get(nodeId);
            if (!node) return null;
            const { xPct, yPct } = projectToPercent(node.coordinates);
            return (
              <circle
                key={`dark-rep-${nodeId}`}
                cx={xPct * 8}
                cy={yPct * 6}
                r="28"
                fill={darkTheme.reportNodeColor}
                fillOpacity="0.12"
                stroke={darkTheme.reportNodeColor}
                strokeWidth="1.5"
                strokeDasharray="3 5"
              />
            );
          })}
      </svg>
    );
  }
);
VectorFallbackSvg.displayName = 'VectorFallbackSvg';

export interface LandmarkMarkerProps {
  node: CampusNode;
  isOrigin: boolean;
  isDest: boolean;
  isNightMap: boolean;
  left: string;
  top: string;
  onSelect: (nodeId: string) => void;
}

/**
 * Accessible campus building / landmark pill marker with origin and destination states.
 */
export const LandmarkMarker = React.memo<LandmarkMarkerProps>(
  ({ node, isOrigin, isDest, isNightMap, left, top, onSelect }) => {
    const roleSuffix = isOrigin ? ' (Origem)' : isDest ? ' (Destino)' : '';
    const style = useMemo<React.CSSProperties>(() => ({ left, top }), [left, top]);
    const categoryDotClass = LANDMARK_CATEGORY_DOT[node.category];

    return (
      <button
        type="button"
        onClick={() => onSelect(node.id)}
        style={style}
        aria-label={`${node.shortName} — ${node.name}${roleSuffix}`}
        aria-pressed={isOrigin || isDest}
        className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer focus-visible:outline-2 ${
          isOrigin || isDest ? 'z-20' : 'z-[15]'
        } ${
          isNightMap ? 'focus-visible:outline-[#5EC2F3]' : 'focus-visible:outline-[#2563EB]'
        } rounded-full group`}
      >
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold tracking-tight border backdrop-blur-md transition-transform duration-150 group-active:scale-95 whitespace-nowrap ${
            isOrigin
              ? 'bg-[#0F172A] text-white border-white shadow-[0_4px_12px_rgba(15,23,42,0.32)]'
              : isDest
                ? 'bg-[#2563EB] text-white border-white shadow-[0_4px_14px_rgba(37,99,235,0.40)]'
                : isNightMap
                  ? 'bg-[#0A0A0A]/85 text-[#F8FAFC] border-[#536878]/60 shadow-[0_2px_10px_rgba(0,0,0,0.55)] hover:border-[#5EC2F3]'
                  : 'bg-white/92 text-[#0F172A] border-[#CBD5E1]/90 shadow-[0_2px_6px_rgba(15,23,42,0.08)] hover:border-[#2563EB]'
          }`}
        >
          {isOrigin ? (
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-white/20 text-[9px] font-bold uppercase">
              O
            </span>
          ) : isDest ? (
            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-white/25 text-[9px] font-bold uppercase">
              D
            </span>
          ) : (
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${categoryDotClass}`}
            />
          )}
          <span>{node.shortName}</span>
        </span>
      </button>
    );
  }
);
LandmarkMarker.displayName = 'LandmarkMarker';

export interface LampPostMarkerProps {
  post: LampPost;
  isSelected: boolean;
  isNightMap: boolean;
  left: string;
  top: string;
  onSelect: (post: LampPost | null) => void;
}

/**
 * 12px optical lamp post beacon inside a 44x44px touch target with non-color-only burned filament glyph.
 */
export const LampPostMarker = React.memo<LampPostMarkerProps>(
  ({ post, isSelected, isNightMap, left, top, onSelect }) => {
    const meta = LAMP_STATUS_META[post.status];
    const style = useMemo<React.CSSProperties>(() => ({ left, top }), [left, top]);

    return (
      <button
        type="button"
        onClick={() => onSelect(isSelected ? null : post)}
        style={style}
        aria-label={`${post.id} — ${post.name} (${meta.label})`}
        aria-pressed={isSelected}
        className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] z-10 flex items-center justify-center cursor-pointer focus-visible:outline-2 ${
          isNightMap ? 'focus-visible:outline-[#5EC2F3]' : 'focus-visible:outline-[#2563EB]'
        } rounded-full group`}
      >
        {/* Sleek 12px optical LED beacon inside 44x44px transparent touch target */}
        <span className="relative inline-flex items-center justify-center w-3 h-3">
          {post.status === 'oscilando' && (
            <span
              aria-hidden="true"
              className="absolute -inset-1 rounded-full bg-[#F7C648]/60 motion-safe:animate-ping"
            />
          )}
          {post.status === 'aceso' && (
            <span
              aria-hidden="true"
              className={`absolute -inset-1.5 rounded-full blur-[2px] ${
                isNightMap ? 'bg-[#10B981]/45' : 'bg-[#10B981]/25'
              }`}
            />
          )}
          {post.status === 'queimado' && (
            <span
              aria-hidden="true"
              className="absolute -inset-1 rounded-full border border-[#EF4444]/85 bg-[#EF4444]/20"
            />
          )}

          {post.status === 'aceso' && (
            <span
              className={`relative w-3 h-3 rounded-full bg-[#10B981] ring-1 ring-white/85 transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${
                isNightMap
                  ? 'shadow-[0_0_10px_rgba(16,185,129,0.8)]'
                  : 'shadow-[0_0_6px_rgba(16,185,129,0.5)]'
              } ${isSelected ? 'scale-125 ring-2 ring-[#34D399]' : ''}`}
            />
          )}

          {post.status === 'oscilando' && (
            <span
              className={`relative w-3 h-3 rounded-full bg-[#F7C648] ring-1 ring-white/85 shadow-[0_0_8px_rgba(247,198,72,0.75)] transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${
                isSelected ? 'scale-125 ring-2 ring-[#FDE68A]' : ''
              }`}
            />
          )}

          {post.status === 'queimado' && (
            <span
              className={`relative inline-flex items-center justify-center w-3 h-3 rounded-full ring-1 ring-[#EF4444] shadow-[0_0_8px_rgba(239,68,68,0.6)] transition-transform duration-150 group-hover:scale-110 group-active:scale-95 ${
                isNightMap ? 'bg-[#1F1218]' : 'bg-[#FEF2F2]'
              } ${isSelected ? 'scale-125 ring-2 ring-[#EF4444]' : ''}`}
            >
              {/* Subtle crossed-filament glyph inside 12px alert dot (never color-only) */}
              <svg
                viewBox="0 0 12 12"
                className="w-2 h-2 text-[#EF4444]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M3 3l6 6M9 3l-6 6" />
              </svg>
            </span>
          )}
        </span>
      </button>
    );
  }
);
LampPostMarker.displayName = 'LampPostMarker';

export interface CompanionMarkerProps {
  companion: CompanionMatch;
  variant: TrioVariant;
  isNightMap: boolean;
  left: string;
  top: string;
  onSelect?: (companionId: string) => void;
}

/**
 * Trio pastel pill marker representing a walking companion or group near a campus origin.
 */
export const CompanionMarker = React.memo<CompanionMarkerProps>(
  ({ companion, variant, isNightMap, left, top, onSelect }) => {
    const style = useMemo<React.CSSProperties>(() => ({ left, top }), [left, top]);
    const trioStyle = TRIO_COMPANION_STYLES[variant];

    return (
      <button
        type="button"
        onClick={() => onSelect?.(companion.id)}
        style={style}
        aria-label={`Colega de trajeto: ${companion.name} saindo às ${companion.departureTime}`}
        className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer focus-visible:outline-2 ${
          isNightMap ? 'focus-visible:outline-[#5EC2F3]' : 'focus-visible:outline-[#2563EB]'
        } rounded-full group`}
      >
        <span
          className={`relative inline-flex items-center gap-1 px-2 h-6 rounded-full text-[10px] font-bold tracking-tight border-2 border-white shadow-[0_3px_10px_rgba(15,23,42,0.20)] transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${trioStyle.pillClass}`}
        >
          <span>{companion.initials}</span>
          {companion.isGroup && (
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${trioStyle.dotClass} ring-1 ring-white/80`}
            />
          )}
        </span>
      </button>
    );
  }
);
CompanionMarker.displayName = 'CompanionMarker';
