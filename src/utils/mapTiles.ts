import { assertSafeFetchUrl } from './network';

export interface MapTileConfig {
  primaryUrl: string;
  fallbackUrl: string;
  attribution: string;
  isCustomProvider: boolean;
}

export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const ESRI_SATELLITE_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

const DEFAULT_OSM_CONFIG: MapTileConfig = {
  primaryUrl: OSM_TILE_URL,
  fallbackUrl: OSM_TILE_URL,
  attribution: '© OpenStreetMap',
  isCustomProvider: false,
};

// shortcut: configurar VITE_MAP_TILE_URL (ex.: MapTiler com chave restrita por domínio) para tile server dedicado em alto tráfego
export function resolveMapTileConfig(
  mapStyle: 'osm' | 'satellite',
  overrideTemplate?: string
): MapTileConfig {
  if (mapStyle === 'satellite') {
    return {
      primaryUrl: ESRI_SATELLITE_TILE_URL,
      fallbackUrl: ESRI_SATELLITE_TILE_URL,
      attribution: '© Esri World Imagery',
      isCustomProvider: false,
    };
  }

  const env = import.meta.env as { VITE_MAP_TILE_URL?: string } | undefined;
  const rawTemplate = (overrideTemplate ?? env?.VITE_MAP_TILE_URL)?.trim();

  if (
    !rawTemplate ||
    rawTemplate.toLowerCase().includes('basemaps.cartocdn.com') ||
    !rawTemplate.includes('{z}') ||
    !rawTemplate.includes('{x}') ||
    !rawTemplate.includes('{y}')
  ) {
    return DEFAULT_OSM_CONFIG;
  }

  const sampleUrl = rawTemplate
    .replace(/\{s\}/g, 'a')
    .replace(/\{z\}/g, '16')
    .replace(/\{x\}/g, '22000')
    .replace(/\{y\}/g, '38000');

  try {
    assertSafeFetchUrl(sampleUrl);
  } catch {
    return DEFAULT_OSM_CONFIG;
  }

  return {
    primaryUrl: rawTemplate,
    fallbackUrl: OSM_TILE_URL,
    attribution: rawTemplate.includes('maptiler.com')
      ? '© MapTiler • © OpenStreetMap'
      : '© Mapa UFSC',
    isCustomProvider: true,
  };
}
