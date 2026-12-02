import { CIS_PARTY_LIST, PARTY_LIST } from '../constants/parties';
import type {
  BreakdownCategoryResult,
  CisAnalysisResult,
  CisDimensionKey,
  CisDimensionOption,
  CisFilters,
  CisPartyCode,
  CisRecord,
  CisVoteEstimate,
  DHondtResult,
  GuardrailStatus,
  NonVoteScenario,
  PartyCode,
  ProvinceRecord,
  TransferMatrixRow,
  WeightedRegressionPoint,
  WeightedRegressionResult,
  WeightMode,
} from '../types/electoral';

const Z_95 = 1.96;

/**
 * Clasifica el tamaño muestral sin ponderar (n) según los umbrales de rigor muestral:
 * - n >= 100: 'reliable' (Verde)
 * - 50 <= n < 100: 'caution' (Ámbar)
 * - n < 50: 'insufficient' (Rojo: bloqueo por defecto)
 */
export function getGuardrailStatus(n: number): GuardrailStatus {
  if (n >= 100) return 'reliable';
  if (n >= 50) return 'caution';
  return 'insufficient';
}

/**
 * Tamaño muestral efectivo de Kish:
 * n_eff = (sum(w_i))^2 / sum(w_i^2)
 */
export function computeKishNeff(weights: readonly number[]): number {
  if (weights.length === 0) return 0;
  let sumW = 0;
  let sumW2 = 0;
  for (let i = 0; i < weights.length; i += 1) {
    const w = weights[i];
    if (w > 0 && Number.isFinite(w)) {
      sumW += w;
      sumW2 += w * w;
    }
  }
  if (sumW <= 0 || sumW2 <= 0) return 0;
  return (sumW * sumW) / sumW2;
}

/**
 * Margen de error al 95% de confianza (proporción en [0, 1]):
 * ME_95 = 1.96 * sqrt(p * (1 - p) / n_eff)
 */
export function computeMarginOfError95(p: number, nEff: number): number {
  if (nEff <= 0 || !Number.isFinite(nEff)) return 0;
  const clampedP = Math.max(0, Math.min(1, p));
  return Z_95 * Math.sqrt((clampedP * (1 - clampedP)) / nEff);
}

/**
 * Intervalo de confianza al 95% acotado estrictamente a [0, 1].
 */
export function computeConfidenceInterval95(p: number, nEff: number): [number, number] {
  const clampedP = Math.max(0, Math.min(1, p));
  const me = computeMarginOfError95(clampedP, nEff);
  return [Math.max(0, clampedP - me), Math.min(1, clampedP + me)];
}

/**
 * Filtra microdatos CIS aplicando todos los filtros demográficos activos.
 */
export function filterCisRecords(
  records: readonly CisRecord[],
  filters: CisFilters,
  omitDimension?: CisDimensionKey,
): CisRecord[] {
  const activeEntries = (Object.entries(filters) as Array<[CisDimensionKey, string | undefined]>).filter(
    ([key, val]) => Boolean(val) && key !== omitDimension,
  );
  if (activeEntries.length === 0) {
    return records.slice();
  }
  return records.filter((rec) => activeEntries.every(([key, val]) => rec[key] === val));
}

/**
 * Calcula distribución ponderada de voto, n, n_eff de Kish, ME_95% e IC 95% para una submuestra CIS.
 */
