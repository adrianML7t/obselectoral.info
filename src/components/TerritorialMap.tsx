import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { GeoJSON as LeafletGeoJSON, Layer, PathOptions } from 'leaflet';
import { CircleMarker, GeoJSON, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { INE_VARIABLES, PARTIES } from '../constants/parties';
import { getPartySharePct, getShareDeltaPp } from '../lib/stats';
import type {
  GeoIndexEntry,
  GeoLevel,
  MapColorMode,
  MunicipalRecord,
  PartyCode,
  SectionGeoCollection,
  SectionGeoFeature,
  SectionRecord,
} from '../types/electoral';

interface TerritorialMapProps {
  geoLevel: GeoLevel;
  colorMode: MapColorMode;
  selectedParty: PartyCode;
  selectedProvince: string;
  selectedMunicipality: string;
  geoIndex: GeoIndexEntry[];
  geoCollection: SectionGeoCollection | null;
  loadingGeo: boolean;
  sections: SectionRecord[];
  prevSectionsByCusec: Map<string, SectionRecord>;
  municipal: MunicipalRecord[];
  prevMunicipalByCumun: Map<string, MunicipalRecord>;
  selectedId: string | null;
  focusCoords: { lat: number; lng: number; zoom: number } | null;
  onSelectSection: (section: SectionRecord) => void;
  onSelectMunicipal: (mun: MunicipalRecord) => void;
}

const SPAIN_CENTER: [number, number] = [40.25, -3.55];
const SPAIN_ZOOM = 6;
const MAX_MUNICIPAL_MARKERS = 350;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixWithWhite(hex: string, factor: number): string {
  const f = Math.max(0.14, Math.min(1, factor));
  const [r, g, b] = hexToRgb(hex);
  const mr = Math.round(255 + (r - 255) * f);
  const mg = Math.round(255 + (g - 255) * f);
  const mb = Math.round(255 + (b - 255) * f);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

function turnoutColor(pct: number): string {
  if (pct >= 78) return '#0F766E';
  if (pct >= 73) return '#14B8A6';
  if (pct >= 68) return '#5EEAD4';
  if (pct >= 63) return '#BAE6FD';
  return '#E2E8F0';
}

function deltaColor(deltaPp: number | null): string {
  if (deltaPp == null) return '#CBD5E1';
  if (deltaPp >= 4) return '#0369A1';
  if (deltaPp >= 1.5) return '#38BDF8';
  if (deltaPp > -1.5) return '#F1F5F9';
  if (deltaPp > -4) return '#FCA5A5';
  return '#DC2626';
}

function computeFillColor(
  record: SectionRecord | MunicipalRecord,
  prevRecord: SectionRecord | MunicipalRecord | undefined,
  colorMode: MapColorMode,
  selectedParty: PartyCode,
): string {
  if (colorMode === 'winner') {
    const winnerShare = getPartySharePct(record.votes, record.valid_votes, record.winner);
    const strength = Math.max(0.45, Math.min(1, (winnerShare - 15) / 40));
    return mixWithWhite(PARTIES[record.winner].color, strength);
  }
  if (colorMode === 'party') {
    const share = getPartySharePct(record.votes, record.valid_votes, selectedParty);
    const intensity = Math.max(0.14, Math.min(1, share / 52));
    return mixWithWhite(PARTIES[selectedParty].color, intensity);
  }
  if (colorMode === 'turnout') {
    return turnoutColor(record.turnout_pct);
  }
  const delta = getShareDeltaPp(record, prevRecord, selectedParty);
  return deltaColor(delta);
}

function computeCollectionBounds(fc: SectionGeoCollection | null): [[number, number], [number, number]] | null {
  if (!fc || fc.features.length === 0) return null;
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;
  let found = false;

  for (const f of fc.features) {
    const ring =
      f.geometry.type === 'Polygon'
        ? (f.geometry.coordinates as number[][][])[0]
        : (f.geometry.coordinates as number[][][][])[0]?.[0];
    if (!ring) continue;
    for (const [lng, lat] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      found = true;
    }
  }

  if (!found) return null;
  return [
    [minLat, minLng],
    [maxLat, maxLng],
  ];
}

function MapViewportController({
  selectedProvince,
  selectedMunicipality,
  geoLevel,
  filteredGeo,
  geoIndex,
  focusCoords,
}: {
  selectedProvince: string;
  selectedMunicipality: string;
  geoLevel: GeoLevel;
  filteredGeo: SectionGeoCollection | null;
  geoIndex: GeoIndexEntry[];
  focusCoords: { lat: number; lng: number; zoom: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (focusCoords) {
      map.flyTo([focusCoords.lat, focusCoords.lng], focusCoords.zoom, { duration: 0.45 });
      return;
    }
    if (geoLevel === 'sections' && selectedMunicipality !== 'ALL' && filteredGeo && filteredGeo.features.length > 0) {
      const bounds = computeCollectionBounds(filteredGeo);
      if (bounds) {
        map.fitBounds(bounds, { padding: [18, 18], maxZoom: 14 });
        return;
      }
    }
    if (selectedProvince === 'ALL') {
      map.flyTo(SPAIN_CENTER, SPAIN_ZOOM, { duration: 0.45 });
      return;
    }
    const prov = geoIndex.find((g) => g.prov_code === selectedProvince);
    if (prov) {
      map.flyTo(prov.center, prov.zoom, { duration: 0.45 });
    }
  }, [map, selectedProvince, selectedMunicipality, geoLevel, filteredGeo, geoIndex, focusCoords]);

  return null;
}

export function TerritorialMap({
  geoLevel,
  colorMode,
  selectedParty,
  selectedProvince,
  selectedMunicipality,
  geoIndex,
  geoCollection,
  loadingGeo,
  sections,
  prevSectionsByCusec,
  municipal,
  prevMunicipalByCumun,
  selectedId,
  focusCoords,
  onSelectSection,
  onSelectMunicipal,
}: TerritorialMapProps) {
  const geoJsonRef = useRef<LeafletGeoJSON | null>(null);

  const sectionsByCusec = useMemo(() => {
    const m = new Map<string, SectionRecord>();
    for (const sec of sections) {
      m.set(sec.cusec, sec);
    }
    return m;
  }, [sections]);

  const filteredGeo = useMemo<SectionGeoCollection | null>(() => {
    if (!geoCollection) return null;
    const byProv =
      selectedProvince === 'ALL'
        ? geoCollection.features
        : geoCollection.features.filter((f) => f.properties.prov_code === selectedProvince);
    const byMun =
      selectedMunicipality === 'ALL'
        ? byProv
        : byProv.filter((f) => f.properties.cumun === selectedMunicipality);
    return { type: 'FeatureCollection', features: byMun };
  }, [geoCollection, selectedProvince, selectedMunicipality]);

  // Limitar marcadores en mapa nacional para evitar montar 8.131 componentes Leaflet a la vez.
  const renderedMunicipal = useMemo(() => {
    if (municipal.length <= MAX_MUNICIPAL_MARKERS) return municipal;
    return [...municipal].sort((a, b) => b.census - a.census).slice(0, MAX_MUNICIPAL_MARKERS);
  }, [municipal]);

  const styleFeature = useCallback(
    (feature?: SectionGeoFeature): PathOptions => {
      if (!feature) return {};
      const cusec = feature.properties.cusec;
      const sec = sectionsByCusec.get(cusec);
      const prev = prevSectionsByCusec.get(cusec);
      const isSelected = selectedId === cusec;

      if (!sec) {
        return {
          fillColor: '#E2E8F0',
          fillOpacity: 0.45,
          color: '#94A3B8',
          weight: 0.6,
        };
      }

      return {
        fillColor: computeFillColor(sec, prev, colorMode, selectedParty),
        fillOpacity: isSelected ? 0.96 : 0.84,
        color: isSelected ? '#0F172A' : '#FFFFFF',
        weight: isSelected ? 2.4 : 0.65,
      };
    },
    [sectionsByCusec, prevSectionsByCusec, colorMode, selectedParty, selectedId],
  );

  // Actualizar estilos sin desmontar ni reconstruir los polígonos GeoJSON.
  useEffect(() => {
    if (geoJsonRef.current) {
      geoJsonRef.current.setStyle((f) => styleFeature(f as unknown as SectionGeoFeature));
    }
  }, [styleFeature]);

  // Mantener refs actualizados para tooltips perezosos y clics sin remontar la capa.
  const latestRef = useRef({
    sectionsByCusec,
    prevSectionsByCusec,
    selectedParty,
    onSelectSection,
  });
  latestRef.current = { sectionsByCusec, prevSectionsByCusec, selectedParty, onSelectSection };

  const onEachFeature = useCallback((feature: SectionGeoFeature, layer: Layer) => {
    const cusec = feature.properties.cusec;
    layer.on({
      mouseover: () => {
        const { sectionsByCusec: sMap, prevSectionsByCusec: pMap, selectedParty: party } = latestRef.current;
        const sec = sMap.get(cusec);
        if (!sec) return;
        const prev = pMap.get(cusec);
        const winnerShare = getPartySharePct(sec.votes, sec.valid_votes, sec.winner);
        const partyShare = getPartySharePct(sec.votes, sec.valid_votes, party);
        const delta = getShareDeltaPp(sec, prev, party);
        const deltaText = delta == null ? '' : ` (${delta >= 0 ? '+' : ''}${delta.toFixed(1)} pp)`;

        const html = `
          <div style="min-width:185px">
            <div style="font-weight:600;font-size:12px;margin-bottom:2px">${sec.municipality} <span style="color:#CBD5E1">(${sec.province})</span></div>
            <div style="font-family:monospace;font-size:10px;color:#CBD5E1;margin-bottom:6px">CUSEC ${sec.cusec}</div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:2px">
              <span style="color:#CBD5E1">Ganador:</span>
              <strong>${PARTIES[sec.winner].shortName} (${winnerShare.toFixed(1)}%)</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:2px">
              <span style="color:#CBD5E1">Voto ${PARTIES[party].shortName}:</span>
              <strong>${partyShare.toFixed(1)}%${deltaText}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:2px">
              <span style="color:#CBD5E1">Participación:</span>
              <strong>${sec.turnout_pct.toFixed(1)}%</strong>
            </div>
            <div style="display:flex;justify-content:space-between;gap:12px;border-top:1px solid #334155;padding-top:4px;margin-top:4px">
              <span style="color:#CBD5E1">Renta media:</span>
              <strong>${INE_VARIABLES.net_income_person.format(sec.ine.net_income_person)}</strong>
            </div>
          </div>
        `;
        if (layer.getTooltip()) {
          layer.setTooltipContent(html);
        } else {
          layer.bindTooltip(html, { sticky: true, className: 'editorial-tooltip', direction: 'top' }).openTooltip();
        }
      },
      click: () => {
        const sec = latestRef.current.sectionsByCusec.get(cusec);
        if (sec) latestRef.current.onSelectSection(sec);
      },
    });
  }, []);

  const geoLayerKey = `${selectedProvince}-${selectedMunicipality}-${filteredGeo?.features.length ?? 0}`;

  return (
    <div className="flex flex-col">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Fig. 01 · Cartografía electoral
          </p>
          <h3 className="mt-0.5 font-serif text-lg font-bold text-slate-950">
            {geoLevel === 'sections' ? 'Secciones censales (CUSEC)' : 'Municipios (CUMUN)'}
          </h3>
          <p className="text-xs text-slate-600">
            {geoLevel === 'municipal' && renderedMunicipal.length < municipal.length
              ? `Mostrando los ${renderedMunicipal.length} municipios más poblados (de ${municipal.length.toLocaleString('es-ES')}) para fluidez. Elige una provincia para ver todos.`
              : `Pulsa sobre cualquier ${geoLevel === 'sections' ? 'sección censal' : 'municipio'} para abrir su ficha electoral y perfil INE.`}
          </p>
        </div>
        <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums">
          {geoLevel === 'sections'
            ? `${(filteredGeo?.features.length ?? 0).toLocaleString('es-ES')} polígonos`
            : `${renderedMunicipal.length.toLocaleString('es-ES')} en mapa`}
        </span>
      </div>

      <div className="relative h-[360px] w-full border border-slate-300 bg-white sm:h-[470px] lg:h-[520px]">
        {loadingGeo && geoLevel === 'sections' && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute right-3 top-3 z-[500] border border-slate-900 bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-slate-900 shadow-lg"
          >
            Cargando secciones de la provincia...
          </div>
        )}

        <MapContainer center={SPAIN_CENTER} zoom={SPAIN_ZOOM} scrollWheelZoom preferCanvas className="h-full w-full">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
          />

          <MapViewportController
            selectedProvince={selectedProvince}
            selectedMunicipality={selectedMunicipality}
            geoLevel={geoLevel}
            filteredGeo={filteredGeo}
            geoIndex={geoIndex}
            focusCoords={focusCoords}
          />

          {geoLevel === 'sections' && filteredGeo && filteredGeo.features.length > 0 && (
            <GeoJSON
              ref={geoJsonRef}
              key={geoLayerKey}
              data={filteredGeo as unknown as GeoJSON.FeatureCollection}
              style={(f) => styleFeature(f as unknown as SectionGeoFeature)}
              onEachFeature={(f, layer) => onEachFeature(f as unknown as SectionGeoFeature, layer)}
            />
          )}

          {geoLevel === 'municipal' &&
            renderedMunicipal.map((mun) => {
              if (mun.lat == null || mun.lng == null) return null;
              const prev = prevMunicipalByCumun.get(mun.cumun);
              const fill = computeFillColor(mun, prev, colorMode, selectedParty);
              const isSelected = selectedId === mun.cumun;
              const radius =
                selectedProvince === 'ALL'
                  ? Math.max(3, Math.min(16, Math.sqrt(mun.census) * 0.015))
                  : Math.max(4.5, Math.min(20, Math.sqrt(mun.census) * 0.024));
              const winnerShare = getPartySharePct(mun.votes, mun.valid_votes, mun.winner);
              const partyShare = getPartySharePct(mun.votes, mun.valid_votes, selectedParty);
              const delta = getShareDeltaPp(mun, prev, selectedParty);

              return (
                <CircleMarker
                  key={mun.cumun}
                  center={[mun.lat, mun.lng]}
                  radius={radius}
                  pathOptions={{
                    fillColor: fill,
                    fillOpacity: isSelected ? 0.96 : 0.85,
                    color: isSelected ? '#0F172A' : '#FFFFFF',
                    weight: isSelected ? 2.6 : 1,
                  }}
                  eventHandlers={{
                    click: () => onSelectMunicipal(mun),
                  }}
                >
                  <Tooltip className="editorial-tooltip" direction="top" offset={[0, -6]}>
                    <div className="min-w-[185px] space-y-1">
                      <div className="font-semibold">
                        {mun.municipality} <span className="text-slate-300">({mun.province})</span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-300">CUMUN {mun.cumun}</div>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-300">Ganador municipal:</span>
                        <strong>
                          {PARTIES[mun.winner].shortName} ({winnerShare.toFixed(1)}%)
                        </strong>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-300">Voto {PARTIES[selectedParty].shortName}:</span>
                        <strong>
                          {partyShare.toFixed(1)}%
                          {delta == null ? '' : ` (${delta >= 0 ? '+' : ''}${delta.toFixed(1)} pp)`}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-slate-300">Participación:</span>
                        <strong>{mun.turnout_pct.toFixed(1)}%</strong>
                      </div>
                    </div>
                  </Tooltip>
                </CircleMarker>
              );
            })}
        </MapContainer>

        {/* Leyenda elevada sobre el mapa (R-12: sombra reservada a overlays reales) */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-[450] max-w-[260px] border border-slate-900 bg-white px-3 py-2.5 shadow-lg">
          {colorMode === 'winner' && (
            <div>
              <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Partido ganador
              </p>
              <div className="flex flex-wrap gap-x-2.5 gap-y-1">
                {(['PP', 'PSOE', 'VOX', 'SUMAR', 'ERC', 'JUNTS', 'BILDU', 'PNV', 'BNG'] as PartyCode[]).map((p) => (
                  <span key={p} className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-900">
                    <span className="h-2.5 w-2.5" style={{ backgroundColor: PARTIES[p].color }} aria-hidden="true" />
                    {PARTIES[p].shortName}
                  </span>
                ))}
              </div>
            </div>
          )}

          {colorMode === 'party' && (
            <div>
              <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                % voto a {PARTIES[selectedParty].shortName}
              </p>
              <div className="flex items-center gap-0.5">
                {[0.15, 0.35, 0.55, 0.78, 1].map((f) => (
                  <span
                    key={f}
                    className="h-2.5 flex-1"
                    style={{ backgroundColor: mixWithWhite(PARTIES[selectedParty].color, f) }}
                  />
                ))}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600 tabular-nums">
                <span>0%</span>
                <span>25%</span>
                <span>50%+</span>
              </div>
            </div>
          )}

          {colorMode === 'turnout' && (
            <div>
              <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Participación (%)
              </p>
              <div className="flex items-center gap-0.5">
                {['#E2E8F0', '#BAE6FD', '#5EEAD4', '#14B8A6', '#0F766E'].map((c) => (
                  <span key={c} className="h-2.5 flex-1" style={{ backgroundColor: c }} />
                ))}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600 tabular-nums">
                <span>&lt;63%</span>
                <span>70%</span>
                <span>78%+</span>
              </div>
            </div>
          )}

          {colorMode === 'delta' && (
            <div>
              <p className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Cambio {PARTIES[selectedParty].shortName} vs 23J (pp)
              </p>
              <div className="flex items-center gap-0.5">
                {['#DC2626', '#FCA5A5', '#F1F5F9', '#38BDF8', '#0369A1'].map((c) => (
                  <span key={c} className="h-2.5 flex-1" style={{ backgroundColor: c }} />
                ))}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-600 tabular-nums">
                <span>-4 pp</span>
                <span>0</span>
                <span>+4 pp</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
