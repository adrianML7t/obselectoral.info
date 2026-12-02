import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { INE_VARIABLES, PARTIES, PARTY_LIST } from '../constants/parties';
import { clearDataCache, loadProvinces, loadSpainProvincesGeoJSON } from '../lib/dataLoader';
import { computeDHondtSeats, getPartySharePct, getTopDeltaParty } from '../lib/stats';
import type {
  ElectionMode,
  ElectionYear,
  ManifestData,
  MapColorMode,
  PartyCode,
  ProvinceGeoCollection,
  ProvinceRecord,
} from '../types/electoral';
import { SpainProvinceMap } from '../components/SpainProvinceMap';

interface ProvincesMapViewProps {
  electionMode: ElectionMode;
  manifest: ManifestData;
  onOpenProvinceSections: (provCode: string) => void;
}

type TableSortMode = 'seats' | 'turnout' | 'margin' | 'alpha';

export function ProvincesMapView({
  electionMode,
  manifest,
  onOpenProvinceSections,
}: ProvincesMapViewProps) {
  const activeYear: ElectionYear = electionMode === '2023' ? '2023' : '2026';
  const version = manifest.generated_at;

  const [geo, setGeo] = useState<ProvinceGeoCollection | null>(null);
  const [provinces2023, setProvinces2023] = useState<ProvinceRecord[]>([]);
  const [provinces2026, setProvinces2026] = useState<ProvinceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [colorMode, setColorMode] = useState<MapColorMode>(electionMode === 'compare' ? 'delta' : 'winner');
  const [selectedParty, setSelectedParty] = useState<PartyCode | 'ALL'>(electionMode === 'compare' ? 'ALL' : 'PP');
  const [selectedCode, setSelectedCode] = useState<string>('28');
  const [tableSort, setTableSort] = useState<TableSortMode>('seats');
  const [tableFilter, setTableFilter] = useState('');

  useEffect(() => {
    if (electionMode === 'compare') {
      setColorMode('delta');
      setSelectedParty('ALL');
    } else if (colorMode === 'delta') {
      setColorMode('winner');
    }
  }, [electionMode]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      loadSpainProvincesGeoJSON(version),
      manifest.elections['2023'].municipal_ready ? loadProvinces('2023', version) : Promise.resolve([]),
      manifest.elections['2026'].municipal_ready ? loadProvinces('2026', version) : Promise.resolve([]),
    ])
      .then(([g, p23, p26]) => {
        if (cancelled) return;
        setGeo(g);
        setProvinces2023(p23);
        setProvinces2026(p26);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar el mapa provincial de España.');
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
  // Comparativa siempre hacia atrás (29N 2026 frente a 23J 2023); al explorar 23J 2023 se muestra su resultado histórico puro.
  const comparisonProvinces = activeYear === '2026' ? provinces2023 : [];

  const prevByCode = useMemo(() => {
    const m = new Map<string, ProvinceRecord>();
    for (const p of comparisonProvinces) m.set(p.prov_code, p);
    return m;
  }, [comparisonProvinces]);

  const sortedAlphaProvinces = useMemo(
    () => [...activeProvinces].sort((a, b) => a.province.localeCompare(b.province, 'es')),
    [activeProvinces],
  );

  // Agregado nacional: 350 escaños D'Hondt por suma de las 52 circunscripciones + voto total.
  const nationalSummary = useMemo(() => {
    let census = 0;
    let validVotes = 0;
    let prevCensus = 0;
    let prevVotesCast = 0;
    let totalSeats = 0;
    let flips = 0;
    const partyVotes: Partial<Record<PartyCode, number>> = {};
    const partySeats: Partial<Record<PartyCode, number>> = {};
    const seatsByProvince = new Map<string, ReturnType<typeof computeDHondtSeats>>();

    for (const prov of activeProvinces) {
      census += prov.census;
      validVotes += prov.valid_votes;
      totalSeats += prov.seats;

      const prev = prevByCode.get(prov.prov_code);
      if (prev) {
        prevCensus += prev.census;
        prevVotesCast += prev.valid_votes + (prev.null_votes ?? 0);
        if (prev.winner !== prov.winner) flips += 1;
      }

      for (const p of PARTY_LIST) {
        const v = prov.votes[p] ?? 0;
        if (v > 0) partyVotes[p] = (partyVotes[p] ?? 0) + v;
      }

      const dhondt = computeDHondtSeats(prov.votes, prov.valid_votes, prov.seats);
      seatsByProvince.set(prov.prov_code, dhondt);
      const seatSource = prov.official_seats_by_party ?? dhondt.seatsByParty;
      for (const p of PARTY_LIST) {
        const s = seatSource[p] ?? 0;
        if (s > 0) partySeats[p] = (partySeats[p] ?? 0) + s;
      }
    }

    const turnout =
      census > 0
        ? (activeProvinces.reduce((acc, p) => acc + p.valid_votes + (p.null_votes ?? 0), 0) / census) * 100
        : 0;
    const prevTurnout = prevCensus > 0 ? (prevVotesCast / prevCensus) * 100 : null;
    const turnoutDelta = prevTurnout == null ? null : turnout - prevTurnout;

    const parties = PARTY_LIST.map((party) => ({
      party,
      votes: partyVotes[party] ?? 0,
      pct: validVotes > 0 ? ((partyVotes[party] ?? 0) / validVotes) * 100 : 0,
      seats: partySeats[party] ?? 0,
    }))
      .filter((item) => item.votes > 0)
      .sort((a, b) => {
        if (a.party === 'OTROS') return 1;
        if (b.party === 'OTROS') return -1;
        if (b.seats !== a.seats) return b.seats - a.seats;
        return b.votes - a.votes;
      });

    return {
      census,
      validVotes,
      turnout,
      turnoutDelta,
      totalSeats,
      flips,
      parties,
      leader: parties[0],
      runnerUp: parties[1],
      seatsByProvince,
    };
  }, [activeProvinces, prevByCode, activeYear]);

  const selectedProvince = useMemo(() => {
    return activeProvinces.find((p) => p.prov_code === selectedCode) ?? activeProvinces[0] ?? null;
  }, [activeProvinces, selectedCode]);

  const selectedComparison = selectedProvince ? prevByCode.get(selectedProvince.prov_code) : undefined;
  const selectedDHondt = selectedProvince
    ? nationalSummary.seatsByProvince.get(selectedProvince.prov_code) ??
      computeDHondtSeats(selectedProvince.votes, selectedProvince.valid_votes, selectedProvince.seats)
    : null;

  const selectedPartyRows = useMemo(() => {
    if (!selectedProvince || !selectedDHondt) return [];
    const prevDHondt = selectedComparison
      ? computeDHondtSeats(selectedComparison.votes, selectedComparison.valid_votes, selectedComparison.seats)
      : null;

    return PARTY_LIST.map((party) => {
      const votes = selectedProvince.votes[party] ?? 0;
      const pct = getPartySharePct(selectedProvince.votes, selectedProvince.valid_votes, party);
      const compPct = selectedComparison
        ? getPartySharePct(selectedComparison.votes, selectedComparison.valid_votes, party)
        : null;
      const deltaPp = compPct == null ? null : activeYear === '2026' ? pct - compPct : compPct - pct;
      const seats = selectedProvince.official_seats_by_party
        ? (selectedProvince.official_seats_by_party[party] ?? 0)
        : (selectedDHondt.seatsByParty[party] ?? 0);
      const prevSeats = selectedComparison?.official_seats_by_party
        ? (selectedComparison.official_seats_by_party[party] ?? 0)
        : (prevDHondt?.seatsByParty[party] ?? 0);
      const seatDelta = prevDHondt ? (activeYear === '2026' ? seats - prevSeats : prevSeats - seats) : null;
      return { party, votes, pct, deltaPp, seats, seatDelta };
    })
      .filter((row) => row.votes > 0 || row.seats > 0)
      .sort((a, b) => {
        if (a.party === 'OTROS') return 1;
        if (b.party === 'OTROS') return -1;
        return b.votes - a.votes;
      });
  }, [selectedProvince, selectedComparison, selectedDHondt, activeYear]);

  // Si se pasa a modo '% de voto a partido' con 'ALL' o el partido no tuvo votos en esa convocatoria, selecciona el primero con votos.
  useEffect(() => {
    if (nationalSummary.parties.length === 0) return;
    if (selectedParty === 'ALL') {
      if (colorMode === 'party') {
        setSelectedParty(nationalSummary.parties[0].party);
      }
      return;
    }
    if (!nationalSummary.parties.some((item) => item.party === selectedParty)) {
      setSelectedParty(nationalSummary.parties[0].party);
    }
  }, [nationalSummary.parties, selectedParty, colorMode]);

  const tableRows = useMemo(() => {
    const q = tableFilter.trim().toLowerCase();
    const enriched = activeProvinces.map((prov) => {
      const sorted = PARTY_LIST.filter((p) => p !== 'OTROS')
        .map((p) => ({
          party: p,
          pct: getPartySharePct(prov.votes, prov.valid_votes, p),
        }))
        .sort((a, b) => b.pct - a.pct);
      const winnerShare = sorted[0]?.pct ?? 0;
      const marginPp = (sorted[0]?.pct ?? 0) - (sorted[1]?.pct ?? 0);
      const prev = prevByCode.get(prov.prov_code);
      const flipped = Boolean(prev && prev.winner !== prov.winner);
      const dhondt = nationalSummary.seatsByProvince.get(prov.prov_code);
      const winnerSeats = prov.official_seats_by_party
        ? (prov.official_seats_by_party[prov.winner] ?? 0)
        : (dhondt?.seatsByParty[prov.winner] ?? 0);
      return { prov, prev, winnerShare, marginPp, flipped, winnerSeats };
    });

    const filtered = q
      ? enriched.filter(
          (item) =>
            item.prov.province.toLowerCase().includes(q) ||
            item.prov.ccaa.toLowerCase().includes(q) ||
            item.prov.prov_code.includes(q),
        )
      : enriched;

    return filtered.sort((a, b) => {
      if (tableSort === 'seats') return b.prov.seats - a.prov.seats || b.prov.valid_votes - a.prov.valid_votes;
      if (tableSort === 'turnout') return b.prov.turnout_pct - a.prov.turnout_pct;
      if (tableSort === 'margin') return a.marginPp - b.marginPp;
      return a.prov.province.localeCompare(b.prov.province, 'es');
    });
  }, [activeProvinces, prevByCode, nationalSummary.seatsByProvince, tableFilter, tableSort]);

  if (error) {
    return (
      <div role="alert" className="border-t-2 border-[#9F1239] border-b border-slate-300 bg-white p-6">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#9F1239]">Error de datos</p>
        <h2 className="mt-1 font-serif text-xl font-bold text-slate-950">
          No se pudo cargar el mapa provincial de España
        </h2>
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

  if (loading || !geo || !selectedProvince || !selectedDHondt) {
    return (
      <div role="status" aria-live="polite" className="border-t-2 border-slate-950 bg-white px-5 py-8">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">Vista 01 · España</p>
        <p className="mt-2 font-serif text-xl font-bold text-slate-950">
          Cargando cartografía de las 52 provincias y reparto de 350 escaños…
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Preparando geometrías provinciales y cálculo D'Hondt por circunscripción.
        </p>
      </div>
    );
  }

  const namedPartyRows = selectedPartyRows.filter((row) => row.party !== 'OTROS');
  const selWinnerRow = namedPartyRows[0] ?? selectedPartyRows[0];
  const selSecondRow = namedPartyRows[1];
  const selMarginPp = selWinnerRow && selSecondRow ? selWinnerRow.pct - selSecondRow.pct : null;
  const selMarginVotes = selWinnerRow && selSecondRow ? selWinnerRow.votes - selSecondRow.votes : null;
  const selTurnoutDelta = selectedComparison
    ? activeYear === '2026'
      ? selectedProvince.turnout_pct - selectedComparison.turnout_pct
      : selectedComparison.turnout_pct - selectedProvince.turnout_pct
    : null;
  const selFlipped = Boolean(selectedComparison && selectedComparison.winner !== selectedProvince.winner);
  const selTopGainer = selectedComparison ? getTopDeltaParty(selectedProvince, selectedComparison) : null;
  const selAbstentionPct = Math.max(0, 100 - selectedProvince.turnout_pct);

  const isCompare = electionMode === 'compare';

  return (
    <div className="space-y-6">
      {/* Cabecera editorial mínima para que el mapa sea lo primero visible arriba */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
            {isCompare
              ? 'Vista 01 · Comparativa 29N 2026 vs 23J 2023'
              : `Vista 01 · España (${activeYear === '2026' ? '29N 2026' : '23J 2023'})`}
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-bold leading-tight text-slate-950 sm:text-2xl">
            {isCompare
              ? 'Crecimiento de voto por partido (29N vs 23J)'
              : 'Resultados por provincia y reparto de 350 escaños del Congreso'}
          </h2>
        </div>
        <p className="text-xs text-slate-600">
          {colorMode === 'delta' && selectedParty === 'ALL'
            ? 'Partido que más sube en % de voto en cada provincia.'
            : colorMode === 'delta' && selectedParty !== 'ALL'
              ? `Variación en puntos porcentuales de ${PARTIES[selectedParty].shortName} vs 23J.`
              : 'Pulsa cualquier provincia en el mapa.'}
        </p>
      </div>

      {/* 1. BLOQUE PRINCIPAL (PRIMERO EN PANTALLA): Desplegables arriba + Mapa de España + Ficha provincial */}
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 space-y-2.5 lg:col-span-7">
          {/* Desplegables cartográficos en la parte superior del mapa */}
          <section
            aria-label="Controles del mapa provincial de España"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-slate-300 bg-white px-3 py-2"
          >
            <label className="inline-flex min-h-[36px] items-center gap-1.5 border-b border-slate-400 pb-0.5 text-xs focus-within:border-slate-950 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-950 sm:min-h-[30px]">
              <span className="font-mono text-[10px] uppercase text-slate-600">Ver:</span>
              <select
                aria-label="Modo de coloración del mapa provincial"
                value={colorMode}
                onChange={(e) => setColorMode(e.target.value as MapColorMode)}
                className="bg-transparent font-semibold text-slate-950 focus:outline-none"
              >
                {isCompare && comparisonProvinces.length > 0 && (
                  <option value="delta">Crecimiento de voto (29N vs 23J)</option>
                )}
                <option value="winner">Partido ganador</option>
                <option value="party">% de voto a partido</option>
                <option value="turnout">Participación (%)</option>
                {!isCompare && comparisonProvinces.length > 0 && (
                  <option value="delta">Crecimiento de voto (29N vs 23J)</option>
                )}
              </select>
            </label>

            {(colorMode === 'party' || colorMode === 'delta') && (
              <label className="inline-flex min-h-[36px] items-center gap-1.5 border border-[#B91C1C] bg-[#FEF2F2] px-2 py-0.5 text-xs focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[#B91C1C] sm:min-h-[30px]">
                {selectedParty !== 'ALL' && (
                  <span
                    className="h-2.5 w-2.5 shrink-0"
                    style={{ backgroundColor: PARTIES[selectedParty].color }}
                    aria-hidden="true"
                  />
                )}
                <span className="font-mono text-[10px] font-bold uppercase text-[#991B1B]">Partido:</span>
                <select
                  aria-label="Partido analizado en el mapa provincial"
                  value={selectedParty}
                  onChange={(e) => setSelectedParty(e.target.value as PartyCode | 'ALL')}
                  className="max-w-[185px] truncate bg-transparent font-bold text-slate-950 focus:outline-none"
                >
                  {colorMode === 'delta' && <option value="ALL">Todos</option>}
                  {nationalSummary.parties
                    .filter((item) => colorMode !== 'delta' || item.party !== 'OTROS')
                    .map((item) => (
                      <option key={item.party} value={item.party}>
                        {PARTIES[item.party].name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </section>

          <SpainProvinceMap
            geo={geo}
            provinces={activeProvinces}
            prevByCode={prevByCode}
            colorMode={colorMode}
            selectedParty={selectedParty}
            selectedCode={selectedProvince.prov_code}
            onSelectProvince={setSelectedCode}
          />

          {/* Selector de provincia en la parte inferior del mapa */}
          <div className="flex items-center justify-between gap-2 border border-slate-200 bg-white/80 px-3 py-2">
            <label className="inline-flex min-h-[36px] w-full items-center gap-1.5 border-b border-slate-300 pb-0.5 text-xs focus-within:border-slate-950 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-950 sm:min-h-[30px] sm:w-auto">
              <span className="font-mono text-[10px] uppercase text-slate-600">Provincia:</span>
              <select
                aria-label="Seleccionar provincia de España"
                value={selectedProvince.prov_code}
                onChange={(e) => setSelectedCode(e.target.value)}
                className="min-w-0 flex-1 truncate bg-transparent font-semibold text-slate-950 focus:outline-none sm:max-w-[220px] sm:flex-initial"
              >
                {sortedAlphaProvinces.map((prov) => (
                  <option key={prov.prov_code} value={prov.prov_code}>
                    {prov.province} ({prov.seats} esc.)
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <aside
          id="province-detail-panel"
          aria-label={`Cifras electorales de ${selectedProvince.province}`}
          className="min-w-0 lg:col-span-5"
        >
          <div className="border-t-2 border-t-slate-950 border-x border-b border-slate-300 bg-white p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
                  {selectedProvince.ccaa}
                </p>
                <h3 className="mt-0.5 font-serif text-2xl font-bold leading-tight text-slate-950">
                  {selectedProvince.province}
                </h3>
              </div>
              <div className="shrink-0 bg-slate-950 px-2.5 py-1 text-right text-white">
                <span className="block font-mono text-[9px] uppercase text-slate-300">Congreso</span>
                <strong className="font-mono text-sm font-bold tabular-nums">
                  {selectedProvince.seats} {selectedProvince.seats === 1 ? 'escaño' : 'escaños'}
                </strong>
              </div>
            </div>

            {selFlipped && selectedComparison && (
              <div className="mt-3 flex items-center justify-between border-y border-amber-400 bg-[#FFFBEB] px-3 py-1.5 text-xs text-[#92400E]">
                <span className="font-semibold">Vuelco (23J a 29N)</span>
                <span className="font-mono font-bold">
                  {PARTIES[activeYear === '2026' ? selectedComparison.winner : selectedProvince.winner].shortName} →{' '}
                  {PARTIES[activeYear === '2026' ? selectedProvince.winner : selectedComparison.winner].shortName}
                </span>
              </div>
            )}

            {selTopGainer && selTopGainer.deltaPp > 0 && (
              <div className="mt-2.5 flex items-center justify-between border-y border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-slate-800">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  Mayor subida vs 23J
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-950 tabular-nums">
                  <span
                    className="h-2.5 w-2.5 shrink-0"
                    style={{ backgroundColor: PARTIES[selTopGainer.party].color }}
                    aria-hidden="true"
                  />
                  <span className="font-sans">{PARTIES[selTopGainer.party].shortName}</span>
                  <span className="text-[#065F46]">+{selTopGainer.deltaPp.toFixed(1)} pp</span>
                </span>
              </div>
            )}

            {/* Fuerza ganadora y margen */}
            {selWinnerRow && (
              <div className="mt-3 border-b border-slate-200 pb-3">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="inline-flex items-center gap-2 font-serif text-xl font-bold text-slate-950">
                    <span
                      className="h-3 w-3 shrink-0"
                      style={{ backgroundColor: PARTIES[selWinnerRow.party].color }}
                      aria-hidden="true"
                    />
                    {PARTIES[selWinnerRow.party].name}
                  </span>
                  <span className="font-mono text-lg font-bold text-slate-950 tabular-nums">
                    {selWinnerRow.pct.toFixed(1)}%
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                    ({selWinnerRow.seats} esc.)
                  </span>
                </div>
                {selSecondRow && selMarginPp != null && selMarginVotes != null && (
                  <p className="mt-0.5 font-mono text-[11px] text-slate-600 tabular-nums">
                    +{selMarginPp.toFixed(1)} pp sobre {PARTIES[selSecondRow.party].shortName} (+
                    {selMarginVotes.toLocaleString('es-ES')} votos)
                  </p>
                )}
              </div>
            )}

            {/* Cifras clave provinciales */}
            <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 py-2.5 font-mono tabular-nums">
              <div className="pr-2">
                <p className="text-[10px] uppercase text-slate-600">Participación</p>
                <p className="mt-0.5 text-sm font-bold text-slate-950 sm:text-base">
                  {selectedProvince.turnout_pct.toFixed(1)}%
                </p>
                {selTurnoutDelta != null && (
                  <p
                    className={`text-[10px] font-semibold ${
                      selTurnoutDelta >= 0 ? 'text-[#065F46]' : 'text-[#9F1239]'
                    }`}
                  >
                    {selTurnoutDelta >= 0 ? '+' : ''}
                    {selTurnoutDelta.toFixed(1)} pp
                  </p>
                )}
              </div>

              <div className="px-2">
                <p className="text-[10px] uppercase text-slate-600">Votos</p>
                <p className="mt-0.5 text-sm font-bold text-slate-950 sm:text-base">
                  {selectedProvince.valid_votes.toLocaleString('es-ES')}
                </p>
                <p className="text-[10px] text-slate-600">Abst. {selAbstentionPct.toFixed(1)}%</p>
              </div>

              <div className="pl-2">
                <p className="text-[10px] uppercase text-slate-600">Censo</p>
                <p className="mt-0.5 text-sm font-bold text-slate-950 sm:text-base">
                  {selectedProvince.census.toLocaleString('es-ES')}
                </p>
                <p className="text-[10px] text-slate-600">
                  {selectedProvince.blank_votes != null
                    ? `Blanco ${selectedProvince.blank_votes.toLocaleString('es-ES')}`
                    : `Prov. ${selectedProvince.prov_code}`}
                </p>
              </div>
            </div>

            {(selectedProvince.ine.net_income_person != null ||
              selectedProvince.ine.pct_unemployed != null ||
              selectedProvince.ine.pct_self_employed != null) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200 py-2 font-mono text-[11px] text-slate-700 tabular-nums">
                <span className="text-[10px] font-bold uppercase text-slate-500">
                  INE {activeYear === '2026' ? manifest.ine_reference.adrh_year : 2023}
                </span>
                {selectedProvince.ine.net_income_person != null && (
                  <span>
                    Renta{' '}
                    <strong className="text-slate-950">
                      {INE_VARIABLES.net_income_person.format(selectedProvince.ine.net_income_person)}
                    </strong>
                  </span>
                )}
                {selectedProvince.ine.pct_unemployed != null && (
                  <span>
                    Paro <strong className="text-slate-950">{selectedProvince.ine.pct_unemployed.toFixed(1)}%</strong>
                  </span>
                )}
                {selectedProvince.ine.pct_self_employed != null && (
                  <span>
                    Autón.{' '}
                    <strong className="text-slate-950">{selectedProvince.ine.pct_self_employed.toFixed(1)}%</strong>
                  </span>
                )}
              </div>
            )}

            {selectedProvince.minor_seat_holders && selectedProvince.minor_seat_holders.length > 0 && (
              <p className="mt-2.5 border-b border-slate-200 pb-2.5 text-xs leading-relaxed text-slate-700">
                <strong className="font-semibold text-slate-950">Escaño territorial en Otros:</strong>{' '}
                {selectedProvince.minor_seat_holders
                  .map((h) => `${h.sigla} (${h.seats} esc., ${h.votes.toLocaleString('es-ES')} votos)`)
                  .join(' · ')}
              </p>
            )}

            {/* Nota del último escaño D'Hondt en disputa */}
            {selectedDHondt.lastSeatParty &&
              selectedDHondt.runnerUpParty &&
              selectedDHondt.votesToFlipLastSeat != null && (
                <p className="mt-2.5 border-b border-slate-200 pb-2.5 text-xs leading-relaxed text-slate-700">
                  <strong className="font-semibold text-slate-950">Último escaño en juego:</strong>{' '}
                  <strong className="text-slate-950">{PARTIES[selectedDHondt.lastSeatParty].shortName}</strong> (+
                  <span className="font-mono font-semibold text-slate-950 tabular-nums">
                    {selectedDHondt.votesToFlipLastSeat.toLocaleString('es-ES')}
                  </span>{' '}
                  votos sobre{' '}
                  <strong className="text-slate-950">{PARTIES[selectedDHondt.runnerUpParty].shortName}</strong>).
                </p>
              )}

            {/* Desglose de partidos en la provincia */}
            <div className="mt-3">
              <div className="mb-2 flex items-baseline justify-between border-b border-slate-900 pb-1">
                <h4 className="font-serif text-sm font-bold text-slate-950">Candidaturas</h4>
                <span className="font-mono text-[10px] uppercase text-slate-600">
                  {selectedComparison ? '% · Δ 23J · Esc.' : '% · Esc.'}
                </span>
              </div>

              <div className="space-y-2">
                {selectedPartyRows.map((row) => (
                  <div key={row.party}>
                    <div className="mb-0.5 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-slate-950">
                        <span
                          className="h-2.5 w-2.5 shrink-0"
                          style={{ backgroundColor: PARTIES[row.party].color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{PARTIES[row.party].shortName}</span>
                      </span>

                      <div className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                        <span className="hidden text-[11px] text-slate-500 sm:inline">
                          {row.votes.toLocaleString('es-ES')}
                        </span>
                        <span className="w-11 text-right font-bold text-slate-950">{row.pct.toFixed(1)}%</span>
                        {selectedComparison && (
                          <span
                            className={`w-10 text-right text-[11px] font-semibold ${
                              row.deltaPp == null
                                ? 'text-slate-600'
                                : row.deltaPp > 0.1
                                  ? 'text-[#065F46]'
                                  : row.deltaPp < -0.1
                                    ? 'text-[#9F1239]'
                                    : 'text-slate-600'
                            }`}
                          >
                            {row.deltaPp == null ? 'N/D' : `${row.deltaPp >= 0 ? '+' : ''}${row.deltaPp.toFixed(1)}`}
                          </span>
                        )}
                        <span className="w-6 text-right font-bold text-slate-950">
                          {row.seats > 0 ? row.seats : '0'}
                        </span>
                      </div>
                    </div>

                    <div className="h-1.5 w-full bg-slate-100">
                      <div
                        className="h-full transition-[width] duration-300"
                        style={{
                          width: `${Math.min(100, row.pct)}%`,
                          backgroundColor: PARTIES[row.party].color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {!isCompare && (
              <div className="mt-4 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => onOpenProvinceSections(selectedProvince.prov_code)}
                  className="inline-flex min-h-[42px] w-full items-center justify-center bg-slate-950 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition-colors hover:bg-slate-800 active:bg-black"
                >
                  {selectedProvince.has_sections_layer
                    ? `Explorar secciones censales de ${selectedProvince.province}`
                    : `Ver municipios de ${selectedProvince.province}`}
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* 2. RESUMEN NACIONAL Y REPARTO DE 350 ESCAÑOS */}
      <section
        aria-label="Resumen nacional del escrutinio en las 52 provincias"
        className="space-y-4 border-t border-slate-300 pt-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-5">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              Total España · {nationalSummary.totalSeats} escaños (mayoría absoluta: 176)
            </p>
            {nationalSummary.leader && (
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="inline-flex items-center gap-2 font-serif text-2xl font-bold leading-none text-slate-950 sm:text-3xl">
                  <span
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ backgroundColor: PARTIES[nationalSummary.leader.party].color }}
                    aria-hidden="true"
                  />
                  {PARTIES[nationalSummary.leader.party].name}
                </span>
                <span className="font-mono text-xl font-bold text-slate-950 tabular-nums sm:text-2xl">
                  {nationalSummary.leader.seats} esc.
                </span>
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  ({nationalSummary.leader.pct.toFixed(1)}%)
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-slate-200 pt-3 sm:border-t-0 sm:pt-0 lg:col-span-7 lg:border-l lg:border-slate-300 lg:pl-6">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Participación</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-slate-950 tabular-nums sm:text-xl">
                {nationalSummary.turnout.toFixed(1)}%
              </p>
              <p className="font-mono text-[10px] text-slate-600 tabular-nums sm:text-[11px]">
                {nationalSummary.turnoutDelta != null
                  ? `${nationalSummary.turnoutDelta >= 0 ? '+' : ''}${nationalSummary.turnoutDelta.toFixed(1)} pp vs ${activeYear === '2026' ? '23J' : '29N'}`
                  : '52 provincias'}
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Votos válidos</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-slate-950 tabular-nums sm:text-xl">
                {(nationalSummary.validVotes / 1_000_000).toFixed(2)}M
              </p>
              <p className="font-mono text-[10px] text-slate-600 tabular-nums sm:text-[11px]">
                de {(nationalSummary.census / 1_000_000).toFixed(2)}M censo
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">
                {comparisonProvinces.length > 0 ? `Vuelcos vs ${activeYear === '2026' ? '23J' : '29N'}` : 'Provincias'}
              </p>
              <p className="mt-0.5 font-mono text-lg font-bold text-[#B91C1C] tabular-nums sm:text-xl">
                {comparisonProvinces.length > 0 ? nationalSummary.flips : activeProvinces.length}
              </p>
              <p className="font-mono text-[10px] text-slate-600 tabular-nums sm:text-[11px]">
                {comparisonProvinces.length > 0 ? 'de 52 prov.' : '50 + C. y M.'}
              </p>
            </div>
          </div>
        </div>

        {/* Cinta proporcional de 350 escaños con marca de mayoría absoluta en 176 */}
        <div>
          <div className="relative">
            <div
              className="flex h-3.5 w-full overflow-hidden bg-slate-200"
              aria-label="Reparto proporcional de los 350 escaños del Congreso"
            >
              {nationalSummary.parties
                .filter((p) => p.seats > 0)
                .map((item) => (
                  <div
                    key={item.party}
                    style={{
                      width: `${(item.seats / nationalSummary.totalSeats) * 100}%`,
                      backgroundColor: PARTIES[item.party].color,
                    }}
                    title={`${PARTIES[item.party].name}: ${item.seats} escaños (${item.pct.toFixed(1)}%)`}
                  />
                ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 bottom-0 w-0.5 bg-slate-950"
              style={{ left: `${(176 / nationalSummary.totalSeats) * 100}%` }}
            />
          </div>
          <div className="mt-2 flex flex-nowrap items-center gap-x-3.5 gap-y-1 overflow-x-auto pb-0.5 font-mono text-[11px] text-slate-700 tabular-nums sm:flex-wrap">
            {nationalSummary.parties
              .filter((p) => p.seats > 0)
              .map((item) => (
                <span key={item.party} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
                  <span
                    className="h-2.5 w-2.5 shrink-0"
                    style={{ backgroundColor: PARTIES[item.party].color }}
                    aria-hidden="true"
                  />
                  <span className="font-sans font-semibold text-slate-950">{PARTIES[item.party].shortName}</span>
                  <strong className="text-slate-950">{item.seats}</strong>
                  <span className="text-slate-500">({item.pct.toFixed(1)}%)</span>
                </span>
              ))}
          </div>
        </div>
      </section>

      {/* 3. TABLA ANALÍTICA DE LAS 52 PROVINCIAS */}
      <section className="border-t border-slate-300 pt-5">
        <div className="flex flex-col gap-2.5 pb-3 lg:flex-row lg:items-end lg:justify-between">
          <h3 className="font-serif text-lg font-bold text-slate-950">Las 52 circunscripciones</h3>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between lg:gap-4">
            <div
              className="flex flex-nowrap gap-4 overflow-x-auto border-b border-slate-300 text-xs sm:flex-wrap"
              role="tablist"
              aria-label="Ordenar tabla provincial"
            >
              {(
                [
                  { id: 'seats', label: 'Más escaños' },
                  { id: 'turnout', label: 'Mayor participación' },
                  { id: 'margin', label: 'Más ajustadas' },
                  { id: 'alpha', label: 'A-Z' },
                ] as Array<{ id: TableSortMode; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={tableSort === tab.id}
                  onClick={() => setTableSort(tab.id)}
                  className={`-mb-px min-h-[38px] shrink-0 whitespace-nowrap border-b-2 pb-1.5 font-semibold transition-colors sm:min-h-[32px] ${
                    tableSort === tab.id
                      ? 'border-[#B91C1C] text-slate-950'
                      : 'border-transparent text-slate-600 hover:border-slate-400 hover:text-slate-950'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-52">
              <label htmlFor="province-table-filter" className="sr-only">
                Filtrar provincia o comunidad autónoma
              </label>
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="province-table-filter"
                name="provinceFilter"
                type="search"
                autoComplete="off"
                spellCheck={false}
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                placeholder="Filtrar provincia o CCAA…"
                className="min-h-[38px] w-full border border-slate-300 bg-white py-1 pl-8 pr-3 text-xs text-slate-950 placeholder:text-slate-500 focus:border-slate-950 sm:min-h-[32px]"
              />
            </div>
          </div>
        </div>

        {tableRows.length === 0 ? (
          <div className="border-y border-slate-300 bg-white px-5 py-8 text-center text-xs text-slate-600">
            No hay provincias que coincidan con «{tableFilter.trim()}».
          </div>
        ) : (
          <div className="overflow-x-auto border-y border-slate-300 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-900 bg-[#F8FAFC] font-mono text-[10px] uppercase tracking-wide text-slate-700">
                <tr>
                  <th className="px-2.5 py-2 font-semibold sm:px-3.5">Provincia</th>
                  <th className="hidden px-3.5 py-2 font-semibold md:table-cell">Comunidad</th>
                  <th className="px-2.5 py-2 text-right font-semibold sm:px-3.5">Esc.</th>
                  <th className="px-2.5 py-2 font-semibold sm:px-3.5">Ganador ({activeYear === '2026' ? '29N' : '23J'})</th>
                  <th className="px-2.5 py-2 text-right font-semibold sm:px-3.5">Ventaja</th>
                  <th className="hidden px-3.5 py-2 text-right font-semibold sm:table-cell">Part.</th>
                  <th className="hidden px-3.5 py-2 text-right font-semibold lg:table-cell">Votos válidos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tableRows.map(({ prov, winnerShare, marginPp, flipped, winnerSeats }) => {
                  const isActive = prov.prov_code === selectedProvince.prov_code;
                  return (
                    <tr
                      key={prov.prov_code}
                      className={`transition-colors ${isActive ? 'bg-[#F8FAFC]' : 'hover:bg-[#F8FAFC]'}`}
                    >
                      <td className="px-2.5 py-2 sm:px-3.5">
                        <button
                          type="button"
                          onClick={() => setSelectedCode(prov.prov_code)}
                          className={`text-left font-semibold underline-offset-2 hover:text-[#B91C1C] hover:underline ${
                            isActive ? 'text-[#B91C1C] underline' : 'text-slate-950'
                          }`}
                        >
                          {prov.province}
                        </button>
                        {flipped && (
                          <span className="ml-1.5 font-mono text-[10px] font-bold uppercase text-[#B91C1C]">
                            Vuelco
                          </span>
                        )}
                      </td>
                      <td className="hidden px-3.5 py-2 text-slate-700 md:table-cell">{prov.ccaa}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold text-slate-950 tabular-nums sm:px-3.5">
                        {prov.seats}
                      </td>
                      <td className="px-2.5 py-2 font-mono tabular-nums sm:px-3.5">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-950">
                          <span
                            className="h-3 w-1.5 shrink-0"
                            style={{ backgroundColor: PARTIES[prov.winner].color }}
                            aria-hidden="true"
                          />
                          {PARTIES[prov.winner].shortName} {winnerShare.toFixed(1)}% ({winnerSeats})
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono text-slate-800 tabular-nums sm:px-3.5">
                        +{marginPp.toFixed(1)} pp
                      </td>
                      <td className="hidden px-3.5 py-2 text-right font-mono text-slate-800 tabular-nums sm:table-cell">
                        {prov.turnout_pct.toFixed(1)}%
                      </td>
                      <td className="hidden px-3.5 py-2 text-right font-mono text-slate-700 tabular-nums lg:table-cell">
                        {prov.valid_votes.toLocaleString('es-ES')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. DISCLAIMER / AVISO PROVISIONAL SIEMPRE AL FINAL */}
      {manifest.is_demo_data ? (
        <p className="border-y border-slate-300 bg-white px-4 py-2.5 text-xs leading-relaxed text-slate-700">
          <span className="mr-2 font-mono text-[11px] font-bold uppercase tracking-wide text-[#92400E]">
            Edición demo
          </span>
          Cifras provinciales procedentes del dataset sintético calibrado sobre las 52 circunscripciones oficiales (350
          escaños LOREG con fórmula D'Hondt y barrera legal del 3%).
        </p>
      ) : (
        activeYear === '2026' &&
        !manifest.elections['2026'].sections_ready && (
          <p className="border-y border-slate-300 bg-white px-4 py-2.5 text-xs leading-relaxed text-slate-700">
            <span className="mr-2 font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
              Escrutinio provisional 29N (99,99%)
            </span>
            Resultados provisionales oficiales del Ministerio del Interior (sin voto CERA del extranjero ni secciones
            censales definitivas todavía).
          </p>
        )
      )}
    </div>
  );
}