export function analyzeCisSample(
  records: readonly CisRecord[],
  filters: CisFilters,
  weightMode: WeightMode,
  includeAbstention = true,
): CisAnalysisResult {
  const filtered = filterCisRecords(records, filters);
  const sample = includeAbstention ? filtered : filtered.filter((r) => r.v !== 'ABST');
  const n = sample.length;
  const status = getGuardrailStatus(n);

  if (n === 0) {
    return {
      n: 0,
      nEff: 0,
      maxMe95Pct: 0,
      status: 'insufficient',
      totalWeight: 0,
      estimates: [],
    };
  }

  const weights = new Array<number>(n);
  const partyWeighted: Record<string, number> = {};
  const partyCounts: Record<string, number> = {};
  let totalWeight = 0;

  for (let i = 0; i < n; i += 1) {
    const rec = sample[i];
    const w = weightMode === 'rw' ? rec.rw : rec.w;
    weights[i] = w;
    totalWeight += w;
    partyWeighted[rec.v] = (partyWeighted[rec.v] ?? 0) + w;
    partyCounts[rec.v] = (partyCounts[rec.v] ?? 0) + 1;
  }

  const nEff = computeKishNeff(weights);
  const maxMe95Pct = computeMarginOfError95(0.5, nEff) * 100;

  const allowedParties: readonly CisPartyCode[] = includeAbstention ? CIS_PARTY_LIST : PARTY_LIST;
  const estimates: CisVoteEstimate[] = allowedParties
    .map((party) => {
      const wSum = partyWeighted[party] ?? 0;
      const count = partyCounts[party] ?? 0;
      const proportion = totalWeight > 0 ? wSum / totalWeight : 0;
      const me95 = computeMarginOfError95(proportion, nEff);
      const [ciLow, ciHigh] = computeConfidenceInterval95(proportion, nEff);
      return {
        party,
        proportion,
        pct: proportion * 100,
        me95,
        me95Pct: me95 * 100,
        ciLowPct: ciLow * 100,
        ciHighPct: ciHigh * 100,
        unweightedCount: count,
        weightedSum: wSum,
      };
    })
    .filter((est) => est.unweightedCount > 0)
    .sort((a, b) => {
      if (a.party === 'ABST') return 1;
      if (b.party === 'ABST') return -1;
      return b.proportion - a.proportion;
    });

  return {
    n,
    nEff,
    maxMe95Pct,
    status,
    totalWeight,
    estimates,
  };
}

/**
 * Calcula barras apiladas al 100% por cada categoría de una dimensión demográfica,
 * evaluando los guardrails muestrales (n, n_eff, semáforo) individualmente por categoría.
 */
export function computeCisBreakdown(
  records: readonly CisRecord[],
  filters: CisFilters,
  dimension: CisDimensionKey,
  options: readonly CisDimensionOption[],
  weightMode: WeightMode,
  includeAbstention = true,
): BreakdownCategoryResult[] {
  const baseSample = filterCisRecords(records, filters, dimension);

  return options.map((opt) => {
    const bucket = baseSample.filter(
      (r) => r[dimension] === opt.value && (includeAbstention || r.v !== 'ABST'),
    );
    const n = bucket.length;
    const weights = bucket.map((r) => (weightMode === 'rw' ? r.rw : r.w));
    const totalW = weights.reduce((acc, v) => acc + v, 0);
    const nEff = computeKishNeff(weights);
    const maxMe95Pct = computeMarginOfError95(0.5, nEff) * 100;

    const shares = {} as Record<CisPartyCode, number>;
    for (const party of CIS_PARTY_LIST) {
      shares[party] = 0;
    }
    if (totalW > 0) {
      for (let i = 0; i < bucket.length; i += 1) {
        const p = bucket[i].v;
        shares[p] += (weights[i] / totalW) * 100;
      }
    }

    return {
      value: opt.value,
      label: opt.label,
      n,
      nEff,
      maxMe95Pct,
      status: getGuardrailStatus(n),
      shares,
    };
  });
}

/**
 * Matriz de transferencia de voto (pv -> v) con % por fila sumando 100% y
 * verificación de base muestral por fila.
 */
