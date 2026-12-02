import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { INE_VARIABLES, PARTIES, PARTY_LIST, SCATTER_X_OPTIONS } from '../constants/parties';
import { getPartySharePct } from '../lib/stats';
import type { GeoLevel, IneVariableKey, MunicipalRecord, PartyCode, SectionRecord } from '../types/electoral';

interface TerritorialDistributionChartProps {
  geoLevel: GeoLevel;
  records: Array<SectionRecord | MunicipalRecord>;
  xVariable: IneVariableKey;
  onXVariableChange: (v: IneVariableKey) => void;
  onSelectParty: (party: PartyCode) => void;
  onSelectRecord: (record: SectionRecord | MunicipalRecord) => void;
  selectedRecord?: SectionRecord | MunicipalRecord | null;
  territoryControl?: ReactNode;
}

interface ScatterPoint {
  id: string;
  name: string;
  province: string;
  x: number;
  y: number;
  census: number;
  winner: PartyCode;
  raw: SectionRecord | MunicipalRecord;
}

interface BinDatum {
  binIndex: number;
  label: string;
  rangeLabel: string;
  avgX: number;
  unitsCount: number;
  validVotes: number;
  winner: PartyCode;
  shares: Partial<Record<PartyCode, number>>;
}

function formatAxisTick(value: number, unit: '€' | '%'): string {
  if (unit === '€') {
    return value >= 1000 ? `${Math.round(value / 1000)}k€` : `${Math.round(value)}€`;
  }
  return `${value.toFixed(0)}%`;
}

