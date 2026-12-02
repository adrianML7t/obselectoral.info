import { useMemo, useState } from 'react';
import { PARTIES } from '../constants/parties';
import { getPartySharePct, getShareDeltaPp, getTopDeltaParty } from '../lib/stats';
import type {
  MapColorMode,
  PartyCode,
  ProvinceGeoCollection,
  ProvinceGeoFeature,
  ProvinceRecord,
} from '../types/electoral';

interface SpainProvinceMapProps {
  geo: ProvinceGeoCollection;
  provinces: ProvinceRecord[];
  prevByCode: Map<string, ProvinceRecord>;
  colorMode: MapColorMode;
  selectedParty: PartyCode | 'ALL';
  selectedCode: string;
  onSelectProvince: (code: string) => void;
}

const VIEWBOX_W = 820;
const VIEWBOX_H = 610;

const MAIN_LON_MIN = -9.45;
const MAIN_LAT_MAX = 43.95;
const MAIN_COS = Math.cos((40 * Math.PI) / 180);
const MAIN_SCALE = 60;
const MAIN_OFFSET_X = 148;
const MAIN_OFFSET_Y = 24;

const CAN_BOX = { x: 16, y: 468, w: 256, h: 126 };
const CAN_LON_MIN = -18.25;
const CAN_LAT_MAX = 29.35;
const CAN_COS = Math.cos((28.4 * Math.PI) / 180);
const CAN_SCALE = 51;
const CAN_OFFSET_X = CAN_BOX.x + 22;
const CAN_OFFSET_Y = CAN_BOX.y + 30;

function projectPoint(lon: number, lat: number, isCanary: boolean): [number, number] {
  if (isCanary) {
    const x = CAN_OFFSET_X + (lon - CAN_LON_MIN) * CAN_COS * CAN_SCALE;
    const y = CAN_OFFSET_Y + (CAN_LAT_MAX - lat) * CAN_SCALE;
    return [x, y];
  }
  const x = MAIN_OFFSET_X + (lon - MAIN_LON_MIN) * MAIN_COS * MAIN_SCALE;
  const y = MAIN_OFFSET_Y + (MAIN_LAT_MAX - lat) * MAIN_SCALE;
  return [x, y];
}