export function computeTransferMatrix(
  records: readonly CisRecord[],
  filters: CisFilters,
  weightMode: WeightMode,
  parties: readonly CisPartyCode[] = CIS_PARTY_LIST,
): TransferMatrixRow[] {
  const filtered = filterCisRecords(records, filters);
  const rows: TransferMatrixRow[] = [];

  for (const fromParty of parties) {
    const rowRecords = filtered.filter((r) => r.pv === fromParty);
    const n = rowRecords.length;
    if (n === 0) continue;

    const weights = rowRecords.map((r) => (weightMode === 'rw' ? r.rw : r.w));
    const totalW = weights.reduce((acc, val) => acc + val, 0);
    const nEff = computeKishNeff(weights);

    const cells = {} as Record<CisPartyCode, number>;
    for (const toParty of parties) {
      cells[toParty] = 0;
    }
    if (totalW > 0) {
      for (let i = 0; i < rowRecords.length; i += 1) {
        const dest = rowRecords[i].v;
        if (dest in cells) {
          cells[dest] += (weights[i] / totalW) * 100;
        }
      }
    }

    rows.push({
      fromParty,
      n,
      nEff,
      status: getGuardrailStatus(n),
      fidelityPct: cells[fromParty] ?? 0,
      cells,
    });
  }

  return rows;
}

/**
 * Regresión lineal ponderada por censo electoral (Vista A: scatter ecológico).
 * Calcula pendiente beta_1, intercepto beta_0 y coeficiente de determinación ponderado R^2.
 */
export function computeWeightedRegression(
  points: readonly WeightedRegressionPoint[],
): WeightedRegressionResult | null {
  const valid = points.filter(
    (pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.weight) && pt.weight > 0,
  );
  if (valid.length < 2) return null;

  let sumW = 0;
  let sumWX = 0;
  let sumWY = 0;
  let minX = Infinity;
  let maxX = -Infinity;

  for (const pt of valid) {
    sumW += pt.weight;
    sumWX += pt.weight * pt.x;
    sumWY += pt.weight * pt.y;
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
  }

  if (sumW <= 0) return null;
  const meanX = sumWX / sumW;
  const meanY = sumWY / sumW;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;

  for (const pt of valid) {
    const dx = pt.x - meanX;
    const dy = pt.y - meanY;
    sxx += pt.weight * dx * dx;
    syy += pt.weight * dy * dy;
    sxy += pt.weight * dx * dy;
  }

  if (sxx <= 1e-12) {
    return {
      slope: 0,
      intercept: meanY,
      rSquared: 0,
      r: 0,
      meanX,
      meanY,
      minX,
      maxX,
      lineStart: { x: minX, y: meanY },
      lineEnd: { x: maxX, y: meanY },
      count: valid.length,
    };
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;

  let ssRes = 0;
  for (const pt of valid) {
    const pred = intercept + slope * pt.x;
    const err = pt.y - pred;
    ssRes += pt.weight * err * err;
  }

  const rawR2 = syy > 1e-12 ? 1 - ssRes / syy : 0;
  const rSquared = Math.max(0, Math.min(1, rawR2));
  const r = syy > 1e-12 ? Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))) : 0;

  return {
    slope,
    intercept,
    rSquared,
    r,
    meanX,
    meanY,
    minX,
    maxX,
    lineStart: { x: minX, y: intercept + slope * minX },
    lineEnd: { x: maxX, y: intercept + slope * maxX },
    count: valid.length,
  };
}

/**
 * Porcentaje de voto de un partido sobre votos válidos.
 */
export function getPartySharePct(
  votes: Partial<Record<PartyCode, number>>,
  validVotes: number,
  party: PartyCode,
): number {
  if (validVotes <= 0) return 0;
  return ((votes[party] ?? 0) / validVotes) * 100;
}

/**
 * Cambio en puntos porcentuales (pp) entre 2026 y 2023 para un partido concreto.
 */
export function getShareDeltaPp(
  current: { votes: Partial<Record<PartyCode, number>>; valid_votes: number } | undefined,
  previous: { votes: Partial<Record<PartyCode, number>>; valid_votes: number } | undefined,
  party: PartyCode,
): number | null {
  if (!current || !previous) return null;
  return (
    getPartySharePct(current.votes, current.valid_votes, party) -
    getPartySharePct(previous.votes, previous.valid_votes, party)
  );
}

