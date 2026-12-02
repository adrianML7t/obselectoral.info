import type {
  CisMetaData,
  CisRecord,
  ElectionYear,
  GeoIndexEntry,
  ManifestData,
  MunicipalRecord,
  ProvinceGeoCollection,
  ProvinceRecord,
  SectionGeoCollection,
  SectionRecord,
} from '../types/electoral';

const dataCache = new Map<string, Promise<unknown>>();

export function getDataBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_DATA_BASE_URL as string | undefined)?.trim();
  const base = envUrl && envUrl.length > 0 ? envUrl : '/data';
  return base.replace(/\/+$/, '');
}

export function clearDataCache(): void {
  dataCache.clear();
}

function buildDataUrl(relativePath: string, version?: string): string {
  const cleanPath = relativePath.replace(/^\/+/, '');
  const base = getDataBaseUrl();
  const url = `${base}/${cleanPath}`;
  if (!version) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}v=${encodeURIComponent(version)}`;
}

/**
 * Carga JSON/GeoJSON verificando status HTTP y cabecera Content-Type para evitar
 * errores crípticos de `Unexpected token '<'` si un rewrite devuelve HTML.
 */
export async function fetchJsonStrict<T>(relativePath: string, version?: string): Promise<T> {
  const url = buildDataUrl(relativePath, version);
  const existing = dataCache.get(url);
  if (existing) {
    return existing as Promise<T>;
  }

  const request = (async () => {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json, application/geo+json',
      },
    });

    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status} al cargar ${relativePath}`);
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    if (!contentType.includes('json') && !contentType.includes('geo+json')) {
      throw new Error(
        `Respuesta inesperada (${contentType || 'sin Content-Type'}) al cargar ${relativePath}: se esperaba JSON.`,
      );
    }

    return (await response.json()) as T;
  })();

  dataCache.set(url, request);
  try {
    return await request;
  } catch (err) {
    dataCache.delete(url);
    throw err;
  }
}

export function loadManifest(): Promise<ManifestData> {
  return fetchJsonStrict<ManifestData>('manifest.json');
}

export function loadGeoIndex(version?: string): Promise<GeoIndexEntry[]> {
  return fetchJsonStrict<GeoIndexEntry[]>('geo/index.json', version);
}

export function loadProvinceGeoJSON(provCode: string, version?: string): Promise<SectionGeoCollection> {
  return fetchJsonStrict<SectionGeoCollection>(`geo/${provCode}.geojson`, version);
}

export async function loadAllProvincesGeoJSON(
  index: readonly GeoIndexEntry[],
  version?: string,
): Promise<SectionGeoCollection> {
  const collections = await Promise.all(
    index.map((entry) => loadProvinceGeoJSON(entry.prov_code, version)),
  );
  return {
    type: 'FeatureCollection',
    features: collections.flatMap((c) => c.features),
  };
}

export function loadSections(year: ElectionYear, version?: string): Promise<SectionRecord[]> {
  return fetchJsonStrict<SectionRecord[]>(`sections_${year}.json`, version);
}

export function loadProvinceSections(
  year: ElectionYear,
  provCode: string,
  version?: string,
): Promise<SectionRecord[]> {
  return fetchJsonStrict<SectionRecord[]>(`sections/${year}/${provCode}.json`, version);
}

export function loadMunicipal(year: ElectionYear, version?: string): Promise<MunicipalRecord[]> {
  return fetchJsonStrict<MunicipalRecord[]>(`municipal_${year}.json`, version);
}

export function loadCisMeta(version?: string): Promise<CisMetaData> {
  return fetchJsonStrict<CisMetaData>('cis_meta.json', version);
}

export function loadCisMicrodata(year: ElectionYear, version?: string): Promise<CisRecord[]> {
  return fetchJsonStrict<CisRecord[]>(`cis_${year}.json`, version);
}

export function loadProvinces(year: ElectionYear, version?: string): Promise<ProvinceRecord[]> {
  return fetchJsonStrict<ProvinceRecord[]>(`provinces_${year}.json`, version);
}

export function loadSpainProvincesGeoJSON(version?: string): Promise<ProvinceGeoCollection> {
  return fetchJsonStrict<ProvinceGeoCollection>('geo/spain_provinces.geojson', version);
}