function featureToSvgPath(feature: ProvinceGeoFeature): string {
  const isCanary = feature.properties.is_canary;
  const geom = feature.geometry;
  const polygons = geom.type === 'Polygon' ? [geom.coordinates as number[][][]] : (geom.coordinates as number[][][][]);
  const parts: string[] = [];

  for (const poly of polygons) {
    for (const ring of poly) {
      if (ring.length < 3) continue;
      const cmds = ring.map(([lon, lat], idx) => {
        const [x, y] = projectPoint(lon, lat, isCanary);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      });
      parts.push(`${cmds.join(' ')} Z`);
    }
  }
  return parts.join(' ');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixWithWhite(hex: string, factor: number): string {
  const f = Math.max(0.18, Math.min(1, factor));
  const [r, g, b] = hexToRgb(hex);
  const mr = Math.round(255 + (r - 255) * f);
  const mg = Math.round(255 + (g - 255) * f);
  const mb = Math.round(255 + (b - 255) * f);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

function turnoutColor(pct: number): string {
  if (pct >= 74) return '#0F766E';
  if (pct >= 71) return '#14B8A6';
  if (pct >= 68) return '#5EEAD4';
  if (pct >= 64) return '#BAE6FD';
  return '#E2E8F0';
}

function deltaColor(deltaPp: number | null): string {
  if (deltaPp == null) return '#CBD5E1';
  if (deltaPp >= 3) return '#0369A1';
  if (deltaPp >= 1) return '#38BDF8';
  if (deltaPp > -1) return '#F1F5F9';
  if (deltaPp > -3) return '#FCA5A5';
  return '#DC2626';
}

function computeProvinceFill(
  rec: ProvinceRecord | undefined,
  prev: ProvinceRecord | undefined,
  colorMode: MapColorMode,
  selectedParty: PartyCode | 'ALL',
): string {
  if (!rec) return '#E2E8F0';
  if (colorMode === 'winner') {
    const share = getPartySharePct(rec.votes, rec.valid_votes, rec.winner);
    const strength = Math.max(0.45, Math.min(1, (share - 18) / 34));
    return mixWithWhite(PARTIES[rec.winner].color, strength);
  }
  if (colorMode === 'party') {
    const party: PartyCode = selectedParty === 'ALL' ? 'PP' : selectedParty;
    const share = getPartySharePct(rec.votes, rec.valid_votes, party);
    const strength = Math.max(0.16, Math.min(1, share / 48));
    return mixWithWhite(PARTIES[party].color, strength);
  }
  if (colorMode === 'turnout') {
    return turnoutColor(rec.turnout_pct);
  }
  if (selectedParty === 'ALL') {
    const top = getTopDeltaParty(rec, prev);
    if (!top || top.deltaPp <= 0) return '#E2E8F0';
    const strength = Math.max(0.32, Math.min(1, top.deltaPp / 9));
    return mixWithWhite(PARTIES[top.party].color, strength);
  }
  const delta = getShareDeltaPp(rec, prev, selectedParty);
  return deltaColor(delta);
}

export function SpainProvinceMap({
  geo,
  provinces,
  prevByCode,
  colorMode,
  selectedParty,
  selectedCode,
  onSelectProvince,
}: SpainProvinceMapProps) {
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [focusedCode, setFocusedCode] = useState<string | null>(null);

  const provinceByCode = useMemo(() => {
    const m = new Map<string, ProvinceRecord>();
    for (const p of provinces) m.set(p.prov_code, p);
    return m;
  }, [provinces]);

  const projectedFeatures = useMemo(
    () =>
      geo.features.map((feat) => ({
        code: feat.properties.prov_code,
        name: feat.properties.name,
        ccaa: feat.properties.ccaa,
        isCanary: feat.properties.is_canary,
        d: featureToSvgPath(feat),
      })),
    [geo],
  );

  // Pintar primero las no activas y al final hover + seleccionada para que su trazo negro quede nítido encima.
  const orderedFeatures = useMemo(() => {
    return [...projectedFeatures].sort((a, b) => {
      const rank = (code: string) => (code === selectedCode ? 2 : code === hoveredCode ? 1 : 0);
      return rank(a.code) - rank(b.code);
    });
  }, [projectedFeatures, selectedCode, hoveredCode]);

  const activePreview = provinceByCode.get(hoveredCode ?? selectedCode) ?? null;
  const activePreviewPrev = activePreview ? prevByCode.get(activePreview.prov_code) : undefined;
  const activePreviewTopDelta =
    colorMode === 'delta' && selectedParty === 'ALL'
      ? getTopDeltaParty(activePreview ?? undefined, activePreviewPrev)
      : null;

  const winnerLegendParties = useMemo(() => {
    const counts = new Map<PartyCode, number>();
    for (const p of provinces) {
      counts.set(p.winner, (counts.get(p.winner) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([party]) => party);
  }, [provinces]);

  const topDeltaLegendParties = useMemo(() => {
    if (colorMode !== 'delta' || selectedParty !== 'ALL') return [];
    const counts = new Map<PartyCode, number>();
    for (const p of provinces) {
      const top = getTopDeltaParty(p, prevByCode.get(p.prov_code));
      if (top && top.deltaPp > 0) {
        counts.set(top.party, (counts.get(top.party) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([party, count]) => ({ party, count }));
  }, [colorMode, selectedParty, provinces, prevByCode]);

  const ceuta = provinceByCode.get('51');
  const melilla = provinceByCode.get('52');

  return (
    <div className="border border-slate-300 bg-white">
      {/* Banda compacta de lectura rápida al pasar el cursor o tocar una provincia */}
      <div
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs sm:px-3.5"
      >
        {activePreview ? (
          <>
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 shrink-0"
                style={{
                  backgroundColor: activePreviewTopDelta
                    ? PARTIES[activePreviewTopDelta.party].color
                    : PARTIES[activePreview.winner].color,
                }}
                aria-hidden="true"
              />
              <strong className="truncate font-semibold text-slate-950">{activePreview.province}</strong>
              <span className="hidden text-slate-600 sm:inline">({activePreview.ccaa})</span>
              <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                · {activePreview.seats} {activePreview.seats === 1 ? 'esc.' : 'esc.'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-800 tabular-nums">
              {activePreviewTopDelta ? (
                <span>
                  Subida:{' '}
                  <strong className="text-slate-950">
                    {PARTIES[activePreviewTopDelta.party].shortName}{' '}
                    {activePreviewTopDelta.deltaPp >= 0 ? '+' : ''}
                    {activePreviewTopDelta.deltaPp.toFixed(1)} pp
                  </strong>
                </span>
              ) : (
                <span>
                  <strong className="text-slate-950">
                    {PARTIES[activePreview.winner].shortName}{' '}
                    {getPartySharePct(activePreview.votes, activePreview.valid_votes, activePreview.winner).toFixed(1)}%
                  </strong>
                </span>
              )}
              <span>
                Part. <strong className="text-slate-950">{activePreview.turnout_pct.toFixed(1)}%</strong>
              </span>
              <a
                href="#province-detail-panel"
                className="font-semibold text-[#B91C1C] hover:underline lg:hidden"
              >
                Abajo ↓
              </a>
              {activePreviewPrev && selectedParty !== 'ALL' && (
                <span className="hidden sm:inline">
                  Δ {PARTIES[selectedParty].shortName}:{' '}
                  <strong className="text-slate-950">
                    {(() => {
                      const d = getShareDeltaPp(activePreview, activePreviewPrev, selectedParty);
                      if (d == null) return 'N/D';
                      return `${d >= 0 ? '+' : ''}${d.toFixed(1)} pp`;
                    })()}
                  </strong>
                </span>
              )}
            </div>
          </>
        ) : (
          <span className="text-slate-600">Pulsa una provincia en el mapa para ver sus cifras.</span>
        )}
      </div>

      <div className="relative p-2 sm:p-3.5">
        <svg
          viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Mapa interactivo de las 52 provincias de España con resultados electorales"
        >
            {/* Recuadro cartográfico clásico de prensa para Canarias */}
            <rect
              x={CAN_BOX.x}
              y={CAN_BOX.y}
              width={CAN_BOX.w}
              height={CAN_BOX.h}
              fill="#F8FAFC"
              stroke="#94A3B8"
              strokeWidth={1}
            />
            <text
              x={CAN_BOX.x + 10}
              y={CAN_BOX.y + 18}
              fill="#475569"
              fontSize="10"
              fontWeight="700"
              fontFamily="'IBM Plex Mono', monospace"
              letterSpacing="0.06em"
            >
              CANARIAS (15 ESC.)
            </text>

            {orderedFeatures.map((feat) => {
              const rec = provinceByCode.get(feat.code);
              const prev = prevByCode.get(feat.code);
              const fill = computeProvinceFill(rec, prev, colorMode, selectedParty);
              const isSelected = feat.code === selectedCode;
              const isHovered = feat.code === hoveredCode;
              const isFocused = feat.code === focusedCode;
              const winnerLabel = rec
                ? `${PARTIES[rec.winner].shortName} ${getPartySharePct(rec.votes, rec.valid_votes, rec.winner).toFixed(1)}%`
                : 'Sin datos';

              return (
                <path
                  key={feat.code}
                  d={feat.d}
                  fill={fill}
                  stroke={isFocused ? '#B91C1C' : isSelected ? '#0F172A' : isHovered ? '#334155' : '#FFFFFF'}
                  strokeWidth={isFocused ? 2.8 : isSelected ? 2.4 : isHovered ? 1.5 : 0.9}
                  strokeLinejoin="round"
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${feat.name}, ${feat.ccaa}: ${winnerLabel}${rec ? `, participación ${rec.turnout_pct.toFixed(1)}%, ${rec.seats} escaños` : ''}`}
                  className="cursor-pointer transition-opacity duration-150 focus:outline-none"
                  style={{ opacity: hoveredCode && !isHovered && !isSelected ? 0.86 : 1 }}
                  onMouseEnter={() => setHoveredCode(feat.code)}
                  onMouseLeave={() => setHoveredCode((curr) => (curr === feat.code ? null : curr))}
                  onFocus={() => {
                    setFocusedCode(feat.code);
                    setHoveredCode(feat.code);
                  }}
                  onBlur={() => {
                    setFocusedCode((curr) => (curr === feat.code ? null : curr));
                    setHoveredCode((curr) => (curr === feat.code ? null : curr));
                  }}
                  onClick={() => onSelectProvince(feat.code)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectProvince(feat.code);
                    }
                  }}
                />
              );
            })}
          </svg>

          {/* Accesos táctiles directos para Ceuta y Melilla + leyenda compacta */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[ceuta, melilla].map((city) => {
                if (!city) return null;
                const active = selectedCode === city.prov_code;
                const fill = computeProvinceFill(city, prevByCode.get(city.prov_code), colorMode, selectedParty);
                return (
                  <button
                    key={city.prov_code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectProvince(city.prov_code)}
                    onMouseEnter={() => setHoveredCode(city.prov_code)}
                    onMouseLeave={() => setHoveredCode(null)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 border px-2.5 py-1 text-[11px] font-semibold transition-colors sm:min-h-[28px] ${
                      active
                        ? 'border-slate-950 bg-slate-950 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:border-slate-950 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="h-2 w-2 border border-slate-950/30"
                      style={{ backgroundColor: fill }}
                      aria-hidden="true"
                    />
                    <span>{city.province}</span>
                  </button>
                );
              })}
            </div>

            {/* Leyenda cartográfica inline */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {colorMode === 'winner' && (
                <>
                  {winnerLegendParties.map((p) => (
                    <span key={p} className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-900">
                      <span className="h-2.5 w-2.5" style={{ backgroundColor: PARTIES[p].color }} aria-hidden="true" />
                      {PARTIES[p].shortName}
                    </span>
                  ))}
                </>
              )}

              {colorMode === 'party' && (
                <div className="flex items-center gap-2 font-mono text-[10px] text-slate-600 tabular-nums">
                  <span>0%</span>
                  <div className="flex w-24 gap-0.5 sm:w-28">
                    {[0.18, 0.38, 0.58, 0.78, 1].map((f) => (
                      <span
                        key={f}
                        className="h-2.5 flex-1"
                        style={{
                          backgroundColor: mixWithWhite(
                            PARTIES[selectedParty === 'ALL' ? 'PP' : selectedParty].color,
                            f,
                          ),
                        }}
                      />
                    ))}
                  </div>
                  <span>48%+ ({PARTIES[selectedParty === 'ALL' ? 'PP' : selectedParty].shortName})</span>
                </div>
              )}

              {colorMode === 'turnout' && (
                <div className="flex items-center gap-2 font-mono text-[10px] text-slate-600 tabular-nums">
                  <span>&lt;64%</span>
                  <div className="flex w-24 gap-0.5 sm:w-28">
                    {['#E2E8F0', '#BAE6FD', '#5EEAD4', '#14B8A6', '#0F766E'].map((c) => (
                      <span key={c} className="h-2.5 flex-1" style={{ backgroundColor: c }} />
                    ))}
                  </div>
                  <span>74%+</span>
                </div>
              )}

              {colorMode === 'delta' && selectedParty === 'ALL' && (
                <>
                  <span className="font-mono text-[10px] font-semibold uppercase text-slate-600">Mayor subida:</span>
                  {topDeltaLegendParties.map(({ party, count }) => (
                    <span key={party} className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-900">
                      <span className="h-2.5 w-2.5" style={{ backgroundColor: PARTIES[party].color }} aria-hidden="true" />
                      {PARTIES[party].shortName}
                      <span className="font-mono text-[10px] text-slate-600">({count})</span>
                    </span>
                  ))}
                </>
              )}

              {colorMode === 'delta' && selectedParty !== 'ALL' && (
                <div className="flex items-center gap-2 font-mono text-[10px] text-slate-600 tabular-nums">
                  <span>-3 pp</span>
                  <div className="flex w-24 gap-0.5 sm:w-28">
                    {['#DC2626', '#FCA5A5', '#F1F5F9', '#38BDF8', '#0369A1'].map((c) => (
                      <span key={c} className="h-2.5 flex-1" style={{ backgroundColor: c }} />
                    ))}
                  </div>
                  <span>+3 pp ({PARTIES[selectedParty].shortName})</span>
                </div>
              )}
            </div>
          </div>
      </div>
    </div>
  );
}