/**
 * Devuelve la candidatura (excluyendo el cajón OTROS y marcas ausentes en una de las dos convocatorias)
 * que registró la mayor subida en puntos porcentuales entre la convocatoria anterior y la actual.
 */
export function getTopDeltaParty(
  current: { votes: Partial<Record<PartyCode, number>>; valid_votes: number } | undefined,
  previous: { votes: Partial<Record<PartyCode, number>>; valid_votes: number } | undefined,
): { party: PartyCode; deltaPp: number } | null {
  if (!current || !previous || current.valid_votes <= 0 || previous.valid_votes <= 0) return null;

  let best: { party: PartyCode; deltaPp: number } | null = null;
  for (const party of PARTY_LIST) {
    if (party === 'OTROS') continue;
    const currVotes = current.votes[party] ?? 0;
    const prevVotes = previous.votes[party] ?? 0;
    if (currVotes <= 0 || prevVotes <= 0) continue;
    const deltaPp =
      getPartySharePct(current.votes, current.valid_votes, party) -
      getPartySharePct(previous.votes, previous.valid_votes, party);
    if (best === null || deltaPp > best.deltaPp) {
      best = { party, deltaPp };
    }
  }
  return best;
}

/**
 * Reparto provincial de escaños por fórmula D'Hondt con barrera legal del 3% sobre voto válido (LOREG).
 * También calcula cuántos votos adicionales habría necesitado el siguiente partido para disputar el último escaño.
 */
export function computeDHondtSeats(
  votes: Partial<Record<PartyCode, number>>,
  validVotes: number,
  totalSeats: number,
  thresholdPct = 3,
): DHondtResult {
  const seatsByParty: Partial<Record<PartyCode, number>> = {};
  if (totalSeats <= 0 || validVotes <= 0) {
    return { seatsByParty, lastSeatParty: null, runnerUpParty: null, votesToFlipLastSeat: null };
  }

  const minVotes = (validVotes * thresholdPct) / 100;
  // OTROS agrupa múltiples candidaturas pequeñas sin lista común, por lo que no compite como partido único en D'Hondt.
  const eligible = PARTY_LIST.filter((p) => p !== 'OTROS' && (votes[p] ?? 0) >= minVotes && (votes[p] ?? 0) > 0);
  if (eligible.length === 0) {
    return { seatsByParty, lastSeatParty: null, runnerUpParty: null, votesToFlipLastSeat: null };
  }

  const quotients: Array<{ party: PartyCode; value: number; divisor: number; rawVotes: number }> = [];
  for (const party of eligible) {
    const rawVotes = votes[party] ?? 0;
    for (let d = 1; d <= totalSeats; d += 1) {
      quotients.push({ party, value: rawVotes / d, divisor: d, rawVotes });
    }
  }

  quotients.sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    return b.rawVotes - a.rawVotes;
  });

  const awarded = quotients.slice(0, totalSeats);
  for (const q of awarded) {
    seatsByParty[q.party] = (seatsByParty[q.party] ?? 0) + 1;
  }

  const lastWon = awarded[awarded.length - 1] ?? null;
  const nextContender = quotients.slice(totalSeats).find((q) => !lastWon || q.party !== lastWon.party) ?? null;

  let votesToFlipLastSeat: number | null = null;
  if (lastWon && nextContender) {
    const neededTotal = Math.floor(lastWon.value * nextContender.divisor) + 1;
    votesToFlipLastSeat = Math.max(1, neededTotal - nextContender.rawVotes);
  }

  return {
    seatsByParty,
    lastSeatParty: lastWon?.party ?? null,
    runnerUpParty: nextContender?.party ?? null,
    votesToFlipLastSeat,
  };
}

