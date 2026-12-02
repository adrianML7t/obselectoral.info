import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { INE_VARIABLES, PARTIES, PARTY_LIST } from '../constants/parties';
import {
  clearDataCache,
  loadGeoIndex,
  loadMunicipal,
  loadProvinceSections,
  loadSections,
} from '../lib/dataLoader';
import { getPartySharePct } from '../lib/stats';
import type {
  ElectionMode,
  ElectionYear,
  GeoIndexEntry,
  GeoLevel,
  IneVariableKey,
  ManifestData,
  MunicipalRecord,
  PartyCode,
  PhaseMode,
  SectionRecord,
} from '../types/electoral';
import { EcologicalScatter } from '../components/EcologicalScatter';
import { MethodologicalBanner } from '../components/MethodologicalBanner';
import { OnboardingTour, type TourStep } from '../components/OnboardingTour';
import { PhaseUnavailableState } from '../components/PhaseUnavailableState';
import { SectionDetailDrawer } from '../components/SectionDetailDrawer';
import { TerritorialDistributionChart } from '../components/TerritorialDistributionChart';

const TERRITORIAL_TOUR_STEPS: TourStep[] = [
  {
    id: 'territorial-scope',
    targetId: 'tour-territorial-scope',
    title: 'Selecciona un territorio concreto',
    body: 'Filtra por provincia (o por municipio en secciones del 23J) para centrar el análisis en el territorio que te interese.',
  },
  {
    id: 'territorial-charts',
    targetId: 'tour-territorial-charts',
    title: 'Tres gráficos diferentes',
    body: 'Alterna entre Nube de puntos (cada territorio por partido ganador), Barras 100% (reparto por tramos) y Curvas (tendencia de cada partido).',
  },
];

interface TerritorialViewProps {
  electionMode: ElectionMode;
  phaseMode: PhaseMode;
  manifest: ManifestData;
  initialProvince?: string;
  onSwitchTo2023: () => void;
  onPhaseModeChange: (phase: PhaseMode) => void;
  onOpenDemographic?: () => void;
}

type RankingTab =
  | 'party_top'
  | 'income'
  | 'unemployed'
  | 'self_employed'
  | 'young'
  | 'elderly'
  | 'flips'
  | 'census'
  | 'turnout_high'
  | 'turnout_low'
  | 'margin';

