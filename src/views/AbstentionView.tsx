import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { PARTIES } from '../constants/parties';
import { clearDataCache, loadProvinces } from '../lib/dataLoader';
import { simulateNonVoteDHondt } from '../lib/stats';
import type {
  ElectionMode,
  ElectionYear,
  ManifestData,
  NonVoteScenario,
  PartyCode,
  ProvinceRecord,
} from '../types/electoral';

interface AbstentionViewProps {
  electionMode: ElectionMode;
  manifest: ManifestData;
}

type ProvSortMode = 'sim_seats' | 'abst_pct' | 'blank_pct' | 'alpha';

const SCENARIO_META: Record<
  NonVoteScenario,
  { label: string; shortLabel: string; description: string; badgeLabel: string }
> = {
  abstention: {
    label: 'Solo Abstención',
    shortLabel: 'Abstención',
    badgeLabel: 'Abstención',
    description: 'Simula que todas las personas del censo que no votaron compiten como candidatura de escaños vacíos.',
  },
  blank: {
    label: 'Solo Voto en blanco',
    shortLabel: 'En blanco',
    badgeLabel: 'En blanco',
    description: 'Simula que los votos en blanco (hoy contados en voto válido sin escaño) pudieran obtener diputados.',
  },
  both: {
    label: 'Abstención + Blanco',
    shortLabel: 'Abst. + Blanco',
    badgeLabel: 'Abst. + Blanco',
    description: 'Suma la abstención y el voto en blanco como un único bloque de escaños vacíos en cada provincia.',
  },
};

// Resultados oficiales verificados del partido Escaños en Blanco (Ministerio del Interior / Infoelectoral)
const ESCANOS_EN_BLANCO_OFFICIAL: Record<
  ElectionYear,
  {
    electionLabel: string;
    votes: number;
    pct: string;
    seats: number;
    provincesCount: number;
    highlightNote: string;
  }
> = {
  '2026': {
    electionLabel: '29N 2026 (provisional)',
    votes: 14097,
    pct: '0,04%',
    seats: 0,
    provincesCount: 12,
    highlightNote:
      'Su mayor volumen de voto estuvo en Murcia (3.901 votos, 0,44%) y su mayor porcentaje en La Rioja (0,47%, 917 votos), creciendo un +66,9% en votos respecto al 23J.',
  },
  '2023': {
    electionLabel: '23J 2023 (definitivo)',
    votes: 8448,
    pct: '0,03%',
    seats: 0,
    provincesCount: 11,
    highlightNote:
      'Presentó candidatura en 11 provincias (incluyendo Escons en Blanc en Lleida con 462 votos). Su mejor resultado fue en Zaragoza (2.146 votos, 0,41%).',
  },
};