export interface ProvinceNonVoteSimulation {
  provCode: string;
  province: string;
  ccaa: string;
  totalSeats: number;
  census: number;
  validVotes: number;
  blankVotes: number;
  nullVotes: number;
  abstentionVotes: number;
  abstentionPct: number;
  blankPct: number;
  virtualVotes: number;
  virtualSharePct: number;
  virtualSeats: number;
  /** Votos adicionales que necesitaría la opción simulada para conseguir al menos 1 escaño (cuando virtualSeats === 0). */
  votesNeededForFirstSeat: number | null;
  seatLossesByParty: Partial<Record<PartyCode, number>>;
}

export interface NationalNonVoteSimulation {
  scenario: NonVoteScenario;
  totalSeats: number;
  virtualVotes: number;
  virtualSharePct: number;
  virtualSeats: number;
  provincesWithVirtualSeat: number;
  rankPosition: number;
  partyImpacts: Array<{
    party: PartyCode;
    realSeats: number;
    simulatedSeats: number;
    deltaSeats: number;
  }>;
  closestProvinceForFirstSeat: {
    province: string;
    votesNeeded: number;
    virtualSharePct: number;
  } | null;
  provinces: ProvinceNonVoteSimulation[];
}

/**
 * Simula el reparto D'Hondt (barrera legal del 3% por circunscripción) si la abstención,
 * el voto en blanco o la suma de ambos compitieran como candidatura por escaños vacíos.
 */
