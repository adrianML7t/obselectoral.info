import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ErrorBar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PARTIES } from '../constants/parties';
import type { CisAnalysisResult, CisPartyCode, ElectionYear } from '../types/electoral';

interface CisVoteChartProps {
  analysis: CisAnalysisResult;
  comparisonAnalysis?: CisAnalysisResult | null;
  activeYear: ElectionYear;
  onClearFilters: () => void;
}

export function CisVoteChart({
  analysis,
  comparisonAnalysis,
  activeYear,
  onClearFilters,
}: CisVoteChartProps) {
  const [forceTechnicalInspect, setForceTechnicalInspect] = useState(false);

  // Reiniciar el override técnico en cuanto la submuestra recupera n >= 50.
  useEffect(() => {
    if (analysis.status !== 'insufficient') {
      setForceTechnicalInspect(false);
    }
  }, [analysis.status, analysis.n]);

  const isBlocked = analysis.status === 'insufficient' && !forceTechnicalInspect;

  const compMap = new Map<CisPartyCode, number>();
  if (comparisonAnalysis && comparisonAnalysis.status !== 'insufficient') {
    for (const est of comparisonAnalysis.estimates) {
      compMap.set(est.party, est.pct);
    }
  }

  const chartData = analysis.estimates.map((est) => ({
    party: est.party,
    label: PARTIES[est.party].shortName,
    name: PARTIES[est.party].name,
    color: PARTIES[est.party].color,
    pct: Number(est.pct.toFixed(2)),
    me95Pct: Number(est.me95Pct.toFixed(2)),
    ciLowPct: Number(est.ciLowPct.toFixed(1)),
    ciHighPct: Number(est.ciHighPct.toFixed(1)),
    unweightedCount: est.unweightedCount,
    errorTuple: [
      Number((est.pct - est.ciLowPct).toFixed(2)),
      Number((est.ciHighPct - est.pct).toFixed(2)),
    ] as [number, number],
  }));

  return (
    <section className="border-t-2 border-slate-950 pt-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
            Fig. 01 · Estimación individual de voto ({activeYear === '2026' ? '29N 2026' : '23J 2023'})
          </p>
          <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">
            Distribución de voto estimado del segmento
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Barras horizontales ordenadas con bigotes de margen de error al 95% (IC acotado a [0%, 100%]).
          </p>
        </div>

        {analysis.status === 'insufficient' && forceTechnicalInspect && (
          <button
            type="button"
            onClick={() => setForceTechnicalInspect(false)}
            className="inline-flex min-h-[44px] items-center border border-[#9F1239] bg-[#FFF1F2] px-3.5 py-1.5 text-xs font-semibold text-[#9F1239] transition-colors hover:bg-rose-100 active:bg-rose-200 sm:min-h-[34px]"
          >
            Volver a bloquear
          </button>
        )}
      </div>

      {isBlocked ? (
        <div className="embargo-hatch border-y-2 border-[#9F1239] bg-white px-6 py-10 sm:px-10">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#9F1239]">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ficha estadística embargada · n = {analysis.n} &lt; 50</span>
            </p>
            <h4 className="mt-2 font-serif text-2xl font-bold leading-snug text-slate-950">
              Porcentajes bloqueados por muestra insuficiente (n = {analysis.n})
            </h4>
            <p className="mt-2 text-xs leading-relaxed text-slate-700 sm:text-sm">
              Para publicar cruces demográficos de encuesta sin inducir a error, exigimos al menos{' '}
              <strong className="text-slate-950">n ≥ 50</strong> entrevistas sin ponderar (óptimo{' '}
              <strong className="text-slate-950">n ≥ 100</strong>). Relaja alguno de los filtros activos para recuperar
              precisión estadística.
            </p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex min-h-[44px] items-center justify-center bg-slate-950 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-white transition-colors hover:bg-slate-800 active:bg-black"
              >
                Limpiar filtros activos
              </button>
              {analysis.n > 0 && (
                <button
                  type="button"
                  onClick={() => setForceTechnicalInspect(true)}
                  className="inline-flex min-h-[44px] items-center justify-center border border-slate-900 bg-white px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-slate-100 active:bg-slate-200"
                >
                  Mostrar solo para inspección técnica
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="relative border border-slate-300 bg-white p-4 sm:p-5">
          {analysis.status === 'insufficient' && forceTechnicalInspect && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-y border-[#9F1239] bg-[#FFF1F2] px-3.5 py-2 font-mono text-xs font-bold text-[#9F1239]">
              <span>MARCA DE AGUA TÉCNICA · BAJA FIABILIDAD ESTADÍSTICA (n = {analysis.n} &lt; 50)</span>
              <span>NO PUBLICABLE</span>
            </div>
          )}

          {analysis.status === 'insufficient' && forceTechnicalInspect && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-[0.06]"
            >
              <span className="-rotate-12 select-none font-mono text-4xl font-black uppercase tracking-widest text-[#9F1239] sm:text-5xl">
                BAJA FIABILIDAD · n &lt; 50
              </span>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="h-[340px] min-w-0 lg:col-span-7">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 28, left: 10, bottom: 8 }}>
                  <CartesianGrid stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, (dataMax: number) => Math.min(100, Math.ceil((dataMax + 10) / 10) * 10)]}
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tickFormatter={(v: number) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={78}
                    axisLine={{ stroke: '#0F172A' }}
                    tickLine={false}
                    tick={{ fontSize: 12, fill: '#0F172A', fontWeight: 600 }}
                  />
                  <Tooltip
                    cursor={{ fill: '#F8FAFC' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const d = payload[0].payload as (typeof chartData)[number];
                      return (
                        <div className="border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-50 shadow-lg">
                          <p className="font-semibold">{d.name}</p>
                          <p className="mt-1 font-mono tabular-nums">
                            Estimación: <strong>{d.pct.toFixed(1)}%</strong> (±{d.me95Pct.toFixed(1)} pp)
                          </p>
                          <p className="font-mono text-[11px] text-slate-300 tabular-nums">
                            IC 95%: [{d.ciLowPct.toFixed(1)}% - {d.ciHighPct.toFixed(1)}%]
                          </p>
                          <p className="mt-1 border-t border-slate-700 pt-1 font-mono text-[11px] text-slate-300 tabular-nums">
                            Entrevistas sin ponderar: {d.unweightedCount}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="pct" radius={0} barSize={20}>
                    {chartData.map((entry) => (
                      <Cell key={entry.party} fill={entry.color} />
                    ))}
                    <ErrorBar dataKey="errorTuple" direction="x" width={5} strokeWidth={1.8} stroke="#0F172A" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="min-w-0 overflow-x-auto border-t border-slate-200 pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-900 font-mono text-[10px] uppercase tracking-wide text-slate-700">
                  <tr>
                    <th className="px-2 py-2 font-semibold">Opción</th>
                    <th className="px-2 py-2 text-right font-semibold">% est.</th>
                    <th className="px-2 py-2 text-right font-semibold">IC 95%</th>
                    {compMap.size > 0 && <th className="px-2 py-2 text-right font-semibold">Δ 23J</th>}
                    <th className="px-2 py-2 text-right font-semibold">Casos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                  {chartData.map((row) => {
                    const compPct = compMap.get(row.party);
                    const delta = compPct != null ? row.pct - compPct : null;
                    return (
                      <tr key={row.party} className="hover:bg-[#F8FAFC]">
                        <td className="px-2 py-2 font-sans">
                          <span className="inline-flex items-center gap-2 font-semibold text-slate-950">
                            <span
                              className="h-2.5 w-2.5 shrink-0"
                              style={{ backgroundColor: row.color }}
                              aria-hidden="true"
                            />
                            {row.label}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-right font-bold text-slate-950">{row.pct.toFixed(1)}%</td>
                        <td className="px-2 py-2 text-right text-[11px] text-slate-600">
                          {row.ciLowPct.toFixed(1)}-{row.ciHighPct.toFixed(1)}%
                        </td>
                        {compMap.size > 0 && (
                          <td
                            className={`px-2 py-2 text-right text-[11px] font-semibold ${
                              delta == null
                                ? 'text-slate-600'
                                : delta > 0.2
                                  ? 'text-[#065F46]'
                                  : delta < -0.2
                                    ? 'text-[#9F1239]'
                                    : 'text-slate-600'
                            }`}
                          >
                            {delta == null ? 'N/D' : `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`}
                          </td>
                        )}
                        <td className="px-2 py-2 text-right text-slate-600">{row.unweightedCount}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