export function AbstentionView({ electionMode, manifest }: AbstentionViewProps) {
  const activeYear: ElectionYear = electionMode === '2023' ? '2023' : '2026';
  const version = manifest.generated_at;

  const [provinces2023, setProvinces2023] = useState<ProvinceRecord[]>([]);
  const [provinces2026, setProvinces2026] = useState<ProvinceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [scenario, setScenario] = useState<NonVoteScenario>('both');
  const [sortMode, setSortMode] = useState<ProvSortMode>('sim_seats');
  const [filterText, setFilterText] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      manifest.elections['2023'].municipal_ready ? loadProvinces('2023', version) : Promise.resolve([]),
      manifest.elections['2026'].municipal_ready ? loadProvinces('2026', version) : Promise.resolve([]),
    ])
      .then(([p23, p26]) => {
        if (cancelled) return;
        setProvinces2023(p23);
        setProvinces2026(p26);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudieron cargar las cifras provinciales.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [version, reloadNonce, manifest.elections]);

  const activeProvinces = activeYear === '2026' ? provinces2026 : provinces2023;
  const comparisonProvinces = activeYear === '2026' ? provinces2023 : [];

  const totals = useMemo(() => {
    const calc = (list: ProvinceRecord[]) => {
      let census = 0;
      let valid = 0;
      let blank = 0;
      let nulls = 0;
      let abst = 0;
      let maxBlankProv = '';
      let maxBlankPct = 0;
      let maxAbstProv = '';
      let maxAbstPct = 0;

      for (const p of list) {
        const b = p.blank_votes ?? 0;
        const n = p.null_votes ?? 0;
        const a = Math.max(0, p.census - p.valid_votes - n);
        census += p.census;
        valid += p.valid_votes;
        blank += b;
        nulls += n;
        abst += a;
        const bp = p.valid_votes > 0 ? (b / p.valid_votes) * 100 : 0;
        const ap = p.census > 0 ? (a / p.census) * 100 : 0;
        if (bp > maxBlankPct) {
          maxBlankPct = bp;
          maxBlankProv = p.province;
        }
        if (ap > maxAbstPct) {
          maxAbstPct = ap;
          maxAbstProv = p.province;
        }
      }
      const voters = valid + nulls;
      return {
        census,
        valid,
        blank,
        nulls,
        abst,
        both: abst + blank,
        abstPct: census > 0 ? (abst / census) * 100 : 0,
        blankPct: valid > 0 ? (blank / valid) * 100 : 0,
        bothPct: census > 0 ? ((abst + blank) / census) * 100 : 0,
        nullPct: voters > 0 ? (nulls / voters) * 100 : 0,
        maxBlankProv,
        maxBlankPct,
        maxAbstProv,
        maxAbstPct,
      };
    };

    const curr = calc(activeProvinces);
    const prev = comparisonProvinces.length > 0 ? calc(comparisonProvinces) : null;
    return { curr, prev };
  }, [activeProvinces, comparisonProvinces]);

  const simByScenario = useMemo(
    () => ({
      abstention: simulateNonVoteDHondt(activeProvinces, 'abstention'),
      blank: simulateNonVoteDHondt(activeProvinces, 'blank'),
      both: simulateNonVoteDHondt(activeProvinces, 'both'),
    }),
    [activeProvinces],
  );

  const activeSim = simByScenario[scenario];

  const ribbonItems = useMemo(() => {
    const items: Array<{ key: string; label: string; seats: number; color: string; isVirtual?: boolean }> = [];
    for (const p of activeSim.partyImpacts) {
      if (p.simulatedSeats > 0) {
        items.push({
          key: p.party,
          label: PARTIES[p.party].shortName,
          seats: p.simulatedSeats,
          color: PARTIES[p.party].color,
        });
      }
    }
    if (activeSim.virtualSeats > 0) {
      items.push({
        key: 'VIRTUAL',
        label: SCENARIO_META[scenario].badgeLabel,
        seats: activeSim.virtualSeats,
        color: '#334155',
        isVirtual: true,
      });
    }
    return items.sort((a, b) => b.seats - a.seats);
  }, [activeSim, scenario]);

  const tableRows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? activeSim.provinces.filter(
          (p) =>
            p.province.toLowerCase().includes(q) ||
            p.ccaa.toLowerCase().includes(q) ||
            p.provCode.includes(q),
        )
      : activeSim.provinces;

    return [...filtered].sort((a, b) => {
      if (sortMode === 'sim_seats') return b.virtualSeats - a.virtualSeats || b.virtualSharePct - a.virtualSharePct;
      if (sortMode === 'abst_pct') return b.abstentionPct - a.abstentionPct;
      if (sortMode === 'blank_pct') return b.blankPct - a.blankPct;
      return a.province.localeCompare(b.province, 'es');
    });
  }, [activeSim.provinces, filterText, sortMode]);

  if (error) {
    return (
      <div role="alert" className="border-t-2 border-[#9F1239] border-b border-slate-300 bg-white p-6">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#9F1239]">Error de datos</p>
        <p className="mt-1 font-serif text-xl font-bold text-slate-950">
          No se pudieron cargar los datos de abstención y voto en blanco
        </p>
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

  if (loading || activeProvinces.length === 0) {
    return (
      <div role="status" aria-live="polite" className="border-t-2 border-slate-950 bg-white px-5 py-8">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
          Abstención y voto en blanco
        </p>
        <p className="mt-1.5 font-serif text-xl font-bold text-slate-950">
          Calculando simulación D&apos;Hondt en las 52 circunscripciones…
        </p>
      </div>
    );
  }

  const abstDeltaPp = totals.prev ? totals.curr.abstPct - totals.prev.abstPct : null;
  const blankDeltaPp = totals.prev ? totals.curr.blankPct - totals.prev.blankPct : null;
  const ebOfficial = ESCANOS_EN_BLANCO_OFFICIAL[activeYear];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
              Vista 03 · Abstención y voto en blanco ({activeYear === '2026' ? '29N 2026' : '23J 2023'})
            </p>
            <h2 className="mt-0.5 font-serif text-xl font-bold leading-tight text-slate-950 sm:text-2xl">
              Cuántos escaños ganaría no votar o votar en blanco
            </h2>
          </div>
          <p className="font-mono text-[11px] text-slate-600 tabular-nums">
            Simulación D&apos;Hondt · 350 escaños (mayoría: 176)
          </p>
        </div>

        <p className="border-l-2 border-[#B91C1C] pl-2.5 text-xs leading-relaxed text-slate-700">
          <strong className="font-semibold text-slate-950">Simulación hipotética:</strong> en España ni la abstención
          ni el voto en blanco obtienen representación; esta vista calcula cuántos escaños quedarían vacíos si
          compitieran como una candidatura más bajo el reparto D&apos;Hondt en las 52 provincias.
        </p>
      </div>

      {/* 1. BLOQUE PRINCIPAL (PRIMERO EN PANTALLA): Barra proporcional de 350 escaños con partidos + abstención */}
      <section
        aria-label="Simulador de escaños por escenario"
        className="border-t-2 border-t-slate-950 border-x border-b border-slate-300 bg-white p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="font-serif text-2xl font-bold leading-none text-slate-950 sm:text-3xl">
                {activeSim.virtualSeats} {activeSim.virtualSeats === 1 ? 'escaño vacío' : 'escaños vacíos'}
              </span>
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums sm:text-sm">
                ({activeSim.virtualSharePct.toFixed(1)}% · {activeSim.virtualVotes.toLocaleString('es-ES')})
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums">
              {activeSim.virtualSeats > 0
                ? `${activeSim.rankPosition}.ª fuerza del Congreso · representación en ${activeSim.provincesWithVirtualSeat} de 52 provincias`
                : `0 provincias · máximo en ${totals.curr.maxBlankProv} (${totals.curr.maxBlankPct.toFixed(2)}% < 3% legal)`}
            </p>
          </div>

          <div
            className="grid w-full grid-cols-3 border border-slate-300 bg-white text-[11px] sm:inline-flex sm:w-auto sm:text-xs"
            role="group"
            aria-label="Elegir escenario de simulación"
          >
            {(['both', 'abstention', 'blank'] as NonVoteScenario[]).map((sc, idx) => {
              const active = scenario === sc;
              const sim = simByScenario[sc];
              return (
                <button
                  key={sc}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setScenario(sc)}
                  className={`inline-flex min-h-[38px] flex-col items-center justify-center px-2 py-1 text-center leading-tight transition-colors sm:min-h-[34px] sm:flex-row sm:gap-1.5 sm:px-3 ${
                    idx > 0 ? 'border-l border-slate-300' : ''
                  } ${
                    active
                      ? 'bg-slate-950 font-bold text-white'
                      : 'font-semibold text-slate-800 hover:bg-slate-100 active:bg-slate-200'
                  }`}
                >
                  <span>{SCENARIO_META[sc].label}</span>
                  <span className={`font-mono text-[10px] tabular-nums ${active ? 'text-slate-200' : 'text-slate-500'}`}>
                    {sim.virtualSeats}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Barra proporcional de 350 escaños simulados (partidos + abstención/blanco) */}
        <div className="mt-4">
          <div className="relative">
            <div
              className="flex h-6 w-full overflow-hidden bg-slate-200 sm:h-7"
              aria-label="Reparto simulado de los 350 escaños del Congreso"
            >
              {ribbonItems.map((item) => (
                <div
                  key={item.key}
                  style={{
                    width: `${(item.seats / activeSim.totalSeats) * 100}%`,
                    backgroundColor: item.color,
                    backgroundImage: item.isVirtual
                      ? 'repeating-linear-gradient(45deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 3px, transparent 3px, transparent 6px)'
                      : undefined,
                  }}
                  title={`${item.label}: ${item.seats} escaños`}
                />
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 bottom-0 w-0.5 bg-slate-950"
              style={{ left: `${(176 / activeSim.totalSeats) * 100}%` }}
            />
          </div>

          <div className="mt-2.5 flex flex-nowrap items-center gap-x-3.5 gap-y-1.5 overflow-x-auto pb-0.5 font-mono text-[11px] text-slate-700 tabular-nums sm:flex-wrap">
            {ribbonItems.map((item) => (
              <span key={item.key} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                <span
                  className="h-2.5 w-2.5 shrink-0"
                  style={{
                    backgroundColor: item.color,
                    backgroundImage: item.isVirtual
                      ? 'repeating-linear-gradient(45deg, rgba(255,255,255,0.35) 0px, rgba(255,255,255,0.35) 2px, transparent 2px, transparent 4px)'
                      : undefined,
                  }}
                  aria-hidden="true"
                />
                <span className="font-sans font-semibold text-slate-950">{item.label}</span>
                <strong className="text-slate-950">{item.seats}</strong>
              </span>
            ))}
          </div>
        </div>

        {activeSim.virtualSeats === 0 && activeSim.closestProvinceForFirstSeat && (
          <p className="mt-3 border-l-2 border-[#B91C1C] bg-[#F8FAFC] px-3 py-2 text-xs leading-relaxed text-slate-800">
            El voto en blanco no alcanza el 3% legal en ninguna provincia (máximo en{' '}
            <strong>{totals.curr.maxBlankProv}</strong> con{' '}
            <span className="font-mono font-semibold">{totals.curr.maxBlankPct.toFixed(2)}%</span>), ni obtendría
            escaño aunque se eliminara la barrera del 3%. Donde más cerca quedó de lograr su primer escaño fue en{' '}
            <strong>{activeSim.closestProvinceForFirstSeat.province}</strong> (le faltaron{' '}
            <span className="font-mono font-semibold tabular-nums">
              {activeSim.closestProvinceForFirstSeat.votesNeeded.toLocaleString('es-ES')} votos en blanco
            </span>
            ).
          </p>
        )}
      </section>

      {/* 2. CONTABILIDAD REAL DEL NO-VOTO Y VOTO EN BLANCO */}
      <section aria-label="Contabilidad nacional de abstención y voto en blanco">
        <div className="grid grid-cols-2 gap-4 border-b border-slate-300 pb-5 lg:grid-cols-4">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">Abstención</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-slate-950 tabular-nums sm:text-2xl">
              {totals.curr.abstPct.toFixed(1)}%
            </p>
            <p className="font-mono text-[11px] text-slate-600 tabular-nums">
              {totals.curr.abst.toLocaleString('es-ES')} electores
              {abstDeltaPp != null && (
                <span className={`ml-1 font-semibold ${abstDeltaPp <= 0 ? 'text-[#065F46]' : 'text-[#9F1239]'}`}>
                  ({abstDeltaPp >= 0 ? '+' : ''}
                  {abstDeltaPp.toFixed(1)} pp)
                </span>
              )}
            </p>
          </div>

          <div className="border-l border-slate-200 pl-3 sm:pl-4">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">Voto en blanco</p>
            <p className="mt-0.5 font-mono text-xl font-bold text-slate-950 tabular-nums sm:text-2xl">
              {totals.curr.blankPct.toFixed(2)}%
            </p>
            <p className="font-mono text-[11px] text-slate-600 tabular-nums">
              {totals.curr.blank.toLocaleString('es-ES')} votos
              {blankDeltaPp != null && (
                <span className="ml-1 font-semibold text-slate-700">
                  ({blankDeltaPp >= 0 ? '+' : ''}
                  {blankDeltaPp.toFixed(2)} pp)
                </span>
              )}
            </p>
          </div>

          <div className="border-t border-slate-200 pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              Suma (Abst. + Blanco)
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-[#B91C1C] tabular-nums sm:text-2xl">
              {totals.curr.bothPct.toFixed(1)}%
            </p>
            <p className="font-mono text-[11px] text-slate-600 tabular-nums">
              {totals.curr.both.toLocaleString('es-ES')} sobre censo
            </p>
          </div>

          <div className="border-l border-t border-slate-200 pl-3 pt-3 sm:pl-4 lg:border-t-0 lg:pt-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              Voto nulo (ref.)
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold text-slate-800 tabular-nums sm:text-2xl">
              {totals.curr.nullPct.toFixed(2)}%
            </p>
            <p className="font-mono text-[11px] text-slate-600 tabular-nums">
              {totals.curr.nulls.toLocaleString('es-ES')} papeletas
            </p>
          </div>
        </div>
      </section>

      {/* 3. IMPACTO POR PARTIDO Y COMPARATIVA DE ESCENARIOS */}
      <div className="grid gap-8 lg:grid-cols-12">
        <section aria-label="Impacto por partido" className="min-w-0 lg:col-span-7">
          <div className="mb-3">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Fig. 01 · A qué partidos restaría escaños ({SCENARIO_META[scenario].shortLabel})
            </p>
            <h3 className="mt-0.5 font-serif text-lg font-bold text-slate-950">
              Escaños reales frente al Congreso simulado
            </h3>
          </div>

          <div className="overflow-x-auto border border-slate-300 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-900 bg-[#F8FAFC] font-mono text-[10px] uppercase tracking-wide text-slate-700">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Candidatura</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Reales</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Simulados</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Impacto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                {activeSim.virtualSeats > 0 && (
                  <tr className="bg-[#F8FAFC] font-semibold">
                    <td className="px-3.5 py-2.5 font-sans text-slate-950">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 bg-slate-700"
                          style={{
                            backgroundImage:
                              'repeating-linear-gradient(45deg, rgba(255,255,255,0.35) 0px, rgba(255,255,255,0.35) 2px, transparent 2px, transparent 4px)',
                          }}
                          aria-hidden="true"
                        />
                        {SCENARIO_META[scenario].label} (escaños vacíos)
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-slate-600">0</td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-slate-950">{activeSim.virtualSeats}</td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-[#065F46]">+{activeSim.virtualSeats}</td>
                  </tr>
                )}
                {activeSim.partyImpacts.map((row) => (
                  <tr key={row.party} className="hover:bg-[#F8FAFC]">
                    <td className="px-3.5 py-2.5 font-sans font-semibold text-slate-950">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0"
                          style={{ backgroundColor: PARTIES[row.party].color }}
                          aria-hidden="true"
                        />
                        {PARTIES[row.party].name}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-slate-700">{row.realSeats}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-slate-950">{row.simulatedSeats}</td>
                    <td
                      className={`px-3.5 py-2.5 text-right font-bold ${
                        row.deltaSeats < 0 ? 'text-[#9F1239]' : 'text-slate-600'
                      }`}
                    >
                      {row.deltaSeats === 0 ? '0' : row.deltaSeats}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <aside aria-label="Comparativa entre los tres escenarios" className="min-w-0 lg:col-span-5">
          <div className="mb-3">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Fig. 02 · Comparativa de escenarios
            </p>
            <h3 className="mt-0.5 font-serif text-lg font-bold text-slate-950">
              Abstención, voto en blanco y suma conjunta
            </h3>
          </div>

          <div className="border border-slate-300 bg-white p-4">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-900 font-mono text-[10px] uppercase tracking-wide text-slate-700">
                <tr>
                  <th className="py-2 font-semibold">Escenario</th>
                  <th className="py-2 text-right font-semibold">%</th>
                  <th className="py-2 text-right font-semibold">Escaños</th>
                  <th className="py-2 text-right font-semibold">Prov.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                {(['abstention', 'blank', 'both'] as NonVoteScenario[]).map((sc) => {
                  const sim = simByScenario[sc];
                  const active = sc === scenario;
                  return (
                    <tr key={sc} className={active ? 'bg-[#F8FAFC]' : 'hover:bg-[#F8FAFC]'}>
                      <td className="py-2.5 font-sans">
                        <button
                          type="button"
                          onClick={() => setScenario(sc)}
                          className={`text-left hover:text-[#B91C1C] ${
                            active ? 'font-bold text-[#B91C1C]' : 'font-semibold text-slate-950'
                          }`}
                        >
                          {SCENARIO_META[sc].shortLabel}
                        </button>
                      </td>
                      <td className="py-2.5 text-right text-slate-700">{sim.virtualSharePct.toFixed(1)}%</td>
                      <td className="py-2.5 text-right font-bold text-slate-950">{sim.virtualSeats}</td>
                      <td className="py-2.5 text-right text-slate-700">{sim.provincesWithVirtualSeat}/52</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-600">
              <p>
                <strong className="font-semibold text-slate-900">Provincia con mayor abstención:</strong>{' '}
                {totals.curr.maxAbstProv} ({totals.curr.maxAbstPct.toFixed(1)}%).
              </p>
              <p>
                <strong className="font-semibold text-slate-900">Provincia con más voto en blanco:</strong>{' '}
                {totals.curr.maxBlankProv} ({totals.curr.maxBlankPct.toFixed(2)}%).
              </p>
              <p>
                Bajo la LOREG actual, el voto en blanco suma al voto válido y eleva el umbral del 3%, pero nunca recibe
                escaño; la abstención no entra en el escrutinio.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* 4. ¿SABÍAS QUE? · Escaños en Blanco para dejar escaños vacíos (encima de la tabla provincial) */}
      <section
        aria-label="Sabías que sobre Escaños en Blanco"
        className="border-t-2 border-t-[#B91C1C] border-x border-b border-slate-300 bg-white p-5"
      >
        <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
          ¿Sabías que? · Escaños vacíos reales en las urnas
        </p>
        <h3 className="mt-1 font-serif text-lg font-bold leading-snug text-slate-950 sm:text-xl">
          Existe el partido Escaños en Blanco para dejar escaños vacíos
        </h3>
        <p className="mt-2 max-w-4xl text-xs leading-relaxed text-slate-700 sm:text-sm">
          Como en España el voto en blanco convencional nunca deja asientos libres en el Congreso,{' '}
          <strong className="font-semibold text-slate-950">Escaños en Blanco (EB)</strong> se presenta con un único
          compromiso: si obtiene representación, sus candidatos electos no toman posesión del acta (y renuncian a
          sueldos y subvenciones asociadas) para dejar físicamente el escaño vacío durante toda la legislatura.
        </p>

        <div className="mt-4 grid gap-3 border-t border-slate-200 pt-3.5 sm:grid-cols-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">
              Resultado oficial ({ebOfficial.electionLabel})
            </p>
            <p className="mt-0.5 font-mono text-lg font-bold text-slate-950 tabular-nums">
              {ebOfficial.votes.toLocaleString('es-ES')} votos{' '}
              <span className="text-xs font-semibold text-slate-600">({ebOfficial.pct})</span>
            </p>
          </div>

          <div className="sm:border-l sm:border-slate-200 sm:pl-4">
            <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Escaños obtenidos</p>
            <p className="mt-0.5 font-mono text-lg font-bold text-slate-950 tabular-nums">
              {ebOfficial.seats} escaños
            </p>
            <p className="font-mono text-[11px] text-slate-600">
              Candidatura en {ebOfficial.provincesCount} de 52 provincias
            </p>
          </div>

          <div className="sm:border-l sm:border-slate-200 sm:pl-4">
            <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Detalle territorial</p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-700">{ebOfficial.highlightNote}</p>
          </div>
        </div>
      </section>

      {/* Tabla 01 · Desglose de las 52 provincias */}
      <section className="border-t-2 border-slate-950 pt-5">
        <div className="flex flex-col gap-3 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wide text-slate-600">
              Tabla 01 · Simulación en las 52 circunscripciones ({SCENARIO_META[scenario].shortLabel})
            </p>
            <h3 className="mt-0.5 font-serif text-xl font-bold text-slate-950">
              Escaños simulados y partidos afectados por provincia
            </h3>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between lg:gap-5">
            <div
              className="flex flex-wrap gap-4 border-b border-slate-300 text-xs"
              role="tablist"
              aria-label="Ordenar tabla provincial de abstención"
            >
              {(
                [
                  { id: 'sim_seats', label: 'Más escaños' },
                  { id: 'abst_pct', label: 'Mayor abstención' },
                  { id: 'blank_pct', label: 'Más blanco' },
                  { id: 'alpha', label: 'A-Z' },
                ] as Array<{ id: ProvSortMode; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={sortMode === tab.id}
                  onClick={() => setSortMode(tab.id)}
                  className={`-mb-px min-h-[44px] border-b-2 pb-1.5 font-semibold transition-colors sm:min-h-[34px] ${
                    sortMode === tab.id
                      ? 'border-[#B91C1C] text-slate-950'
                      : 'border-transparent text-slate-600 hover:border-slate-400 hover:text-slate-950'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <label htmlFor="abstention-province-filter" className="sr-only">
                Filtrar provincia o comunidad autónoma
              </label>
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600"
                aria-hidden="true"
              />
              <input
                id="abstention-province-filter"
                name="abstentionProvinceFilter"
                type="search"
                autoComplete="off"
                spellCheck={false}
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filtrar provincia o CCAA…"
                className="min-h-[44px] w-full border border-slate-400 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-950 placeholder:text-slate-600 focus:border-slate-950 sm:min-h-[34px]"
              />
            </div>
          </div>
        </div>

        {tableRows.length === 0 ? (
          <div className="border-y border-slate-300 bg-white px-5 py-8 text-center text-xs text-slate-600">
            No hay provincias que coincidan con «{filterText.trim()}».
          </div>
        ) : (
          <div className="overflow-x-auto border-y border-slate-300 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-900 bg-[#F8FAFC] font-mono text-[10px] uppercase tracking-wide text-slate-700">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Provincia</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Abstención</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">En blanco</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Esc. simulados</th>
                  <th className="px-3.5 py-2.5 font-semibold">A quién resta escaños</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tableRows.map((row) => {
                  const losses = (Object.entries(row.seatLossesByParty) as Array<[PartyCode, number]>)
                    .filter(([, diff]) => diff < 0)
                    .sort((a, b) => a[1] - b[1]);
                  return (
                    <tr key={row.provCode} className="hover:bg-[#F8FAFC]">
                      <td className="px-3.5 py-2.5">
                        <span className="font-semibold text-slate-950">{row.province}</span>{' '}
                        <span className="font-mono text-[11px] text-slate-600">({row.totalSeats} esc.)</span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        <span className="font-semibold text-slate-950">{row.abstentionPct.toFixed(1)}%</span>{' '}
                        <span className="hidden text-[11px] text-slate-600 sm:inline">
                          ({row.abstentionVotes.toLocaleString('es-ES')})
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        <span className="font-semibold text-slate-950">{row.blankPct.toFixed(2)}%</span>{' '}
                        <span className="hidden text-[11px] text-slate-600 sm:inline">
                          ({row.blankVotes.toLocaleString('es-ES')})
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                        <strong className={row.virtualSeats > 0 ? 'text-[#B91C1C]' : 'text-slate-600'}>
                          {row.virtualSeats}
                        </strong>
                        <span className="text-[11px] text-slate-600"> / {row.totalSeats}</span>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] tabular-nums">
                        {losses.length > 0 ? (
                          <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
                            {losses.map(([party, diff]) => (
                              <span key={party} className="inline-flex items-center gap-1 text-slate-800">
                                <span
                                  className="h-2 w-2 shrink-0"
                                  style={{ backgroundColor: PARTIES[party].color }}
                                  aria-hidden="true"
                                />
                                <span className="font-sans font-semibold">{PARTIES[party].shortName}</span>
                                <span className="font-bold text-[#9F1239]">{diff}</span>
                              </span>
                            ))}
                          </div>
                        ) : row.votesNeededForFirstSeat != null ? (
                          <span className="text-slate-600">
                            Faltan {row.votesNeededForFirstSeat.toLocaleString('es-ES')} votos para 1 esc.
                          </span>
                        ) : (
                          <span className="text-slate-600">Sin cambio</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="border-y border-slate-300 bg-white px-4 py-3 text-xs leading-relaxed text-slate-700">
        <strong className="font-semibold text-slate-950">Nota metodológica (Simulación D&apos;Hondt, barrera del 3%):</strong>{' '}
        ejercicio contrafactual que calcula cuántos de los 350 escaños del Congreso quedarían vacíos si la abstención,
        el voto en blanco o la suma de ambos compitieran como una candidatura más en las 52 circunscripciones oficiales.
      </p>
    </div>
  );
}