export function simulateNonVoteDHondt(
  provinces: readonly ProvinceRecord[],
  scenario: NonVoteScenario,
  thresholdPct = 3,
): NationalNonVoteSimulation {
  const realSeatsTotal: Partial<Record<PartyCode, number>> = {};
  const simSeatsTotal: Partial<Record<PartyCode, number>> = {};
  let totalSeats = 0;
  let totalVirtualVotes = 0;
  let totalDenom = 0;
  let virtualSeatsTotal = 0;
  let provincesWithVirtualSeat = 0;
  let closestProvinceForFirstSeat: NationalNonVoteSimulation['closestProvinceForFirstSeat'] = null;
  const provResults: ProvinceNonVoteSimulation[] = [];

  for (const prov of provinces) {
    const valid = prov.valid_votes;
    const blank = prov.blank_votes ?? 0;
    const nulls = prov.null_votes ?? 0;
    const abst = Math.max(0, prov.census - valid - nulls);
    const abstPct = prov.census > 0 ? (abst / prov.census) * 100 : 0;
    const blankPct = valid > 0 ? (blank / valid) * 100 : 0;

    const virtualVotes = scenario === 'abstention' ? abst : scenario === 'blank' ? blank : abst + blank;
    const denom = scenario === 'blank' ? valid : valid + abst;
    const virtualSharePct = denom > 0 ? (virtualVotes / denom) * 100 : 0;

    totalSeats += prov.seats;
    totalVirtualVotes += virtualVotes;
    totalDenom += denom;

    const realProvSeats: Partial<Record<PartyCode, number>> =
      prov.official_seats_by_party ?? computeDHondtSeats(prov.votes, valid, prov.seats, thresholdPct).seatsByParty;
    for (const p of PARTY_LIST) {
      const s = realProvSeats[p] ?? 0;
      if (s > 0) realSeatsTotal[p] = (realSeatsTotal[p] ?? 0) + s;
    }

    const minVotes = (denom * thresholdPct) / 100;
    const eligible: Array<{ key: PartyCode | 'VIRTUAL'; votes: number }> = [];
    for (const p of PARTY_LIST) {
      if (p === 'OTROS') continue;
      const v = prov.votes[p] ?? 0;
      if (v > 0 && v >= minVotes) {
        eligible.push({ key: p, votes: v });
      }
    }
    if (virtualVotes > 0 && virtualVotes >= minVotes) {
      eligible.push({ key: 'VIRTUAL', votes: virtualVotes });
    }

    const quotients: Array<{ key: PartyCode | 'VIRTUAL'; value: number; rawVotes: number }> = [];
    for (const item of eligible) {
      for (let d = 1; d <= prov.seats; d += 1) {
        quotients.push({ key: item.key, value: item.votes / d, rawVotes: item.votes });
      }
    }
    quotients.sort((a, b) => (b.value !== a.value ? b.value - a.value : b.rawVotes - a.rawVotes));

    const awarded = quotients.slice(0, prov.seats);
    const simProvSeats: Partial<Record<PartyCode, number>> = {};
    let provVirtualSeats = 0;

    for (const q of awarded) {
      if (q.key === 'VIRTUAL') {
        provVirtualSeats += 1;
      } else {
        simProvSeats[q.key] = (simProvSeats[q.key] ?? 0) + 1;
        simSeatsTotal[q.key] = (simSeatsTotal[q.key] ?? 0) + 1;
      }
    }

    if (provVirtualSeats > 0) {
      virtualSeatsTotal += provVirtualSeats;
      provincesWithVirtualSeat += 1;
    }

    let votesNeededForFirstSeat: number | null = null;
    if (provVirtualSeats === 0 && awarded.length > 0) {
      const cutoffQuotient = awarded[awarded.length - 1].value;
      const neededByQuotient = Math.floor(cutoffQuotient) + 1;
      const neededByThreshold = Math.ceil(minVotes);
      const targetVotes = Math.max(neededByQuotient, neededByThreshold);
      votesNeededForFirstSeat = Math.max(1, targetVotes - virtualVotes);
      if (
        closestProvinceForFirstSeat === null ||
        votesNeededForFirstSeat < closestProvinceForFirstSeat.votesNeeded
      ) {
        closestProvinceForFirstSeat = {
          province: prov.province,
          votesNeeded: votesNeededForFirstSeat,
          virtualSharePct,
        };
      }
    }

    const seatLossesByParty: Partial<Record<PartyCode, number>> = {};
    for (const p of PARTY_LIST) {
      const diff = (simProvSeats[p] ?? 0) - (realProvSeats[p] ?? 0);
      if (diff !== 0) seatLossesByParty[p] = diff;
    }

    provResults.push({
      provCode: prov.prov_code,
      province: prov.province,
      ccaa: prov.ccaa,
      totalSeats: prov.seats,
      census: prov.census,
      validVotes: valid,
      blankVotes: blank,
      nullVotes: nulls,
      abstentionVotes: abst,
      abstentionPct: abstPct,
      blankPct,
      virtualVotes,
      virtualSharePct,
      virtualSeats: provVirtualSeats,
      votesNeededForFirstSeat,
      seatLossesByParty,
    });
  }

  const partyImpacts = PARTY_LIST.filter((p) => (realSeatsTotal[p] ?? 0) > 0 || (simSeatsTotal[p] ?? 0) > 0)
    .map((party) => {
      const realSeats = realSeatsTotal[party] ?? 0;
      const simulatedSeats = simSeatsTotal[party] ?? 0;
      return {
        party,
        realSeats,
        simulatedSeats,
        deltaSeats: simulatedSeats - realSeats,
      };
    })
    .sort((a, b) => b.realSeats - a.realSeats || a.deltaSeats - b.deltaSeats);

  const partiesAhead = partyImpacts.filter((item) => item.simulatedSeats > virtualSeatsTotal).length;

  return {
    scenario,
    totalSeats,
    virtualVotes: totalVirtualVotes,
    virtualSharePct: totalDenom > 0 ? (totalVirtualVotes / totalDenom) * 100 : 0,
    virtualSeats: virtualSeatsTotal,
    provincesWithVirtualSeat,
    rankPosition: virtualSeatsTotal > 0 ? partiesAhead + 1 : partyImpacts.length + 1,
    partyImpacts,
    closestProvinceForFirstSeat,
    provinces: provResults,
  };
}
