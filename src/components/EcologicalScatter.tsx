import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { INE_VARIABLES, PARTIES, SCATTER_X_OPTIONS } from '../constants/parties';
import { computeWeightedRegression, getPartySharePct } from '../lib/stats';
import type {
  GeoLevel,
  IneVariableKey,
  MunicipalRecord,
  PartyCode,
  SectionRecord,
} from '../types/electoral';

interface EcologicalScatterProps {
  geoLevel: GeoLevel;
  records: Array<SectionRecord | MunicipalRecord>;
  xVariable: IneVariableKey;
  onXVariableChange: (v: IneVariableKey) => void;
  yMetric: 'party' | 'turnout';
  onYMetricChange: (m: 'party' | 'turnout') => void;
  selectedParty: PartyCode;
  onSelectRecord: (record: SectionRecord | MunicipalRecord) => void;
  selectedRecord?: SectionRecord | MunicipalRecord | null;
  territoryControl?: ReactNode;
  onBackToAll?: () => void;
}

interface ScatterDatum {
  id: string;
  name: string;
  province: string;
  x: number;
  y: number;
  census: number;
  winner: PartyCode;
  raw: SectionRecord | MunicipalRecord;
}

export function EcologicalScatter({
  geoLevel,
  records,
  xVariable,
  onXVariableChange,
  yMetric,
  onYMetricChange,
  selectedParty,
  onSelectRecord,
  selectedRecord,
  territoryControl,
  onBackToAll,
}: EcologicalScatterProps) {
  const [isCompactTouch, setIsCompactTouch] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768 || Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => {
      setIsCompactTouch(window.innerWidth < 768 || Boolean(window.matchMedia?.('(pointer: coarse)').matches));
    };
    window.addEventListener('resize', update, { passive: true });
    return () => window.removeEventListener('resize', update);
  }, []);

  const selectedId = selectedRecord ? ('cusec' in selectedRecord ? selectedRecord.cusec : selectedRecord.cumun) : null;
  const xMeta = INE_VARIABLES[xVariable];
  const unitNoun = geoLevel === 'sections' ? 'secciones' : 'municipios';

  const availableXKeys = useMemo(() => {
    const set = new Set<IneVariableKey>();
    for (const key of SCATTER_X_OPTIONS) {
      if (records.some((rec) => rec.ine[key] != null && Number.isFinite(rec.ine[key]))) {
        set.add(key);
      }
    }
    return set;
  }, [records]);

  const points = useMemo<ScatterDatum[]>(() => {
    const out: ScatterDatum[] = [];
    for (const rec of records) {
      const xVal = rec.ine[xVariable];
      if (xVal == null || !Number.isFinite(xVal)) continue;
      const yVal =
        yMetric === 'turnout'
          ? rec.turnout_pct
          : getPartySharePct(rec.votes, rec.valid_votes, selectedParty);
      const id = 'cusec' in rec ? rec.cusec : rec.cumun;
      out.push({
        id,
        name: 'cusec' in rec ? `${rec.municipality} (${rec.cusec.slice(-5)})` : rec.municipality,
        province: rec.province,
        x: xVal,
        y: Number(yVal.toFixed(2)),
        census: rec.census,
        winner: rec.winner,
        raw: rec,
      });
    }
    return out;
  }, [records, xVariable, yMetric, selectedParty]);

  const regression = useMemo(
    () =>
      computeWeightedRegression(
        points.map((pt) => ({
          x: pt.x,
          y: pt.y,
          weight: pt.census,
        })),
      ),
    [points],
  );

  // Muestra visual estratificada (máx. 280 puntos) para mantener fluidez SVG sin alterar la regresión exacta.
  const displayPoints = useMemo(() => {
    const MAX_RENDERED = 280;
    if (points.length <= MAX_RENDERED) return points;

    const picked = new Map<string, ScatterDatum>();
    const byCensus = [...points].sort((a, b) => b.census - a.census);
    for (let i = 0; i < Math.min(60, byCensus.length); i += 1) {
      picked.set(byCensus[i].id, byCensus[i]);
    }

    const byX = [...points].sort((a, b) => a.x - b.x);
    const remainingSlots = MAX_RENDERED - picked.size;
    const step = byX.length / remainingSlots;
    for (let i = 0; i < remainingSlots; i += 1) {
      const candidate = byX[Math.min(byX.length - 1, Math.floor(i * step))];
      if (candidate) picked.set(candidate.id, candidate);
    }

    return Array.from(picked.values());
  }, [points]);

  const yAxisTitle =
    yMetric === 'turnout'
      ? `Participación en ${unitNoun} (%)`
      : `% voto a ${PARTIES[selectedParty].shortName} en ${unitNoun}`;

  const slopeFormatted = useMemo(() => {
    if (!regression) return 'N/D';
    if (xMeta.unit === '€') {
      const perThousand = regression.slope * 1000;
      return `${perThousand >= 0 ? '+' : ''}${perThousand.toFixed(2)} pp / 1.000 €`;
    }
    return `${regression.slope >= 0 ? '+' : ''}${regression.slope.toFixed(2)} pp / +1 pp`;
  }, [regression, xMeta.unit]);

  return (
    <div className="flex flex-col">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-serif text-base font-bold leading-snug text-slate-950 sm:text-lg">
          {yMetric === 'turnout' ? 'Participación' : `Voto a ${PARTIES[selectedParty].shortName}`} según{' '}
          {xMeta.shortLabel.toLowerCase()}
        </h3>
        {onBackToAll && (
          <button
            type="button"
            onClick={onBackToAll}
            className="border-b border-slate-700 text-xs font-semibold text-slate-900 hover:border-[#B91C1C] hover:text-[#B91C1C]"
          >
            ← Ver todos los partidos
          </button>
        )}
      </div>

      <div className="flex flex-col border border-slate-300 bg-white">
        <div className="flex flex-col gap-2.5 border-b border-slate-200 px-3 py-2.5 lg:flex-row lg:items-center lg:justify-between sm:px-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-2">
            <label className="inline-flex min-h-[38px] w-full min-w-0 items-center gap-1.5 border-b border-slate-300 pb-0.5 text-xs focus-within:border-slate-950 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-950 sm:min-h-[34px] sm:w-auto">
              <span className="shrink-0 font-mono text-[10px] uppercase text-slate-600">Eje X:</span>
              <select
                aria-label="Variable socioeconómica del eje X"
                value={xVariable}
                onChange={(e) => onXVariableChange(e.target.value as IneVariableKey)}
                className="min-w-0 flex-1 truncate bg-transparent font-semibold text-slate-950 focus:outline-none sm:flex-initial"
              >
                {SCATTER_X_OPTIONS.filter(
                  (key) => availableXKeys.size === 0 || availableXKeys.has(key) || key === xVariable,
                ).map((key) => (
                  <option key={key} value={key}>
                    {INE_VARIABLES[key].label}
                  </option>
                ))}
              </select>
            </label>

            {territoryControl}
          </div>

          <div
            className="grid w-full grid-cols-2 border border-slate-300 bg-white text-[11px] sm:inline-flex sm:w-auto sm:text-xs"
            role="group"
            aria-label="Métrica del eje Y"
          >
            <button
              type="button"
              aria-pressed={yMetric === 'party'}
              onClick={() => onYMetricChange('party')}
              className={`min-h-[38px] px-3 py-1 font-semibold transition-colors sm:min-h-[32px] sm:px-2.5 ${
                yMetric === 'party'
                  ? 'bg-slate-950 text-white'
                  : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
              }`}
            >
              % {PARTIES[selectedParty].shortName}
            </button>
            <button
              type="button"
              aria-pressed={yMetric === 'turnout'}
              onClick={() => onYMetricChange('turnout')}
              className={`min-h-[38px] border-l border-slate-300 px-3 py-1 font-semibold transition-colors sm:min-h-[32px] sm:px-2.5 ${
                yMetric === 'turnout'
                  ? 'bg-slate-950 text-white'
                  : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
              }`}
            >
              Participación
            </button>
          </div>
        </div>

        {regression && (
          <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-[#F8FAFC] px-2 py-1.5 font-mono text-xs tabular-nums">
            <div className="px-2">
              <span className="block text-[10px] uppercase text-slate-600">Correlación (r)</span>
              <strong className="text-xs text-slate-950 sm:text-sm">
                {regression.r >= 0 ? '+' : ''}
                {regression.r.toFixed(2)}
              </strong>
            </div>
            <div className="px-2">
              <span className="block text-[10px] uppercase text-slate-600">Tendencia</span>
              <strong className="text-[11px] text-slate-950 sm:text-xs">{slopeFormatted}</strong>
            </div>
            <div className="px-2">
              <span className="block text-[10px] uppercase text-slate-600">Ajuste (R²)</span>
              <strong className="text-xs text-slate-950 sm:text-sm">{regression.rSquared.toFixed(3)}</strong>
            </div>
          </div>
        )}

        {points.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
            <p className="font-serif text-base font-bold text-slate-950">
              Sin unidades con indicador {xMeta.shortLabel}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-600">
              El ámbito seleccionado no tiene registros válidos para cruzar esta variable del INE. Prueba otra provincia
              o cambia la variable del eje X.
            </p>
          </div>
        ) : (
        <div className="w-full px-1 pb-2 pt-3 sm:px-2 sm:pb-3">
          <ResponsiveContainer width="100%" height={330} minWidth={0}>
            <ScatterChart margin={{ top: 10, right: 14, bottom: 26, left: 0 }}>
              <CartesianGrid stroke="#E2E8F0" vertical={false} />
              <XAxis
                type="number"
                dataKey="x"
                name={xMeta.shortLabel}
                domain={['auto', 'auto']}
                axisLine={{ stroke: '#94A3B8' }}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#475569' }}
                tickFormatter={(val: number) =>
                  xMeta.unit === '€' ? `${Math.round(val / 1000)}k€` : `${val.toFixed(0)}%`
                }
                label={{
                  value: `${xMeta.label} (media en ${unitNoun})`,
                  position: 'insideBottom',
                  offset: -16,
                  style: { fontSize: 11, fill: '#475569', fontWeight: 500 },
                }}
              />
              <YAxis
                type="number"
                dataKey="y"
                name={yAxisTitle}
                domain={['auto', 'auto']}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#475569' }}
                tickFormatter={(val: number) => `${val.toFixed(0)}%`}
                label={{
                  value: yAxisTitle,
                  angle: -90,
                  position: 'insideLeft',
                  offset: 8,
                  style: { fontSize: 11, fill: '#475569', fontWeight: 500, textAnchor: 'middle' },
                }}
              />
              <ZAxis type="number" dataKey="census" range={[32, 160]} name="Censo" />
              <Tooltip
                cursor={isCompactTouch ? false : { strokeDasharray: '2 2', stroke: '#475569' }}
                content={({ active, payload }) => {
                  if (isCompactTouch || !active || !payload || payload.length === 0) return null;
                  const d = payload[0].payload as ScatterDatum;
                  return (
                    <div className="border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-50 shadow-lg">
                      <p className="font-semibold">
                        {d.name} <span className="font-normal text-slate-300">· {d.province}</span>
                      </p>
                      <p className="mt-1 text-slate-300">
                        {xMeta.shortLabel} en unidad:{' '}
                        <strong className="font-mono text-white tabular-nums">{xMeta.format(d.x)}</strong>
                      </p>
                      <p className="text-slate-300">
                        {yAxisTitle}:{' '}
                        <strong className="font-mono text-white tabular-nums">{d.y.toFixed(1)}%</strong>
                      </p>
                      <p className="mt-1 border-t border-slate-700 pt-1 text-[11px] text-slate-300 tabular-nums">
                        Ganador: <strong className="text-white">{PARTIES[d.winner].shortName}</strong> · Censo:{' '}
                        {d.census.toLocaleString('es-ES')}
                      </p>
                    </div>
                  );
                }}
              />

              <Scatter
                data={displayPoints}
                isAnimationActive={false}
                onClick={(node: { payload?: ScatterDatum }) => {
                  if (node?.payload?.raw) {
                    onSelectRecord(node.payload.raw);
                  }
                }}
                className="cursor-pointer"
              >
                {displayPoints.map((pt) => {
                  const isSelected = selectedId === pt.id;
                  return (
                    <Cell
                      key={pt.id}
                      fill={PARTIES[pt.winner].color}
                      fillOpacity={isSelected ? 1 : 0.82}
                      stroke={isSelected ? '#0F172A' : '#FFFFFF'}
                      strokeWidth={isSelected ? 2.4 : 1}
                    />
                  );
                })}
              </Scatter>

              {regression && (
                <ReferenceLine
                  segment={[
                    { x: regression.lineStart.x, y: Number(regression.lineStart.y.toFixed(2)) },
                    { x: regression.lineEnd.x, y: Number(regression.lineEnd.y.toFixed(2)) },
                  ]}
                  stroke="#0F172A"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  ifOverflow="extendDomain"
                />
              )}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        )}

        {selectedRecord && (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs sm:px-3.5"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span
                className="h-2.5 w-2.5 shrink-0"
                style={{ backgroundColor: PARTIES[selectedRecord.winner].color }}
                aria-hidden="true"
              />
              <strong className="font-semibold text-slate-950">{selectedRecord.municipality}</strong>
              <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                {xMeta.format(selectedRecord.ine[xVariable])} · {PARTIES[selectedParty].shortName}{' '}
                {getPartySharePct(selectedRecord.votes, selectedRecord.valid_votes, selectedParty).toFixed(1)}%
              </span>
            </div>
            <a
              href="#territorial-detail-panel"
              className="font-mono text-[11px] font-semibold text-[#B91C1C] hover:underline"
            >
              Ver ficha abajo ↓
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