export function TerritorialView({
  electionMode,
  phaseMode,
  manifest,
  initialProvince = 'ALL',
  onSwitchTo2023,
  onPhaseModeChange,
  onOpenDemographic,
}: TerritorialViewProps) {
  const activeYear: ElectionYear = electionMode === '2023' ? '2023' : '2026';
  const version = manifest.generated_at;

  const sectionsAvailableForYear =
    activeYear === '2026'
      ? manifest.elections['2026'].sections_ready && phaseMode !== 'noche_29n'
      : manifest.elections['2023'].sections_ready;
  const sectionsPartitioned = Boolean(manifest.elections[activeYear].sections_partitioned);

  const [geoLevel, setGeoLevel] = useState<GeoLevel>(
    sectionsAvailableForYear && (!sectionsPartitioned || initialProvince !== 'ALL') ? 'sections' : 'municipal',
  );
  const [selectedParty, setSelectedParty] = useState<PartyCode | 'ALL'>('ALL');
  const [selectedProvince, setSelectedProvince] = useState<string>(initialProvince);
  const [selectedMunicipality, setSelectedMunicipality] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [scatterX, setScatterX] = useState<IneVariableKey>('net_income_household');
  const [scatterY, setScatterY] = useState<'party' | 'turnout'>('party');
  const [rankingTab, setRankingTab] = useState<RankingTab>('income');

  const [geoIndex, setGeoIndex] = useState<GeoIndexEntry[]>([]);
  const [sections2023, setSections2023] = useState<SectionRecord[]>([]);
  const [sections2026, setSections2026] = useState<SectionRecord[]>([]);
  const [municipal2023, setMunicipal2023] = useState<MunicipalRecord[]>([]);
  const [municipal2026, setMunicipal2026] = useState<MunicipalRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadingSections, setLoadingSections] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [selectedRecord, setSelectedRecord] = useState<SectionRecord | MunicipalRecord | null>(null);

  useEffect(() => {
    setSelectedProvince(initialProvince);
    setSelectedMunicipality('ALL');
    if (initialProvince !== 'ALL') {
      setGeoLevel(sectionsAvailableForYear ? 'sections' : 'municipal');
    }
  }, [initialProvince, sectionsAvailableForYear]);

  useEffect(() => {
    let cancelled = false;
    setLoadingData(true);
    setError(null);

    Promise.all([
      loadGeoIndex(version),
      manifest.elections['2023'].municipal_ready ? loadMunicipal('2023', version) : Promise.resolve([]),
      manifest.elections['2026'].municipal_ready ? loadMunicipal('2026', version) : Promise.resolve([]),
      manifest.elections['2023'].sections_ready && !manifest.elections['2023'].sections_partitioned
        ? loadSections('2023', version)
        : Promise.resolve([]),
      manifest.elections['2026'].sections_ready && !manifest.elections['2026'].sections_partitioned
        ? loadSections('2026', version)
        : Promise.resolve([]),
    ])
      .then(([idx, m23, m26, s23, s26]) => {
        if (cancelled) return;
        setGeoIndex(idx);
        setMunicipal2023(m23);
        setMunicipal2026(m26);
        setSections2023(s23);
        setSections2026(s26);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar los datos territoriales.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [version, manifest.elections, reloadNonce]);

  // Carga bajo demanda solo de las secciones de la provincia seleccionada (sin descargar GeoJSON).
  useEffect(() => {
    if (geoLevel !== 'sections' || !sectionsAvailableForYear || !sectionsPartitioned || geoIndex.length === 0) return;

    if (selectedProvince === 'ALL') {
      const fallbackProv = geoIndex.some((g) => g.prov_code === '28') ? '28' : geoIndex[0].prov_code;
      setSelectedProvince(fallbackProv);
      return;
    }

    let cancelled = false;
    setLoadingSections(true);

    loadProvinceSections(activeYear, selectedProvince, version)
      .then((provSecs) => {
        if (cancelled) return;
        if (activeYear === '2026') setSections2026(provSecs);
        else setSections2023(provSecs);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al cargar secciones censales de la provincia.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSections(false);
      });

    return () => {
      cancelled = true;
    };
  }, [geoLevel, sectionsAvailableForYear, sectionsPartitioned, selectedProvince, geoIndex, activeYear, version]);

  const sectionsBlockedByPhase = geoLevel === 'sections' && !sectionsAvailableForYear;

  const activeSections = activeYear === '2026' ? sections2026 : sections2023;
  const comparisonSections = activeYear === '2026' ? sections2023 : [];
  const activeMunicipal = activeYear === '2026' ? municipal2026 : municipal2023;
  const comparisonMunicipal = activeYear === '2026' ? municipal2023 : [];

  const prevSectionsByCusec = useMemo(() => {
    const map = new Map<string, SectionRecord>();
    for (const s of comparisonSections) map.set(s.cusec, s);
    return map;
  }, [comparisonSections]);

  const prevMunicipalByCumun = useMemo(() => {
    const map = new Map<string, MunicipalRecord>();
    for (const m of comparisonMunicipal) map.set(m.cumun, m);
    return map;
  }, [comparisonMunicipal]);

  const filteredMunicipal = useMemo(
    () =>
      selectedProvince === 'ALL'
        ? activeMunicipal
        : activeMunicipal.filter((m) => m.prov_code === selectedProvince),
    [activeMunicipal, selectedProvince],
  );

  const provinceMunicipalities = useMemo(
    () => [...filteredMunicipal].sort((a, b) => b.census - a.census),
    [filteredMunicipal],
  );

  useEffect(() => {
    if (selectedMunicipality !== 'ALL' && !provinceMunicipalities.some((m) => m.cumun === selectedMunicipality)) {
      setSelectedMunicipality('ALL');
    }
  }, [provinceMunicipalities, selectedMunicipality]);

  const filteredSections = useMemo(() => {
    const byProv =
      selectedProvince === 'ALL'
        ? activeSections
        : activeSections.filter((s) => s.prov_code === selectedProvince);
    return selectedMunicipality === 'ALL' ? byProv : byProv.filter((s) => s.cumun === selectedMunicipality);
  }, [activeSections, selectedProvince, selectedMunicipality]);

  const activeRecords = geoLevel === 'sections' ? filteredSections : filteredMunicipal;

  const summaryStats = useMemo(() => {
    let census = 0;
    let validVotes = 0;
    const partyTotals: Partial<Record<PartyCode, number>> = {};
    let flips = 0;

    for (const rec of activeRecords) {
      census += rec.census;
      validVotes += rec.valid_votes;
      for (const p of PARTY_LIST) {
        const v = rec.votes[p] ?? 0;
        if (v > 0) partyTotals[p] = (partyTotals[p] ?? 0) + v;
      }
      const comp = 'cusec' in rec ? prevSectionsByCusec.get(rec.cusec) : prevMunicipalByCumun.get(rec.cumun);
      if (comp && comp.winner !== rec.winner) flips += 1;
    }

    const turnout = census > 0 ? (validVotes / census) * 100 : 0;
    const sortedParties = PARTY_LIST.map((p) => ({
      party: p,
      votes: partyTotals[p] ?? 0,
      pct: validVotes > 0 ? ((partyTotals[p] ?? 0) / validVotes) * 100 : 0,
    }))
      .filter((item) => item.votes > 0)
      .sort((a, b) => {
        if (a.party === 'OTROS') return 1;
        if (b.party === 'OTROS') return -1;
        return b.votes - a.votes;
      });

    return {
      count: activeRecords.length,
      census,
      validVotes,
      turnout,
      sortedParties,
      leader: sortedParties[0],
      runnerUp: sortedParties[1],
      flips,
    };
  }, [activeRecords, prevSectionsByCusec, prevMunicipalByCumun]);

  // Brecha de voto real entre el 25% de unidades con mayor renta y el 25% con menor renta del ámbito activo.
  const incomeGap = useMemo(() => {
    const withIncome = activeRecords
      .filter((r) => r.ine.net_income_person != null && Number.isFinite(r.ine.net_income_person))
      .sort((a, b) => (a.ine.net_income_person ?? 0) - (b.ine.net_income_person ?? 0));

    if (withIncome.length < 4) return null;

    const qSize = Math.max(1, Math.floor(withIncome.length * 0.25));
    const lowGroup = withIncome.slice(0, qSize);
    const highGroup = withIncome.slice(-qSize);

    const summarizeGroup = (group: Array<SectionRecord | MunicipalRecord>) => {
      let votesTotal = 0;
      let censusTotal = 0;
      let incWeighted = 0;
      const byParty: Partial<Record<PartyCode, number>> = {};
      for (const r of group) {
        votesTotal += r.valid_votes;
        censusTotal += r.census;
        incWeighted += (r.ine.net_income_person ?? 0) * r.census;
        for (const p of PARTY_LIST) {
          const v = r.votes[p] ?? 0;
          if (v > 0) byParty[p] = (byParty[p] ?? 0) + v;
        }
      }
      const avgIncome = censusTotal > 0 ? incWeighted / censusTotal : 0;
      const turnout = censusTotal > 0 ? (votesTotal / censusTotal) * 100 : 0;
      return { votesTotal, avgIncome, turnout, byParty };
    };

    const low = summarizeGroup(lowGroup);
    const high = summarizeGroup(highGroup);

    const topParties = summaryStats.sortedParties.slice(0, 6).map((item) => {
      const lowPct = low.votesTotal > 0 ? ((low.byParty[item.party] ?? 0) / low.votesTotal) * 100 : 0;
      const highPct = high.votesTotal > 0 ? ((high.byParty[item.party] ?? 0) / high.votesTotal) * 100 : 0;
      return {
        party: item.party,
        lowPct,
        highPct,
        diffPp: highPct - lowPct,
      };
    });

    const selectedPartyKey: PartyCode = selectedParty === 'ALL' ? (summaryStats.leader?.party ?? 'PP') : selectedParty;
    const selectedLowPct = low.votesTotal > 0 ? ((low.byParty[selectedPartyKey] ?? 0) / low.votesTotal) * 100 : 0;
    const selectedHighPct = high.votesTotal > 0 ? ((high.byParty[selectedPartyKey] ?? 0) / high.votesTotal) * 100 : 0;

    const pickLeader = (group: { votesTotal: number; byParty: Partial<Record<PartyCode, number>> }) => {
      let best: { party: PartyCode; pct: number } | null = null;
      for (const p of PARTY_LIST) {
        if (p === 'OTROS') continue;
        const pct = group.votesTotal > 0 ? ((group.byParty[p] ?? 0) / group.votesTotal) * 100 : 0;
        if (pct > 0 && (!best || pct > best.pct)) best = { party: p, pct };
      }
      return best;
    };

    return {
      groupSize: qSize,
      totalWithIncome: withIncome.length,
      lowAvgIncome: low.avgIncome,
      highAvgIncome: high.avgIncome,
      lowTurnout: low.turnout,
      highTurnout: high.turnout,
      lowLeader: pickLeader(low),
      highLeader: pickLeader(high),
      parties: topParties,
      selectedPartyGap: {
        lowPct: selectedLowPct,
        highPct: selectedHighPct,
        diffPp: selectedHighPct - selectedLowPct,
      },
    };
  }, [activeRecords, summaryStats.sortedParties, summaryStats.leader, selectedParty]);

  const scopeAverages = useMemo(() => {
    let houseNum = 0;
    let houseDen = 0;
    let personNum = 0;
    let personDen = 0;
    for (const r of activeRecords) {
      const w = r.census;
      if (r.ine.net_income_household != null) {
        houseNum += r.ine.net_income_household * w;
        houseDen += w;
      }
      if (r.ine.net_income_person != null) {
        personNum += r.ine.net_income_person * w;
        personDen += w;
      }
    }
    return {
      avgHouseholdIncome: houseDen > 0 ? houseNum / houseDen : null,
      avgPersonIncome: personDen > 0 ? personNum / personDen : null,
    };
  }, [activeRecords]);

  // Si al cambiar de provincia el partido activo no tuvo votos en ese territorio, vuelve a 'Todos'.
  useEffect(() => {
    if (selectedParty === 'ALL' || summaryStats.sortedParties.length === 0) return;
    const exists = summaryStats.sortedParties.some((item) => item.party === selectedParty);
    if (!exists) {
      setSelectedParty('ALL');
    }
  }, [summaryStats.sortedParties, selectedParty]);

  const selectedPartyStats = useMemo(() => {
    if (selectedParty === 'ALL') {
      return { votes: 0, pct: 0, winsCount: 0, bestRec: null as SectionRecord | MunicipalRecord | null, bestPct: 0 };
    }
    const entry = summaryStats.sortedParties.find((item) => item.party === selectedParty);
    const votes = entry?.votes ?? 0;
    const pct = entry?.pct ?? 0;

    const pool = activeRecords.filter((r) => r.census >= 100);
    const searchPool = pool.length > 0 ? pool : activeRecords;
    let bestRec: SectionRecord | MunicipalRecord | null = null;
    let bestPct = -1;
    let winsCount = 0;

    for (const rec of activeRecords) {
      if (rec.winner === selectedParty) winsCount += 1;
    }
    for (const rec of searchPool) {
      const share = getPartySharePct(rec.votes, rec.valid_votes, selectedParty);
      if (share > bestPct) {
        bestPct = share;
        bestRec = rec;
      }
    }

    return {
      votes,
      pct,
      winsCount,
      bestRec,
      bestPct: bestPct >= 0 ? bestPct : 0,
    };
  }, [summaryStats.sortedParties, activeRecords, selectedParty]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const pool = geoLevel === 'sections' ? activeSections : activeMunicipal;
    return pool
      .filter((item) => {
        const code = 'cusec' in item ? item.cusec : item.cumun;
        return (
          item.municipality.toLowerCase().includes(q) ||
          item.province.toLowerCase().includes(q) ||
          code.includes(q)
        );
      })
      .slice(0, 7);
  }, [searchQuery, geoLevel, activeSections, activeMunicipal]);

  const hasIncomeData = useMemo(
    () => activeRecords.some((r) => r.ine.net_income_person != null),
    [activeRecords],
  );
  const hasUnempData = useMemo(
    () => activeRecords.some((r) => r.ine.pct_unemployed != null),
    [activeRecords],
  );
  const hasSelfEmployedData = useMemo(
    () => activeRecords.some((r) => r.ine.pct_self_employed != null),
    [activeRecords],
  );
  const hasAgeData = useMemo(
    () => activeRecords.some((r) => r.ine.pct_age_18_29 != null || r.ine.pct_age_65_plus != null),
    [activeRecords],
  );
  const hasComparisonData = comparisonMunicipal.length > 0 || comparisonSections.length > 0;

  useEffect(() => {
    if (selectedParty === 'ALL' && rankingTab === 'party_top') setRankingTab(hasIncomeData ? 'income' : 'census');
    else if (!hasIncomeData && rankingTab === 'income') setRankingTab('census');
    else if (!hasUnempData && rankingTab === 'unemployed') setRankingTab(hasIncomeData ? 'income' : 'census');
    else if (!hasSelfEmployedData && rankingTab === 'self_employed') setRankingTab(hasIncomeData ? 'income' : 'census');
    else if (!hasAgeData && (rankingTab === 'young' || rankingTab === 'elderly')) {
      setRankingTab(hasIncomeData ? 'income' : 'census');
    }
  }, [selectedParty, hasIncomeData, hasUnempData, hasSelfEmployedData, hasAgeData, rankingTab]);

  const rankingRows = useMemo(() => {
    const items = activeRecords.map((rec) => {
      const comp = 'cusec' in rec ? prevSectionsByCusec.get(rec.cusec) : prevMunicipalByCumun.get(rec.cumun);
      const sortedShares = PARTY_LIST.filter((p) => p !== 'OTROS')
        .map((p) => getPartySharePct(rec.votes, rec.valid_votes, p))
        .sort((a, b) => b - a);
      const winnerShare = getPartySharePct(rec.votes, rec.valid_votes, rec.winner);
      const marginPp = (sortedShares[0] ?? 0) - (sortedShares[1] ?? 0);
      const prevWinnerShare = comp ? getPartySharePct(comp.votes, comp.valid_votes, rec.winner) : winnerShare;
      const swingPp = winnerShare - prevWinnerShare;
      const flipped = Boolean(comp && comp.winner !== rec.winner);
      return { rec, comp, winnerShare, marginPp, swingPp, flipped };
    });

    if (rankingTab === 'party_top' && selectedParty !== 'ALL') {
      const pool = items.filter((i) => i.rec.census >= 100);
      const source = pool.length >= 10 ? pool : items;
      return source
        .sort(
          (a, b) =>
            getPartySharePct(b.rec.votes, b.rec.valid_votes, selectedParty) -
            getPartySharePct(a.rec.votes, a.rec.valid_votes, selectedParty),
        )
        .slice(0, 10);
    }
    if (rankingTab === 'census') {
      return items.sort((a, b) => b.rec.census - a.rec.census).slice(0, 10);
    }
    if (rankingTab === 'turnout_high') {
      return items
        .filter((i) => i.rec.census >= 500)
        .sort((a, b) => b.rec.turnout_pct - a.rec.turnout_pct)
        .slice(0, 10);
    }
    if (rankingTab === 'turnout_low') {
      return items
        .filter((i) => i.rec.census >= 500)
        .sort((a, b) => a.rec.turnout_pct - b.rec.turnout_pct)
        .slice(0, 10);
    }
    if (rankingTab === 'margin') {
      return items
        .filter((i) => i.rec.census >= 1000)
        .sort((a, b) => a.marginPp - b.marginPp)
        .slice(0, 10);
    }
    if (rankingTab === 'income') {
      return items
        .filter((i) => i.rec.ine.net_income_person != null)
        .sort((a, b) => (b.rec.ine.net_income_person ?? 0) - (a.rec.ine.net_income_person ?? 0))
        .slice(0, 10);
    }
    if (rankingTab === 'unemployed') {
      return items
        .filter((i) => i.rec.ine.pct_unemployed != null && i.rec.census >= 200)
        .sort((a, b) => (b.rec.ine.pct_unemployed ?? 0) - (a.rec.ine.pct_unemployed ?? 0))
        .slice(0, 10);
    }
    if (rankingTab === 'self_employed') {
      return items
        .filter((i) => i.rec.ine.pct_self_employed != null && i.rec.census >= 200)
        .sort((a, b) => (b.rec.ine.pct_self_employed ?? 0) - (a.rec.ine.pct_self_employed ?? 0))
        .slice(0, 10);
    }
    if (rankingTab === 'young') {
      return items
        .filter((i) => i.rec.ine.pct_age_18_29 != null)
        .sort((a, b) => (b.rec.ine.pct_age_18_29 ?? 0) - (a.rec.ine.pct_age_18_29 ?? 0))
        .slice(0, 10);
    }
    if (rankingTab === 'elderly') {
      return items
        .filter((i) => i.rec.ine.pct_age_65_plus != null)
        .sort((a, b) => (b.rec.ine.pct_age_65_plus ?? 0) - (a.rec.ine.pct_age_65_plus ?? 0))
        .slice(0, 10);
    }
    return items
      .sort((a, b) => {
        if (a.flipped !== b.flipped) return a.flipped ? -1 : 1;
        return Math.abs(b.swingPp) - Math.abs(a.swingPp);
      })
      .slice(0, 10);
  }, [activeRecords, prevSectionsByCusec, prevMunicipalByCumun, rankingTab, selectedParty]);

  const selectedComparison = useMemo(() => {
    if (!selectedRecord) return undefined;
    return 'cusec' in selectedRecord
      ? prevSectionsByCusec.get(selectedRecord.cusec)
      : prevMunicipalByCumun.get(selectedRecord.cumun);
  }, [selectedRecord, prevSectionsByCusec, prevMunicipalByCumun]);

  const activeScopeLabel = useMemo(() => {
    if (selectedProvince === 'ALL') {
      return `Toda España (${geoIndex.length || 52} provincias)`;
    }
    const provName = geoIndex.find((g) => g.prov_code === selectedProvince)?.province ?? selectedProvince;
    if (geoLevel === 'sections' && selectedMunicipality !== 'ALL') {
      const munName = provinceMunicipalities.find((m) => m.cumun === selectedMunicipality)?.municipality;
      if (munName) return `${munName} (${provName})`;
    }
    return provName;
  }, [selectedProvince, geoIndex, geoLevel, selectedMunicipality, provinceMunicipalities]);

  if (error) {
    return (
      <div role="alert" className="border-t-2 border-[#9F1239] border-b border-slate-300 bg-white p-6">
        <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#9F1239]">Error de datos</p>
        <p className="mt-1 font-serif text-xl font-bold text-slate-950">No se pudieron cargar los datos territoriales</p>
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

  const territorySelector = (
    <div className="flex flex-wrap items-center gap-2">
      <label
        id="tour-territorial-scope"
        className="inline-flex min-h-[38px] w-full items-center gap-1.5 border border-[#B91C1C] bg-[#FEF2F2] px-2.5 py-1 text-xs focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-[#B91C1C] sm:min-h-[34px] sm:w-auto"
      >
        <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-wide text-[#991B1B]">
          Territorio:
        </span>
        <select
          aria-label="Seleccionar provincia"
          value={selectedProvince}
          onChange={(e) => {
            setSelectedProvince(e.target.value);
            setSelectedMunicipality('ALL');
          }}
          className="min-w-0 flex-1 truncate bg-transparent font-bold text-slate-950 focus:outline-none sm:max-w-[190px] sm:flex-initial"
        >
          {!(sectionsPartitioned && geoLevel === 'sections') && (
            <option value="ALL">Toda España ({geoIndex.length || 52} prov.)</option>
          )}
          {geoIndex.map((prov) => (
            <option key={prov.prov_code} value={prov.prov_code}>
              {prov.province}
              {prov.sections_count > 0 ? ` (${prov.sections_count})` : ''}
            </option>
          ))}
        </select>
      </label>

      {geoLevel === 'sections' && selectedProvince !== 'ALL' && provinceMunicipalities.length > 1 && (
        <label className="inline-flex min-h-[38px] w-full items-center gap-1.5 border border-[#B91C1C]/60 bg-[#FEF2F2]/70 px-2.5 py-1 text-xs focus-within:border-[#B91C1C] sm:min-h-[34px] sm:w-auto">
          <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-wide text-[#991B1B]">
            Municipio:
          </span>
          <select
            aria-label="Filtrar secciones por municipio"
            value={selectedMunicipality}
            onChange={(e) => setSelectedMunicipality(e.target.value)}
            className="min-w-0 flex-1 truncate bg-transparent font-semibold text-slate-950 focus:outline-none sm:max-w-[175px] sm:flex-initial"
          >
            <option value="ALL">Toda la provincia</option>
            {provinceMunicipalities.slice(0, 100).map((mun) => (
              <option key={mun.cumun} value={mun.cumun}>
                {mun.municipality}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <OnboardingTour
        ready={!loadingData && !loadingSections && !sectionsBlockedByPhase && selectedParty === 'ALL' && activeRecords.length > 0}
        steps={TERRITORIAL_TOUR_STEPS}
        storageKey="observatorio_territorial_tour_seen_v1"
        badgeLabel="Guía de territorio"
      />
      {/* Cabecera compacta: título claro y contexto mínimo para dar protagonismo inmediato a la gráfica */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
            Vista 02 · Voto por situación e INE ({activeYear === '2026' ? '29N 2026' : '23J 2023'})
          </p>
          <h2 className="mt-0.5 font-serif text-xl font-bold leading-tight text-slate-950 sm:text-2xl">
            Geografía del voto y brecha socioeconómica por barrio
          </h2>
        </div>
        {!loadingData && !loadingSections && !sectionsBlockedByPhase && (
          <p className="font-mono text-[11px] text-slate-600 tabular-nums">
            {activeScopeLabel} · {summaryStats.count.toLocaleString('es-ES')}{' '}
            {geoLevel === 'sections' ? 'secciones' : 'municipios'}
          </p>
        )}
      </div>

      {/* 1. BLOQUE PRINCIPAL (PRIMERO EN PANTALLA): Gráfica global de todos los territorios y partido votado */}
      {sectionsBlockedByPhase ? (
        activeYear === '2026' ? (
          <PhaseUnavailableState
            title="Secciones censales del 29N 2026 pendientes de publicación"
            description="En Fase 1 (Noche electoral 29N) solo está disponible el escrutinio provisional por municipio. El desglose por mesa y sección censal (~36.500 secciones) se incorpora en Fase 2 al publicar el Ministerio del Interior los ficheros descargables de Infoelectoral."
            calendarNote="Entre 7 y 15 días tras la jornada electoral (escrutinio definitivo por mesas) y cruce inmediato con el Atlas de Renta (ADRH) y Censo Anual del INE."
            onSwitchTo2023={onSwitchTo2023}
            nextPhase={{ phase: 'post_infoelectoral', label: 'Fase 2 (Infoelectoral + INE)' }}
            onSimulateNextPhase={onPhaseModeChange}
            isDemoData={manifest.is_demo_data}
          />
        ) : (
          <section className="border-t-2 border-t-slate-950 border-b border-b-slate-300 bg-white px-5 py-7 sm:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
                Capa de secciones pendiente
              </p>
              <h3 className="mt-2 font-serif text-2xl font-bold leading-snug text-slate-950">
                Secciones censales (CUSEC) no disponibles todavía
              </h3>
              <button
                type="button"
                onClick={() => setGeoLevel('municipal')}
                className="mt-5 inline-flex min-h-[44px] items-center bg-slate-950 px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-white hover:bg-slate-800 active:bg-black"
              >
                Ver municipios oficiales del 23J
              </button>
            </div>
          </section>
        )
      ) : loadingData || loadingSections ? (
        <div role="status" aria-live="polite" className="border-t-2 border-slate-950 bg-white px-5 py-8">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">Cargando ámbito</p>
          <p className="mt-1.5 font-serif text-xl font-bold text-slate-950">
            Cargando resultados territoriales e indicadores INE de {activeScopeLabel}…
          </p>
        </div>
      ) : (
        <section aria-label="Gráfica principal de voto por territorio e indicador INE">
          {selectedParty === 'ALL' ? (
            <TerritorialDistributionChart
              geoLevel={geoLevel}
              records={activeRecords}
              xVariable={scatterX}
              onXVariableChange={setScatterX}
              onSelectParty={(p) => setSelectedParty(p)}
              onSelectRecord={setSelectedRecord}
              selectedRecord={selectedRecord}
              territoryControl={territorySelector}
            />
          ) : (
            <EcologicalScatter
              geoLevel={geoLevel}
              records={activeRecords}
              xVariable={scatterX}
              onXVariableChange={setScatterX}
              yMetric={scatterY}
              onYMetricChange={setScatterY}
              selectedParty={selectedParty}
              onSelectRecord={setSelectedRecord}
              selectedRecord={selectedRecord}
              territoryControl={territorySelector}
              onBackToAll={() => setSelectedParty('ALL')}
            />
          )}
        </section>
      )}

      {/* 2. SELECTORES SECUNDARIOS: discretos, en segundo plano bajo la gráfica y con tira horizontal en móvil */}
      <section
        aria-label="Controles del análisis territorial"
        className="space-y-2.5 border-y border-slate-200 bg-white/80 px-3 py-3 sm:px-4"
      >
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div
              className="grid w-full grid-cols-2 border border-slate-300 bg-white text-xs sm:inline-flex sm:w-auto"
              role="group"
              aria-label="Nivel geográfico"
            >
              <button
                type="button"
                aria-pressed={geoLevel === 'municipal'}
                onClick={() => {
                  setGeoLevel('municipal');
                  setSelectedRecord(null);
                }}
                className={`min-h-[38px] px-3 py-1 font-semibold transition-colors sm:min-h-[32px] ${
                  geoLevel === 'municipal'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
                }`}
              >
                Municipios
              </button>
              <button
                type="button"
                aria-pressed={geoLevel === 'sections'}
                onClick={() => {
                  setGeoLevel('sections');
                  setSelectedRecord(null);
                }}
                className={`min-h-[38px] border-l border-slate-300 px-3 py-1 font-semibold transition-colors sm:min-h-[32px] ${
                  geoLevel === 'sections'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100 active:bg-slate-200'
                }`}
              >
                Secciones Censales
              </button>
            </div>
          </div>

          <div className="relative w-full lg:w-60">
            <label htmlFor="territorial-search" className="sr-only">
              Buscar municipio o código CUSEC
            </label>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              id="territorial-search"
              name="territorialSearch"
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar municipio o CUSEC…"
              className="min-h-[38px] w-full border border-slate-300 bg-white py-1 pl-8 pr-3 text-xs text-slate-950 placeholder:text-slate-500 focus:border-slate-950 sm:min-h-[32px]"
            />
            {searchQuery.trim().length >= 2 && (
              searchResults.length > 0 ? (
                <ul className="absolute right-0 top-full z-[600] mt-1 w-full border border-slate-900 bg-white py-1 shadow-xl">
                  {searchResults.map((item) => {
                    const id = 'cusec' in item ? item.cusec : item.cumun;
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedProvince !== 'ALL' && selectedProvince !== item.prov_code) {
                              setSelectedProvince(item.prov_code);
                            }
                            if ('cusec' in item && selectedMunicipality !== 'ALL' && selectedMunicipality !== item.cumun) {
                              setSelectedMunicipality(item.cumun);
                            }
                            setSelectedRecord(item);
                            setSearchQuery('');
                          }}
                          className="flex min-h-[44px] w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-100 active:bg-slate-200"
                        >
                          <div>
                            <p className="font-semibold text-slate-950">{item.municipality}</p>
                            <p className="font-mono text-[11px] text-slate-600">
                              {id} · {item.province}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-slate-900">
                            <span
                              className="h-2.5 w-2.5"
                              style={{ backgroundColor: PARTIES[item.winner].color }}
                              aria-hidden="true"
                            />
                            {PARTIES[item.winner].shortName}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div
                  role="status"
                  className="absolute right-0 top-full z-[600] mt-1 w-full border border-slate-900 bg-white px-3 py-2.5 text-xs text-slate-700 shadow-xl"
                >
                  Sin coincidencias para «{searchQuery.trim()}» en {geoLevel === 'sections' ? 'secciones' : 'municipios'}.
                </div>
              )
            )}
          </div>
        </div>

        {/* Filtro de partido en una sola fila desplazable (nunca invade la pantalla verticalmente en móvil) */}
        {!sectionsBlockedByPhase && !loadingData && !loadingSections && summaryStats.sortedParties.length > 0 && (
          <div className="flex items-center gap-2 border-t border-slate-200 pt-2">
            <span className="shrink-0 font-mono text-[10px] uppercase text-slate-500">Partido:</span>
            <div
              className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5"
              role="group"
              aria-label="Elegir partido para analizar"
            >
              <button
                type="button"
                aria-pressed={selectedParty === 'ALL'}
                onClick={() => setSelectedParty('ALL')}
                className={`inline-flex min-h-[34px] shrink-0 items-center whitespace-nowrap border px-2.5 py-1 text-[11px] transition-colors sm:min-h-[28px] ${
                  selectedParty === 'ALL'
                    ? 'border-slate-900 bg-slate-900 font-semibold text-white'
                    : 'border-slate-300 bg-white font-medium text-slate-700 hover:border-slate-900 hover:text-slate-950'
                }`}
              >
                Todos los partidos
              </button>
              {summaryStats.sortedParties.map((item) => {
                const isSelected = item.party === selectedParty;
                return (
                  <button
                    key={item.party}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedParty(item.party);
                      if (scatterY === 'turnout') setScatterY('party');
                    }}
                    className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 whitespace-nowrap border px-2.5 py-1 text-[11px] transition-colors sm:min-h-[28px] ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900 font-semibold text-white'
                        : 'border-slate-300 bg-white font-medium text-slate-700 hover:border-slate-900 hover:text-slate-950'
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0"
                      style={{ backgroundColor: PARTIES[item.party].color }}
                      aria-hidden="true"
                    />
                    <span>{PARTIES[item.party].shortName}</span>
                    <span className={`font-mono text-[10px] tabular-nums ${isSelected ? 'text-slate-200' : 'text-slate-500'}`}>
                      {item.pct.toFixed(1)}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Ficha detallada inline del punto o municipio seleccionado (aparece al bajar, sin pop-up) */}
      <SectionDetailDrawer
        record={selectedRecord}
        comparisonRecord={selectedComparison}
        activeYear={activeYear}
        onClose={() => setSelectedRecord(null)}
      />

      {!sectionsBlockedByPhase && !loadingData && !loadingSections && (
        <>
          {/* 3. RESUMEN Y BRECHA POR CUARTILES (25% mayor renta vs 25% menor renta) */}
          <div className="grid gap-6 lg:grid-cols-12">
            <section aria-label="Resumen socioeconómico del ámbito" className="min-w-0 lg:col-span-5">
              {selectedParty === 'ALL' ? (
                <div className="grid grid-cols-2 gap-3 border border-slate-200 bg-white p-4">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Renta media / hogar</p>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-950 tabular-nums sm:text-xl">
                      {scopeAverages.avgHouseholdIncome != null
                        ? `${Math.round(scopeAverages.avgHouseholdIncome).toLocaleString('es-ES')} €`
                        : 'N/D'}
                    </p>
                    <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {scopeAverages.avgPersonIncome != null
                        ? `${Math.round(scopeAverages.avgPersonIncome).toLocaleString('es-ES')} € / pers.`
                        : 'INE ADRH'}
                    </p>
                  </div>

                  <div className="border-l border-slate-200 pl-3">
                    <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Participación</p>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-950 tabular-nums sm:text-xl">
                      {summaryStats.turnout.toFixed(1)}%
                    </p>
                    <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {summaryStats.validVotes.toLocaleString('es-ES')} votos
                    </p>
                  </div>

                  <div className="border-t border-slate-200 pt-3">
                    <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">25% menor renta</p>
                    {incomeGap?.lowLeader ? (
                      <>
                        <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-base font-bold text-slate-950 tabular-nums sm:text-lg">
                          <span
                            className="h-2.5 w-2.5 shrink-0"
                            style={{ backgroundColor: PARTIES[incomeGap.lowLeader.party].color }}
                            aria-hidden="true"
                          />
                          <span className="font-sans">{PARTIES[incomeGap.lowLeader.party].shortName}</span>
                          <span>{incomeGap.lowLeader.pct.toFixed(1)}%</span>
                        </p>
                        <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                          {Math.round(incomeGap.lowAvgIncome).toLocaleString('es-ES')} € / pers.
                        </p>
                      </>
                    ) : (
                      <p className="mt-1 font-mono text-lg font-bold text-slate-600">N/D</p>
                    )}
                  </div>

                  <div className="border-l border-t border-slate-200 pl-3 pt-3">
                    <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">25% mayor renta</p>
                    {incomeGap?.highLeader ? (
                      <>
                        <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-base font-bold text-slate-950 tabular-nums sm:text-lg">
                          <span
                            className="h-2.5 w-2.5 shrink-0"
                            style={{ backgroundColor: PARTIES[incomeGap.highLeader.party].color }}
                            aria-hidden="true"
                          />
                          <span className="font-sans">{PARTIES[incomeGap.highLeader.party].shortName}</span>
                          <span>{incomeGap.highLeader.pct.toFixed(1)}%</span>
                        </p>
                        <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                          {Math.round(incomeGap.highAvgIncome).toLocaleString('es-ES')} € / pers.
                        </p>
                      </>
                    ) : (
                      <p className="mt-1 font-mono text-lg font-bold text-slate-600">N/D</p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 border border-slate-200 bg-white p-4">
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                      Partido analizado · {activeScopeLabel}
                    </p>
                    <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <span className="inline-flex items-center gap-2 font-serif text-xl font-bold leading-none text-slate-950">
                        <span
                          className="h-3 w-3 shrink-0"
                          style={{ backgroundColor: PARTIES[selectedParty].color }}
                          aria-hidden="true"
                        />
                        {PARTIES[selectedParty].name}
                      </span>
                      <span className="font-mono text-xl font-bold text-slate-950 tabular-nums">
                        {selectedPartyStats.pct.toFixed(1)}%
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums">
                      {selectedPartyStats.votes.toLocaleString('es-ES')} votos · líder en{' '}
                      <strong className="text-slate-900">{selectedPartyStats.winsCount.toLocaleString('es-ES')}</strong>{' '}
                      de {summaryStats.count.toLocaleString('es-ES')}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Brecha renta</p>
                      {incomeGap ? (
                        <>
                          <p
                            className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                              incomeGap.selectedPartyGap.diffPp > 0.5
                                ? 'text-[#065F46]'
                                : incomeGap.selectedPartyGap.diffPp < -0.5
                                  ? 'text-[#9F1239]'
                                  : 'text-slate-700'
                            }`}
                          >
                            {incomeGap.selectedPartyGap.diffPp >= 0 ? '+' : ''}
                            {incomeGap.selectedPartyGap.diffPp.toFixed(1)} pp
                          </p>
                          <p className="text-[11px] text-slate-600">
                            {incomeGap.selectedPartyGap.highPct.toFixed(1)}% alta vs{' '}
                            {incomeGap.selectedPartyGap.lowPct.toFixed(1)}% baja
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 font-mono text-lg font-bold text-slate-600">N/D</p>
                      )}
                    </div>

                    <div className="border-l border-slate-200 pl-3">
                      <p className="font-mono text-[10px] uppercase tracking-wide text-slate-600">Mejor resultado</p>
                      {selectedPartyStats.bestRec ? (
                        <>
                          <p className="mt-1 font-mono text-lg font-bold text-slate-950 tabular-nums">
                            {selectedPartyStats.bestPct.toFixed(1)}%
                          </p>
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(selectedPartyStats.bestRec)}
                            className="mt-0.5 max-w-full truncate border-b border-slate-700 text-left text-[11px] font-semibold text-slate-900 hover:border-[#B91C1C] hover:text-[#B91C1C]"
                            title={`Abrir ficha de ${selectedPartyStats.bestRec.municipality}`}
                          >
                            {selectedPartyStats.bestRec.municipality}
                            {'cusec' in selectedPartyStats.bestRec
                              ? ` (${selectedPartyStats.bestRec.cusec.slice(-5)})`
                              : ''}
                          </button>
                        </>
                      ) : (
                        <p className="mt-1 font-mono text-lg font-bold text-slate-600">N/D</p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>

            <aside aria-label="Brecha de voto por nivel de renta territorial" className="min-w-0 lg:col-span-7">
              {incomeGap ? (
                <div className="border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2.5">
                    <h3 className="font-serif text-base font-bold text-slate-950">
                      Brecha por renta (25% mayor vs 25% menor)
                    </h3>
                    <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                      {Math.round(incomeGap.lowAvgIncome).toLocaleString('es-ES')} € vs{' '}
                      {Math.round(incomeGap.highAvgIncome).toLocaleString('es-ES')} €
                    </span>
                  </div>

                  <table className="mt-2 w-full text-left text-xs">
                    <thead className="border-b border-slate-900 font-mono text-[10px] uppercase tracking-wide text-slate-700">
                      <tr>
                        <th className="py-2 font-semibold">Partido</th>
                        <th className="py-2 text-right font-semibold">Menor renta</th>
                        <th className="py-2 text-right font-semibold">Mayor renta</th>
                        <th className="py-2 text-right font-semibold">Brecha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                      {incomeGap.parties.map((row) => {
                        const isSelected = row.party === selectedParty;
                        return (
                          <tr
                            key={row.party}
                            className={`transition-colors ${isSelected ? 'bg-[#F8FAFC]' : 'hover:bg-[#F8FAFC]'}`}
                          >
                            <td className="py-2 font-sans">
                              <button
                                type="button"
                                onClick={() => setSelectedParty(row.party)}
                                className={`inline-flex items-center gap-2 text-left hover:text-[#B91C1C] ${
                                  isSelected ? 'font-bold text-[#B91C1C]' : 'font-semibold text-slate-950'
                                }`}
                              >
                                <span
                                  className="h-2.5 w-2.5 shrink-0"
                                  style={{ backgroundColor: PARTIES[row.party].color }}
                                  aria-hidden="true"
                                />
                                {PARTIES[row.party].shortName}
                              </button>
                            </td>
                            <td className="py-2 text-right text-slate-700">{row.lowPct.toFixed(1)}%</td>
                            <td className="py-2 text-right font-semibold text-slate-950">{row.highPct.toFixed(1)}%</td>
                            <td
                              className={`py-2 text-right font-bold ${
                                row.diffPp > 0.5
                                  ? 'text-[#065F46]'
                                  : row.diffPp < -0.5
                                    ? 'text-[#9F1239]'
                                    : 'text-slate-600'
                              }`}
                            >
                              {row.diffPp >= 0 ? '+' : ''}
                              {row.diffPp.toFixed(1)} pp
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="border border-slate-200 bg-white px-5 py-8 text-center text-xs text-slate-600">
                  Se necesitan al menos 4 unidades con dato de renta INE en este ámbito para calcular la brecha entre
                  cuartiles.
                </div>
              )}
            </aside>
          </div>

          {/* 4. TABLA DE RANKINGS TOP 10 */}
          <section className="border-t border-slate-300 pt-5">
            <div className="flex flex-col gap-2.5 pb-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="font-serif text-lg font-bold text-slate-950">
                  Top 10 territorios ({activeScopeLabel})
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Pulsa sobre cualquier territorio para abrir su ficha completa.
                </p>
              </div>
              <div
                className="flex flex-nowrap gap-4 overflow-x-auto border-b border-slate-300 text-xs sm:flex-wrap"
                role="tablist"
                aria-label="Criterio de ranking territorial"
              >
                {([
                  ...(selectedParty !== 'ALL'
                    ? [{ id: 'party_top' as RankingTab, label: `Mejor ${PARTIES[selectedParty].shortName}` }]
                    : []),
                  ...(hasIncomeData ? [{ id: 'income' as RankingTab, label: 'Mayor renta' }] : []),
                  ...(hasUnempData ? [{ id: 'unemployed' as RankingTab, label: 'Mayor paro' }] : []),
                  ...(hasSelfEmployedData ? [{ id: 'self_employed' as RankingTab, label: 'Más autónomos' }] : []),
                  ...(hasAgeData
                    ? [
                        { id: 'young' as RankingTab, label: 'Más jóvenes (18-29)' },
                        { id: 'elderly' as RankingTab, label: 'Más envejecidas (65+)' },
                      ]
                    : [{ id: 'margin' as RankingTab, label: 'Más ajustados' }]),
                  ...(hasComparisonData ? [{ id: 'flips' as RankingTab, label: 'Mayores vuelcos vs 23J' }] : []),
                ]).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={rankingTab === tab.id}
                    onClick={() => setRankingTab(tab.id)}
                    className={`-mb-px min-h-[40px] shrink-0 whitespace-nowrap border-b-2 pb-1.5 font-semibold transition-colors sm:min-h-[34px] ${
                      rankingTab === tab.id
                        ? 'border-[#B91C1C] text-slate-950'
                        : 'border-transparent text-slate-600 hover:border-slate-400 hover:text-slate-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {rankingRows.length === 0 ? (
              <div className="border-y border-slate-300 bg-white px-5 py-8 text-center text-xs text-slate-600">
                No hay territorios con datos suficientes para este criterio en el ámbito seleccionado.
              </div>
            ) : (
              <div className="overflow-x-auto border-y border-slate-300 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-900 bg-[#F8FAFC] font-mono text-[10px] uppercase tracking-wide text-slate-700 sm:text-[11px]">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold sm:px-3.5">#</th>
                      <th className="px-2.5 py-2 font-semibold sm:px-3.5">Territorio</th>
                      <th className="hidden px-3.5 py-2 font-semibold md:table-cell">Código INE</th>
                      <th className="px-2.5 py-2 font-semibold sm:px-3.5">
                        {rankingTab === 'party_top' && selectedParty !== 'ALL'
                          ? `% ${PARTIES[selectedParty].shortName}`
                          : rankingTab === 'income'
                            ? 'Renta / pers.'
                            : rankingTab === 'unemployed'
                              ? 'Paro (INE)'
                              : rankingTab === 'self_employed'
                                ? 'Autónomos'
                                : rankingTab === 'young'
                                  ? '% 18-29'
                                  : rankingTab === 'elderly'
                                    ? '% 65+'
                                    : rankingTab === 'census'
                                      ? 'Censo'
                                      : rankingTab === 'margin'
                                        ? 'Margen'
                                        : rankingTab === 'turnout_high' || rankingTab === 'turnout_low'
                                          ? 'Votos'
                                          : 'Cambio'}
                      </th>
                      <th className="px-2.5 py-2 font-semibold sm:px-3.5">Ganador</th>
                      <th className="hidden px-3.5 py-2 text-right font-semibold sm:table-cell">Part.</th>
                      <th className="px-2.5 py-2 text-right font-semibold sm:px-3.5">Ficha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {rankingRows.map(({ rec, comp, winnerShare, marginPp, swingPp, flipped }, index) => {
                      const id = 'cusec' in rec ? rec.cusec : rec.cumun;
                      return (
                        <tr key={id} className="transition-colors hover:bg-[#F8FAFC]">
                          <td className="px-2.5 py-2 font-mono text-slate-600 tabular-nums sm:px-3.5">{index + 1}</td>
                          <td className="px-2.5 py-2 sm:px-3.5">
                            <button
                              type="button"
                              onClick={() => setSelectedRecord(rec)}
                              className="text-left font-semibold text-slate-950 underline-offset-2 hover:text-[#B91C1C] hover:underline"
                            >
                              {rec.municipality}
                            </button>{' '}
                            <span className="hidden text-slate-600 sm:inline">· {rec.province}</span>
                          </td>
                          <td className="hidden px-3.5 py-2 font-mono text-[11px] text-slate-600 md:table-cell">{id}</td>
                          <td className="px-2.5 py-2 font-mono font-semibold text-slate-950 tabular-nums sm:px-3.5">
                            {rankingTab === 'party_top' &&
                              selectedParty !== 'ALL' &&
                              `${getPartySharePct(rec.votes, rec.valid_votes, selectedParty).toFixed(1)}%`}
                            {rankingTab === 'census' && rec.census.toLocaleString('es-ES')}
                            {(rankingTab === 'turnout_high' || rankingTab === 'turnout_low') &&
                              rec.valid_votes.toLocaleString('es-ES')}
                            {rankingTab === 'margin' && `+${marginPp.toFixed(1)} pp`}
                            {rankingTab === 'income' && INE_VARIABLES.net_income_person.format(rec.ine.net_income_person)}
                            {rankingTab === 'unemployed' && INE_VARIABLES.pct_unemployed.format(rec.ine.pct_unemployed)}
                            {rankingTab === 'self_employed' &&
                              INE_VARIABLES.pct_self_employed.format(rec.ine.pct_self_employed)}
                            {rankingTab === 'young' && INE_VARIABLES.pct_age_18_29.format(rec.ine.pct_age_18_29)}
                            {rankingTab === 'elderly' && INE_VARIABLES.pct_age_65_plus.format(rec.ine.pct_age_65_plus)}
                            {rankingTab === 'flips' && (
                              <span className={flipped ? 'text-[#B91C1C]' : 'text-slate-700'}>
                                {flipped && comp
                                  ? `${PARTIES[comp.winner].shortName} → ${PARTIES[rec.winner].shortName}`
                                  : `${swingPp >= 0 ? '+' : ''}${swingPp.toFixed(1)} pp`}
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-2 font-mono tabular-nums sm:px-3.5">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-950">
                              <span
                                className="h-3 w-1.5 shrink-0"
                                style={{ backgroundColor: PARTIES[rec.winner].color }}
                                aria-hidden="true"
                              />
                              {PARTIES[rec.winner].shortName} {winnerShare.toFixed(1)}%
                            </span>
                          </td>
                          <td className="hidden px-3.5 py-2 text-right font-mono text-slate-800 tabular-nums sm:table-cell">
                            {rec.turnout_pct.toFixed(1)}%
                          </td>
                          <td className="px-2.5 py-2 text-right sm:px-3.5">
                            <button
                              type="button"
                              onClick={() => setSelectedRecord(rec)}
                              aria-label={`Abrir ficha de ${rec.municipality} (${id})`}
                              className="inline-flex min-h-[36px] items-center border-b border-slate-900 py-0.5 text-[11px] font-semibold text-slate-950 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-[28px]"
                            >
                              Ver
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* 5. DISCLAIMER METODOLÓGICO SIEMPRE AL FINAL */}
      <MethodologicalBanner variant="ecological" onOpenDemographic={onOpenDemographic} />
    </div>
  );
}
