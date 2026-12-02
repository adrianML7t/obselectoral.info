import { useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { CIS_PARTY_LIST, PARTIES } from '../constants/parties';
import { clearDataCache, loadCisMeta, loadCisMicrodata } from '../lib/dataLoader';
import { analyzeCisSample, computeCisBreakdown, computeTransferMatrix } from '../lib/stats';
import type {
  CisDimensionKey,
  CisFilters,
  CisMetaData,
  CisPartyCode,
  CisRecord,
  ElectionMode,
  ElectionYear,
  ManifestData,
  PhaseMode,
  WeightMode,
} from '../types/electoral';
import { CisFilterBar } from '../components/CisFilterBar';
import { CisVoteChart } from '../components/CisVoteChart';
import { MethodologicalBanner } from '../components/MethodologicalBanner';
import { PhaseUnavailableState } from '../components/PhaseUnavailableState';
import { SampleGuardrailBadge } from '../components/SampleGuardrailBadge';
import { TransferMatrix } from '../components/TransferMatrix';

interface DemographicViewProps {
  electionMode: ElectionMode;
  phaseMode: PhaseMode;
  manifest: ManifestData;
  onSwitchTo2023: () => void;
  onPhaseModeChange: (phase: PhaseMode) => void;
}

const BREAKDOWN_DIMS: CisDimensionKey[] = ['age', 'sex', 'edu', 'lab', 'cls', 'ccaa'];

export function DemographicView({
  electionMode,
  phaseMode,
  manifest,
  onSwitchTo2023,
  onPhaseModeChange,
}: DemographicViewProps) {
  const activeYear: ElectionYear = electionMode === '2023' ? '2023' : '2026';
  const version = manifest.generated_at;

  const cis2026Available = manifest.elections['2026'].cis_ready && phaseMode === 'post_cis';
  const cis2023Available = manifest.elections['2023'].cis_ready;
  const isBlockedByPhase = activeYear === '2026' ? !cis2026Available : !cis2023Available;

  const [meta, setMeta] = useState<CisMetaData | null>(null);
  const [cis2023, setCis2023] = useState<CisRecord[]>([]);
  const [cis2026, setCis2026] = useState<CisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [filters, setFilters] = useState<CisFilters>({});
  const [weightMode, setWeightMode] = useState<WeightMode>('rw');
  const [includeAbstention, setIncludeAbstention] = useState<boolean>(true);
  const [breakdownDim, setBreakdownDim] = useState<CisDimensionKey>('age');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      loadCisMeta(version),
      manifest.elections['2023'].cis_ready ? loadCisMicrodata('2023', version) : Promise.resolve([]),
      manifest.elections['2026'].cis_ready ? loadCisMicrodata('2026', version) : Promise.resolve([]),
    ])
      .then(([m, d23, d26]) => {
        if (cancelled) return;
        setMeta(m);
        setCis2023(d23);
        setCis2026(d26);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar microdatos del CIS.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [version, manifest.elections, reloadNonce]);

  const activeRecords = activeYear === '2026' ? cis2026 : cis2023;
  const comparisonRecords = electionMode === 'compare' ? cis2023 : null;

  const analysis = useMemo(
    () => analyzeCisSample(activeRecords, filters, weightMode, includeAbstention),
    [activeRecords, filters, weightMode, includeAbstention],
  );

  const comparisonAnalysis = useMemo(
    () =>
      comparisonRecords
        ? analyzeCisSample(comparisonRecords, filters, weightMode, includeAbstention)
        : null,
    [comparisonRecords, filters, weightMode, includeAbstention],
  );

  const breakdownRows = useMemo(() => {
    if (!meta) return [];
    const options = meta.dimensions[breakdownDim].options;
    return computeCisBreakdown(activeRecords, filters, breakdownDim, options, weightMode, includeAbstention);
  }, [meta, activeRecords, filters, breakdownDim, weightMode, includeAbstention]);

  const transferRows = useMemo(
    () => computeTransferMatrix(activeRecords, filters, weightMode),
    [activeRecords, filters, weightMode],
  );

  const stackedParties: CisPartyCode[] = useMemo(() => {
    const base: CisPartyCode[] = ['PP', 'PSOE', 'VOX', 'SUMAR', 'ERC', 'JUNTS', 'BILDU', 'PNV', 'BNG', 'OTROS'];
    return includeAbstention ? [...base, 'ABST'] : base;
  }, [includeAbstention]);

  const handleFilterChange = (dim: CisDimensionKey, value: string) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (!value) {
        delete next[dim];
      } else {
        next[dim] = value;
      }
      return next;
    });
  };

  if (isBlockedByPhase) {
    return (
      <div className="space-y-6">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
            Vista 03 · Microdatos postelectorales CIS ({activeYear === '2026' ? '29N 2026' : '23J 2023'})
          </p>
          <h2 className="mt-1 font-serif text-[clamp(1.5rem,2.6vw,2rem)] font-bold leading-tight text-slate-950">
            Radiografía demográfica del votante y transferencias de voto
          </h2>
        </div>

        {activeYear === '2026' ? (
          <PhaseUnavailableState
            title="Estudio postelectoral del CIS (29N 2026) todavía no publicado"
            description="El escrutinio oficial no registra edad, sexo ni situación laboral del votante. Los cruces demográficos individuales del 29N se activarán automáticamente en Fase 3 en cuanto el CIS publique los microdatos del estudio postelectoral."
            calendarNote="El CIS suele publicar el estudio postelectoral de elecciones generales entre 6 y 10 semanas después de la jornada electoral (ficheros .sav anonimizados, ~4.800 a 10.000 entrevistas)."
            onSwitchTo2023={onSwitchTo2023}
            nextPhase={{ phase: 'post_cis', label: 'Fase 3 (CIS Postelectoral)' }}
            onSimulateNextPhase={onPhaseModeChange}
            isDemoData={manifest.is_demo_data}
          />
        ) : (
          <section className="my-6 border-t-2 border-t-slate-950 border-b border-b-slate-300 bg-white px-5 py-7 sm:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
                Microdatos CIS pendientes de carga
              </p>
              <h3 className="mt-2 font-serif text-2xl font-bold leading-snug text-slate-950">
                Microdatos reales del CIS (Estudio 3420, 23J 2023) no cargados todavía
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
                Se han eliminado los microdatos sintéticos de demostración para garantizar que solo aparezcan cifras reales.
                Descarga el fichero SPSS (<code className="font-mono text-xs">.sav</code>) del{' '}
                <strong>Estudio 3420</strong> en <code className="font-mono text-xs">cis.es</code>, guárdalo en{' '}
                <code className="font-mono text-xs">raw_data/cis_3420.sav</code> y ejecuta{' '}
                <code className="font-mono text-xs">python etl/ingest_cis.py</code> para activar esta vista con las
                10.101 entrevistas reales.
              </p>
            </div>
          </section>
        )}

        <MethodologicalBanner variant="survey" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="border-t-2 border-[#9F1239] border-b border-slate-300 bg-white p-6">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#9F1239]">Error de datos</p>
        <h2 className="mt-1 font-serif text-xl font-bold text-slate-950">Error al cargar los microdatos del CIS</h2>
        <p className="mt-1.5 text-xs text-slate-700">{error}</p>
        <button
          type="button"
          onClick={() => {
            clearDataCache();
            setReloadNonce((n) => n + 1);
          }}
          className="mt-4 inline-flex min-h-[44px] items-center bg-slate-950 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white hover:bg-slate-800 active:bg-black"
        >
          Reintentar carga
        </button>
      </div>
    );
  }

  if (loading || !meta) {
    return (
      <div role="status" aria-live="polite" className="border-t-2 border-slate-950 bg-white px-5 py-8">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">Vista 02 · CIS</p>
        <p className="mt-2 font-serif text-xl font-bold text-slate-950">
          Cargando microdatos del CIS y metadatos de variables...
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Preparando entrevistas individuales, ponderaciones originales (w) y calibración Raking (rw).
        </p>
      </div>
    );
  }

  const studyMeta = meta.studies[activeYear];

  return (
    <div className="space-y-7">
      <div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
          Vista 03 · Microdatos postelectorales CIS ({activeYear === '2026' ? '29N 2026' : '23J 2023'})
        </p>
        <h2 className="mt-1 font-serif text-[clamp(1.5rem,2.6vw,2rem)] font-bold leading-tight text-slate-950">
          Radiografía demográfica del votante y transferencias de voto
        </h2>
      </div>

      <CisFilterBar
        meta={meta}
        filters={filters}
        onFilterChange={handleFilterChange}
        onClearFilters={() => setFilters({})}
        weightMode={weightMode}
        onWeightModeChange={setWeightMode}
        includeAbstention={includeAbstention}
        onIncludeAbstentionChange={setIncludeAbstention}
      />

      <SampleGuardrailBadge analysis={analysis} weightMode={weightMode} />

      <CisVoteChart
        analysis={analysis}
        comparisonAnalysis={comparisonAnalysis}
        activeYear={activeYear}
        onClearFilters={() => setFilters({})}
      />

      <section className="border-t-2 border-slate-950 pt-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Fig. 02 · Desglose demográfico comparativo
            </p>
            <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">
              Voto por {meta.dimensions[breakdownDim].label.toLowerCase()}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Barras apiladas al 100%. Cada subcategoría valida su propia base muestral (aviso si n &lt; 100; bloqueo si
              n &lt; 50).
            </p>
          </div>

          <label className="inline-flex min-h-[44px] items-center gap-1.5 border-b border-slate-900 pb-0.5 text-xs focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-950 sm:min-h-[34px]">
            <span className="font-mono text-[11px] uppercase text-slate-600">Desglosar por:</span>
            <select
              aria-label="Dimensión de desglose demográfico"
              value={breakdownDim}
              onChange={(e) => setBreakdownDim(e.target.value as CisDimensionKey)}
              className="bg-transparent font-semibold text-slate-950 focus:outline-none"
            >
              {BREAKDOWN_DIMS.map((d) => (
                <option key={d} value={d}>
                  {meta.dimensions[d].label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-4 border border-slate-300 bg-white p-4 sm:p-5">
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-b border-slate-200 pb-3 text-xs text-slate-800">
            {CIS_PARTY_LIST.filter((p) => includeAbstention || p !== 'ABST').map((p) => (
              <span key={p} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5"
                  style={{ backgroundColor: PARTIES[p].color }}
                  aria-hidden="true"
                />
                <span className="font-medium">{PARTIES[p].shortName}</span>
              </span>
            ))}
          </div>

          <div className="space-y-3.5">
            {breakdownRows.map((cat) => {
              const locked = cat.status === 'insufficient';
              const caution = cat.status === 'caution';

              return (
                <div key={cat.value} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-950">{cat.label}</span>
                      {locked && (
                        <span className="inline-flex items-center gap-1 border border-[#9F1239] bg-[#FFF1F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#9F1239]">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          Bloqueado (n={cat.n} &lt; 50)
                        </span>
                      )}
                      {caution && (
                        <span className="border border-[#92400E] bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#92400E]">
                          Precaución (n={cat.n})
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                      n={cat.n} · n_eff={cat.nEff.toFixed(0)} · ±{cat.maxMe95Pct.toFixed(1)} pp
                    </span>
                  </div>

                  {locked ? (
                    <div className="embargo-hatch flex h-8 items-center justify-center border border-[#9F1239] bg-[#FFF1F2] px-3 font-mono text-[11px] font-semibold text-[#9F1239]">
                      Subcategoría embargada por muestra insuficiente (n = {cat.n} &lt; 50)
                    </div>
                  ) : (
                    <div className="flex h-8 w-full overflow-hidden border border-slate-300 bg-slate-100">
                      {stackedParties.map((party) => {
                        const pct = cat.shares[party] ?? 0;
                        if (pct < 0.3) return null;
                        return (
                          <div
                            key={party}
                            style={{
                              width: `${pct}%`,
                              backgroundColor: PARTIES[party].color,
                              color: PARTIES[party].textColor,
                            }}
                            title={`${cat.label} · ${PARTIES[party].name}: ${pct.toFixed(1)}%`}
                            className="flex items-center justify-center overflow-hidden px-1 font-mono text-[10px] font-semibold tabular-nums transition-[width] duration-300"
                          >
                            {pct >= 7 ? `${PARTIES[party].shortName} ${pct.toFixed(0)}%` : ''}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <TransferMatrix
        rows={transferRows}
        fromLabel={activeYear === '2026' ? '23J 2023' : '10N 2019'}
        toLabel={activeYear === '2026' ? '29N 2026' : '23J 2023'}
      />

      <MethodologicalBanner variant="survey" />

      <p className="border-t border-slate-200 pt-3 text-right font-mono text-xs text-slate-600">
        Fuente activa: {studyMeta.title} (Estudio {studyMeta.study_id}, N={studyMeta.sample_size.toLocaleString('es-ES')})
      </p>
    </div>
  );
}