export function TerritorialDistributionChart({
  geoLevel,
  records,
  xVariable,
  onXVariableChange,
  onSelectParty,
  onSelectRecord,
  selectedRecord,
  territoryControl,
}: TerritorialDistributionChartProps) {
  const [chartType, setChartType] = useState<'scatter' | 'stacked' | 'lines'>('scatter');
  const [activeBinIndex, setActiveBinIndex] = useState<number | null>(null);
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

  // Ordenar unidades por indicador INE y agrupar en hasta 10 tramos (deciles) de igual número de unidades.
  const { bins, activeParties, totalUnits } = useMemo(() => {
    const validRecords = records
      .filter((rec) => rec.ine[xVariable] != null && Number.isFinite(rec.ine[xVariable]) && rec.valid_votes > 0)
      .sort((a, b) => (a.ine[xVariable] ?? 0) - (b.ine[xVariable] ?? 0));

    if (validRecords.length === 0) {
      return { bins: [] as BinDatum[], activeParties: [] as PartyCode[], totalUnits: 0 };
    }

    const numBins = validRecords.length >= 20 ? 10 : Math.min(5, validRecords.length);
    const partyTotals = new Map<PartyCode, number>();
    const outBins: BinDatum[] = [];

    for (let i = 0; i < numBins; i += 1) {
      const start = Math.floor((i * validRecords.length) / numBins);
      const end = Math.floor(((i + 1) * validRecords.length) / numBins);
      const slice = validRecords.slice(start, Math.max(start + 1, end));
      if (slice.length === 0) continue;

      let votesSum = 0;
      let censusSum = 0;
      let weightedX = 0;
      const partyVotes: Partial<Record<PartyCode, number>> = {};

      for (const rec of slice) {
        const xv = rec.ine[xVariable] ?? 0;
        votesSum += rec.valid_votes;
        censusSum += rec.census;
        weightedX += xv * rec.census;
        for (const p of PARTY_LIST) {
          const v = rec.votes[p] ?? 0;
          if (v > 0) {
            partyVotes[p] = (partyVotes[p] ?? 0) + v;
            partyTotals.set(p, (partyTotals.get(p) ?? 0) + v);
          }
        }
      }

      const avgX = censusSum > 0 ? weightedX / censusSum : (slice[0].ine[xVariable] ?? 0);
      const minX = slice[0].ine[xVariable] ?? avgX;
      const maxX = slice[slice.length - 1].ine[xVariable] ?? avgX;
      const shares: Partial<Record<PartyCode, number>> = {};
      let bestParty: PartyCode = 'OTROS';
      let bestPct = -1;

      for (const p of PARTY_LIST) {
        const v = partyVotes[p] ?? 0;
        if (v > 0 && votesSum > 0) {
          const pct = Number(((v / votesSum) * 100).toFixed(1));
          shares[p] = pct;
          if (p !== 'OTROS' && pct > bestPct) {
            bestPct = pct;
            bestParty = p;
          }
        } else {
          shares[p] = 0;
        }
      }

      outBins.push({
        binIndex: i + 1,
        label: formatAxisTick(avgX, xMeta.unit),
        rangeLabel: `${xMeta.format(minX)} a ${xMeta.format(maxX)}`,
        avgX,
        unitsCount: slice.length,
        validVotes: votesSum,
        winner: bestParty,
        shares,
      });
    }

    const sortedParties = Array.from(partyTotals.entries())
      .filter(([, total]) => total > 0)
      .sort((a, b) => {
        if (a[0] === 'OTROS') return 1;
        if (b[0] === 'OTROS') return -1;
        return b[1] - a[1];
      })
      .map(([p]) => p);

    return { bins: outBins, activeParties: sortedParties, totalUnits: validRecords.length };
  }, [records, xVariable, xMeta]);

  const chartData = useMemo(
    () =>
      bins.map((b) => {
        const row: Record<string, string | number> = {
          label: b.label,
          binIndex: b.binIndex,
          rangeLabel: b.rangeLabel,
          unitsCount: b.unitsCount,
          validVotes: b.validVotes,
          avgX: b.avgX,
        };
        for (const p of activeParties) {
          row[p] = b.shares[p] ?? 0;
        }
        return row;
      }),
    [bins, activeParties],
  );

  // En vista de líneas mostrar hasta los 6 partidos principales (excluyendo OTROS) para lectura limpia.
  const lineParties = useMemo(
    () => activeParties.filter((p) => p !== 'OTROS').slice(0, 6),
    [activeParties],
  );

  // Muestra visual estratificada (máx. 280 puntos) para la nube global coloreada por partido ganador.
  const scatterPoints = useMemo<ScatterPoint[]>(() => {
    const all: ScatterPoint[] = [];
    for (const rec of records) {
      const xv = rec.ine[xVariable];
      if (xv == null || !Number.isFinite(xv) || rec.valid_votes <= 0) continue;
      const winnerShare = getPartySharePct(rec.votes, rec.valid_votes, rec.winner);
      const id = 'cusec' in rec ? rec.cusec : rec.cumun;
      all.push({
        id,
        name: 'cusec' in rec ? `${rec.municipality} (${rec.cusec.slice(-5)})` : rec.municipality,
        province: rec.province,
        x: xv,
        y: Number(winnerShare.toFixed(1)),
        census: rec.census,
        winner: rec.winner,
        raw: rec,
      });
    }
    const MAX_POINTS = 280;
    if (all.length <= MAX_POINTS) return all;

    const picked = new Map<string, ScatterPoint>();
    const byCensus = [...all].sort((a, b) => b.census - a.census);
    for (let i = 0; i < Math.min(70, byCensus.length); i += 1) {
      picked.set(byCensus[i].id, byCensus[i]);
    }
    const byX = [...all].sort((a, b) => a.x - b.x);
    const remaining = MAX_POINTS - picked.size;
    const step = byX.length / remaining;
    for (let i = 0; i < remaining; i += 1) {
      const pt = byX[Math.min(byX.length - 1, Math.floor(i * step))];
      if (pt) picked.set(pt.id, pt);
    }
    return Array.from(picked.values());
  }, [records, xVariable]);

  return (
    <div className="flex flex-col">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-serif text-base font-bold leading-snug text-slate-950 sm:text-lg">
          Qué votan los {unitNoun} según su {xMeta.shortLabel.toLowerCase()}
        </h3>
        <p className="text-[11px] text-slate-600">
          {chartType === 'scatter'
            ? 'Pulsa cualquier punto para ver su ficha.'
            : `${totalUnits.toLocaleString('es-ES')} ${unitNoun} en ${bins.length} tramos.`}
        </p>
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
            id="tour-territorial-charts"
            className="grid w-full grid-cols-3 border border-slate-300 bg-white text-[11px] sm:inline-flex sm:w-auto sm:text-xs"
            role="group"
            aria-label="Tipo de gráfico"
          >
            <button
              type="button"
              aria-pressed={chartType === 'scatter'}
              onClick={() => setChartType('scatter')}
              className={`min-h-[38px] px-2 py-1 font-semibold transition-colors sm:min-h-[32px] sm:px-2.5 ${
                chartType === 'scatter'
                  ? 'bg-slate-950 text-white'
                  : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
              }`}
            >
              Nube de puntos
            </button>
            <button
              type="button"
              aria-pressed={chartType === 'stacked'}
              onClick={() => setChartType('stacked')}
              className={`min-h-[38px] border-l border-slate-300 px-2 py-1 font-semibold transition-colors sm:min-h-[32px] sm:px-2.5 ${
                chartType === 'stacked'
                  ? 'bg-slate-950 text-white'
                  : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
              }`}
            >
              Barras 100%
            </button>
            <button
              type="button"
              aria-pressed={chartType === 'lines'}
              onClick={() => setChartType('lines')}
              className={`min-h-[38px] border-l border-slate-300 px-2 py-1 font-semibold transition-colors sm:min-h-[32px] sm:px-2.5 ${
                chartType === 'lines'
                  ? 'bg-slate-950 text-white'
                  : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
              }`}
            >
              Curvas
            </button>
          </div>
        </div>

        {/* Leyenda interactiva en una sola fila desplazable en móvil */}
        {activeParties.length > 0 && (
          <div className="flex flex-nowrap items-center gap-x-3 gap-y-1 overflow-x-auto border-b border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-[11px] sm:flex-wrap sm:px-3.5">
            {(chartType === 'lines' ? lineParties : activeParties.slice(0, 9)).map((party) => (
              <button
                key={party}
                type="button"
                onClick={() => onSelectParty(party)}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap py-0.5 font-semibold text-slate-900 hover:text-[#B91C1C]"
                title={`Ver gráfico de dispersión solo de ${PARTIES[party].name}`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0"
                  style={{ backgroundColor: PARTIES[party].color }}
                  aria-hidden="true"
                />
                <span>{PARTIES[party].shortName}</span>
              </button>
            ))}
          </div>
        )}

        {bins.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
            <p className="font-serif text-base font-bold text-slate-950">
              Sin unidades con indicador {xMeta.shortLabel}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-600">
              El ámbito seleccionado no tiene registros válidos para cruzar esta variable del INE.
            </p>
          </div>
        ) : (
          <div className="w-full px-1 pb-2 pt-3 sm:px-2 sm:pb-3">
            <ResponsiveContainer width="100%" height={330} minWidth={0}>
              {chartType === 'scatter' ? (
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
                    tickFormatter={(v: number) => formatAxisTick(v, xMeta.unit)}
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
                    name="% del partido ganador"
                    domain={['auto', 'auto']}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v: number) => `${v}%`}
                    width={38}
                  />
                  <ZAxis type="number" dataKey="census" range={[32, 160]} name="Censo" />
                  <Tooltip
                    cursor={isCompactTouch ? false : { strokeDasharray: '2 2', stroke: '#475569' }}
                    content={({ active, payload }) => {
                      if (isCompactTouch || !active || !payload || payload.length === 0) return null;
                      const d = payload[0].payload as ScatterPoint;
                      return (
                        <div className="border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-50 shadow-lg">
                          <p className="font-semibold">
                            {d.name} <span className="font-normal text-slate-300">· {d.province}</span>
                          </p>
                          <p className="mt-1 text-slate-300">
                            {xMeta.shortLabel}:{' '}
                            <strong className="font-mono text-white tabular-nums">{xMeta.format(d.x)}</strong>
                          </p>
                          <p className="text-slate-300">
                            Ganador:{' '}
                            <strong className="font-mono text-white tabular-nums">
                              {PARTIES[d.winner].shortName} ({d.y.toFixed(1)}%)
                            </strong>
                          </p>
                          <p className="mt-1 border-t border-slate-700 pt-1 text-[11px] text-slate-300 tabular-nums">
                            Censo: {d.census.toLocaleString('es-ES')} · Pulsa para ver ficha abajo
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Scatter
                    data={scatterPoints}
                    isAnimationActive={false}
                    onClick={(node: { payload?: ScatterPoint }) => {
                      if (node?.payload?.raw) {
                        onSelectRecord(node.payload.raw);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {scatterPoints.map((pt) => {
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
                </ScatterChart>
              ) : chartType === 'stacked' ? (
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 12, bottom: 26, left: 0 }}
                  onClick={(state) => {
                    const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : null;
                    if (idx != null && bins[idx]) setActiveBinIndex(idx);
                  }}
                >
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    label={{
                      value: `${xMeta.shortLabel} media por tramo (menor → mayor)`,
                      position: 'insideBottom',
                      offset: -16,
                      style: { fontSize: 11, fill: '#475569', fontWeight: 500 },
                    }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v: number) => `${v}%`}
                    width={38}
                  />
                  <Tooltip
                    cursor={isCompactTouch ? false : { fill: 'rgba(15, 23, 42, 0.06)' }}
                    content={({ active, payload }) => {
                      if (isCompactTouch || !active || !payload || payload.length === 0) return null;
                      const idx = Number(payload[0].payload.binIndex) - 1;
                      const b = bins[idx];
                      if (!b) return null;
                      const rows = activeParties
                        .map((p) => ({ party: p, pct: b.shares[p] ?? 0 }))
                        .filter((r) => r.pct >= 0.5)
                        .sort((a, bRow) => {
                          if (a.party === 'OTROS') return 1;
                          if (bRow.party === 'OTROS') return -1;
                          return bRow.pct - a.pct;
                        });
                      return (
                        <div className="min-w-[200px] border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-50 shadow-lg">
                          <p className="font-mono text-[10px] uppercase text-slate-300">
                            Tramo {b.binIndex}/{bins.length} · {b.unitsCount.toLocaleString('es-ES')} {unitNoun}
                          </p>
                          <p className="mt-0.5 font-semibold text-white">
                            {xMeta.shortLabel}: {b.rangeLabel}
                          </p>
                          <div className="mt-2 space-y-1 border-t border-slate-700 pt-1.5 font-mono tabular-nums">
                            {rows.slice(0, 7).map((r) => (
                              <div key={r.party} className="flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1.5 font-sans text-slate-200">
                                  <span
                                    className="h-2 w-2 shrink-0"
                                    style={{ backgroundColor: PARTIES[r.party].color }}
                                  />
                                  {PARTIES[r.party].shortName}
                                </span>
                                <strong className="text-white">{r.pct.toFixed(1)}%</strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }}
                  />
                  {activeParties.map((party) => (
                    <Bar
                      key={party}
                      dataKey={party}
                      stackId="vote"
                      fill={PARTIES[party].color}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              ) : (
                <LineChart
                  data={chartData}
                  margin={{ top: 8, right: 14, bottom: 26, left: 0 }}
                  onClick={(state) => {
                    const idx = typeof state?.activeTooltipIndex === 'number' ? state.activeTooltipIndex : null;
                    if (idx != null && bins[idx]) setActiveBinIndex(idx);
                  }}
                >
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    label={{
                      value: `${xMeta.shortLabel} media por tramo (menor → mayor)`,
                      position: 'insideBottom',
                      offset: -16,
                      style: { fontSize: 11, fill: '#475569', fontWeight: 500 },
                    }}
                  />
                  <YAxis
                    domain={[0, 'auto']}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    tickFormatter={(v: number) => `${v}%`}
                    width={38}
                  />
                  <Tooltip
                    cursor={isCompactTouch ? false : { stroke: '#94A3B8' }}
                    content={({ active, payload }) => {
                      if (isCompactTouch || !active || !payload || payload.length === 0) return null;
                      const idx = Number(payload[0].payload.binIndex) - 1;
                      const b = bins[idx];
                      if (!b) return null;
                      const rows = lineParties
                        .map((p) => ({ party: p, pct: b.shares[p] ?? 0 }))
                        .filter((r) => r.pct > 0)
                        .sort((a, bRow) => bRow.pct - a.pct);
                      return (
                        <div className="min-w-[200px] border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-50 shadow-lg">
                          <p className="font-mono text-[10px] uppercase text-slate-300">
                            Tramo {b.binIndex}/{bins.length} · {b.unitsCount.toLocaleString('es-ES')} {unitNoun}
                          </p>
                          <p className="mt-0.5 font-semibold text-white">
                            {xMeta.shortLabel}: {b.rangeLabel}
                          </p>
                          <div className="mt-2 space-y-1 border-t border-slate-700 pt-1.5 font-mono tabular-nums">
                            {rows.map((r) => (
                              <div key={r.party} className="flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1.5 font-sans text-slate-200">
                                  <span
                                    className="h-2 w-2 shrink-0"
                                    style={{ backgroundColor: PARTIES[r.party].color }}
                                  />
                                  {PARTIES[r.party].shortName}
                                </span>
                                <strong className="text-white">{r.pct.toFixed(1)}%</strong>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }}
                  />
                  {lineParties.map((party) => (
                    <Line
                      key={party}
                      type="monotone"
                      dataKey={party}
                      stroke={PARTIES[party].color}
                      strokeWidth={2.5}
                      dot={{ r: 3, strokeWidth: 1, fill: PARTIES[party].color }}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        )}

        {/* Lectura inline discreta (sin pop-up): muestra el punto o tramo tocado y enlaza a la ficha de abajo */}
        {chartType === 'scatter' && selectedRecord && (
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
                {xMeta.format(selectedRecord.ine[xVariable])} · {PARTIES[selectedRecord.winner].shortName}{' '}
                {getPartySharePct(selectedRecord.votes, selectedRecord.valid_votes, selectedRecord.winner).toFixed(1)}%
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

        {chartType !== 'scatter' && activeBinIndex != null && bins[activeBinIndex] && (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs sm:px-3.5"
          >
            <span className="font-mono text-[11px] text-slate-700 tabular-nums">
              <strong className="text-slate-950">
                Tramo {bins[activeBinIndex].binIndex}/{bins.length}
              </strong>{' '}
              ({bins[activeBinIndex].rangeLabel})
            </span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums">
              {activeParties
                .filter((p) => p !== 'OTROS' && (bins[activeBinIndex].shares[p] ?? 0) >= 2)
                .slice(0, 4)
                .map((p) => (
                  <span key={p} className="inline-flex items-center gap-1 text-slate-900">
                    <span className="h-2 w-2" style={{ backgroundColor: PARTIES[p].color }} aria-hidden="true" />
                    <span className="font-sans font-semibold">{PARTIES[p].shortName}</span>
                    <strong>{(bins[activeBinIndex].shares[p] ?? 0).toFixed(1)}%</strong>
                  </span>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
