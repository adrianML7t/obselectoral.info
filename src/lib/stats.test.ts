import { describe, expect, it } from 'vitest';
import type { CisRecord, ProvinceRecord } from '../types/electoral';
import {
  analyzeCisSample,
  computeCisBreakdown,
  computeConfidenceInterval95,
  computeDHondtSeats,
  computeKishNeff,
  computeMarginOfError95,
  computeTransferMatrix,
  computeWeightedRegression,
  getGuardrailStatus,
  getTopDeltaParty,
  simulateNonVoteDHondt,
} from './stats';

function makeSample(count: number, overrides: Partial<CisRecord> = {}): CisRecord[] {
  return Array.from({ length: count }, (_, idx) => ({
    w: idx % 2 === 0 ? 0.8 : 1.2,
    rw: idx % 2 === 0 ? 0.6 : 1.4,
    sex: idx % 2 === 0 ? 'F' : 'M',
    age: idx % 3 === 0 ? '18-24' : '65+',
    edu: 'superior',
    lab: 'asalariado',
    cls: 'media',
    ccaa: 'MD',
    v: idx % 4 === 0 ? 'PP' : idx % 4 === 1 ? 'PSOE' : idx % 4 === 2 ? 'VOX' : 'ABST',
    pv: idx % 4 === 0 ? 'PP' : idx % 4 === 1 ? 'PSOE' : idx % 4 === 2 ? 'VOX' : 'ABST',
    ...overrides,
  }));
}

describe('Motor estadístico CIS y Guardrails', () => {
  it('calcula correctamente el tamaño muestral efectivo de Kish (n_eff)', () => {
    // Pesos iguales -> n_eff === n
    expect(computeKishNeff([1, 1, 1, 1])).toBeCloseTo(4, 6);
    // Pesos heterogéneos -> (1+2+3)^2 / (1+4+9) = 36/14
    expect(computeKishNeff([1, 2, 3])).toBeCloseTo(36 / 14, 6);
    expect(computeKishNeff([])).toBe(0);
  });

  it('calcula ME_95% e intervalo de confianza acotado a [0, 1]', () => {
    const me = computeMarginOfError95(0.5, 400);
    // 1.96 * sqrt(0.25 / 400) = 1.96 * 0.025 = 0.049
    expect(me).toBeCloseTo(0.049, 6);

    const [lowExtreme, highExtreme] = computeConfidenceInterval95(0.01, 50);
    expect(lowExtreme).toBe(0);
    expect(highExtreme).toBeGreaterThan(0.01);

    const [lowTop, highTop] = computeConfidenceInterval95(0.99, 50);
    expect(lowTop).toBeLessThan(0.99);
    expect(highTop).toBe(1);
  });

  it('aplica estrictamente los tres semáforos muestrales (n < 50, 50 <= n < 100, n >= 100)', () => {
    expect(getGuardrailStatus(0)).toBe('insufficient');
    expect(getGuardrailStatus(49)).toBe('insufficient');
    expect(getGuardrailStatus(50)).toBe('caution');
    expect(getGuardrailStatus(99)).toBe('caution');
    expect(getGuardrailStatus(100)).toBe('reliable');
    expect(getGuardrailStatus(10000)).toBe('reliable');
  });

  it('cambia proporciones, n_eff y ME_95% al alternar entre pesos CIS (w) y Raking (rw)', () => {
    const records: CisRecord[] = [
      ...makeSample(60, { v: 'PP', w: 1.0, rw: 1.8 }),
      ...makeSample(60, { v: 'PSOE', w: 1.0, rw: 0.4 }),
    ];

    const resW = analyzeCisSample(records, {}, 'w', true);
    const resRw = analyzeCisSample(records, {}, 'rw', true);

    expect(resW.status).toBe('reliable');
    expect(resW.n).toBe(120);
    expect(resW.nEff).toBeCloseTo(120, 5);
    expect(resRw.nEff).toBeLessThan(resW.nEff);

    const ppW = resW.estimates.find((e) => e.party === 'PP')!;
    const ppRw = resRw.estimates.find((e) => e.party === 'PP')!;
    expect(ppW.pct).toBeCloseTo(50, 4);
    expect(ppRw.pct).toBeGreaterThan(80);
    expect(resRw.maxMe95Pct).toBeGreaterThan(resW.maxMe95Pct);
  });

  it('evalúa guardrails individuales por categoría en el desglose demográfico', () => {
    const records: CisRecord[] = [
      ...makeSample(120, { age: '65+' }),
      ...makeSample(65, { age: '35-44' }),
      ...makeSample(20, { age: '18-24' }),
    ];
    const breakdown = computeCisBreakdown(
      records,
      {},
      'age',
      [
        { value: '18-24', label: '18–24' },
        { value: '35-44', label: '35–44' },
        { value: '65+', label: '65+' },
      ],
      'rw',
    );
    expect(breakdown[0].status).toBe('insufficient');
    expect(breakdown[1].status).toBe('caution');
    expect(breakdown[2].status).toBe('reliable');
  });

  it('calcula matriz de transferencia con filas sumando 100% y fidelidad en diagonal', () => {
    const records: CisRecord[] = [
      ...makeSample(80, { pv: 'PP', v: 'PP', w: 1, rw: 1 }),
      ...makeSample(20, { pv: 'PP', v: 'VOX', w: 1, rw: 1 }),
      ...makeSample(30, { pv: 'PSOE', v: 'PSOE', w: 1, rw: 1 }),
      ...makeSample(10, { pv: 'PSOE', v: 'ABST', w: 1, rw: 1 }),
    ];

    const matrix = computeTransferMatrix(records, {}, 'rw');
    const ppRow = matrix.find((r) => r.fromParty === 'PP')!;
    const psoeRow = matrix.find((r) => r.fromParty === 'PSOE')!;

    expect(ppRow.n).toBe(100);
    expect(ppRow.status).toBe('reliable');
    expect(ppRow.fidelityPct).toBeCloseTo(80, 5);
    expect(ppRow.cells.VOX).toBeCloseTo(20, 5);
    const ppSum = Object.values(ppRow.cells).reduce((a, b) => a + b, 0);
    expect(ppSum).toBeCloseTo(100, 5);

    expect(psoeRow.n).toBe(40);
    expect(psoeRow.status).toBe('insufficient');
    expect(psoeRow.fidelityPct).toBeCloseTo(75, 5);
    expect(psoeRow.cells.ABST).toBeCloseTo(25, 5);
  });
});

describe('Regresión lineal ponderada (Vista A: scatter ecológico)', () => {
  it('recupera exactamente pendiente, intercepto y R^2 = 1 en una recta perfecta', () => {
    const points = [
      { x: 10000, y: 20, weight: 800 },
      { x: 15000, y: 30, weight: 1200 },
      { x: 20000, y: 40, weight: 1500 },
      { x: 25000, y: 50, weight: 1000 },
    ];
    const reg = computeWeightedRegression(points)!;
    expect(reg).not.toBeNull();
    expect(reg.slope).toBeCloseTo(0.002, 8);
    expect(reg.intercept).toBeCloseTo(0, 6);
    expect(reg.rSquared).toBeCloseTo(1, 8);
    expect(reg.r).toBeCloseTo(1, 8);
  });

  it('pondera por censo electoral las observaciones con mayor peso', () => {
    // Tres puntos con tendencia positiva y un outlier con peso pequeño vs peso grande
    const lowWeightOutlier = computeWeightedRegression([
      { x: 10, y: 10, weight: 1000 },
      { x: 20, y: 20, weight: 1000 },
      { x: 30, y: 30, weight: 1000 },
      { x: 30, y: 0, weight: 10 },
    ])!;
    const highWeightOutlier = computeWeightedRegression([
      { x: 10, y: 10, weight: 1000 },
      { x: 20, y: 20, weight: 1000 },
      { x: 30, y: 30, weight: 1000 },
      { x: 30, y: 0, weight: 2000 },
    ])!;

    expect(lowWeightOutlier.slope).toBeGreaterThan(highWeightOutlier.slope);
    expect(lowWeightOutlier.rSquared).toBeGreaterThan(highWeightOutlier.rSquared);
  });
});

describe("Reparto provincial D'Hondt (LOREG 3%)", () => {
  it('asigna escaños exactos aplicando barrera del 3% y calcula votos al último escaño', () => {
    // 100.000 votos válidos, 5 escaños: PP=45k, PSOE=35k, VOX=18k, OTROS=2k (2% < 3%, excluido)
    const res = computeDHondtSeats({ PP: 45000, PSOE: 35000, VOX: 18000, OTROS: 2000 }, 100000, 5);
    // Cocientes: PP 45k, PSOE 35k, PP 22.5k, VOX 18k, PSOE 17.5k -> PP 2, PSOE 2, VOX 1
    expect(res.seatsByParty.PP).toBe(2);
    expect(res.seatsByParty.PSOE).toBe(2);
    expect(res.seatsByParty.VOX).toBe(1);
    expect(res.seatsByParty.OTROS).toBeUndefined();
    expect(res.lastSeatParty).toBe('PSOE');
    // Siguiente cociente: PP 45k/3 = 15k; para superar 17.5k necesita 17.5k*3 + 1 - 45k = 7.501 votos
    expect(res.runnerUpParty).toBe('PP');
    expect(res.votesToFlipLastSeat).toBe(7501);
  });

  it('simula escaños D\'Hondt para abstención, voto en blanco y suma de ambos', () => {
    const sampleProv: ProvinceRecord = {
      prov_code: '28',
      province: 'Madrid',
      ccaa: 'Comunidad de Madrid',
      seats: 5,
      census: 150000,
      valid_votes: 100000,
      blank_votes: 2000,
      null_votes: 0,
      turnout_pct: 66.67,
      winner: 'PP',
      votes: { PP: 45000, PSOE: 35000, VOX: 18000 },
      official_seats_by_party: { PP: 2, PSOE: 2, VOX: 1 },
      has_sections_layer: false,
      ine: { net_income_person: 18000, pct_age_65_plus: null },
    };

    // Abstención = 50.000 (mayor que PP 45k!) -> Abstención 2 esc., PP 2 esc., PSOE 1 esc., VOX 0 esc.
    const abstSim = simulateNonVoteDHondt([sampleProv], 'abstention');
    expect(abstSim.virtualSeats).toBe(2);
    expect(abstSim.provincesWithVirtualSeat).toBe(1);
    expect(abstSim.partyImpacts.find((p) => p.party === 'VOX')?.deltaSeats).toBe(-1);

    // En blanco = 2.000 (2% < 3%) -> 0 escaños y calcula votos necesarios para el primero
    const blankSim = simulateNonVoteDHondt([sampleProv], 'blank');
    expect(blankSim.virtualSeats).toBe(0);
    expect(blankSim.closestProvinceForFirstSeat?.province).toBe('Madrid');
    expect(blankSim.closestProvinceForFirstSeat!.votesNeeded).toBeGreaterThan(0);

    // Suma = 52.000 -> al menos tantos escaños como abstención sola
    const bothSim = simulateNonVoteDHondt([sampleProv], 'both');
    expect(bothSim.virtualVotes).toBe(52000);
    expect(bothSim.virtualSeats).toBeGreaterThanOrEqual(abstSim.virtualSeats);
  });

  it('identifica correctamente la candidatura con mayor subida en puntos porcentuales', () => {
    const prev = { valid_votes: 1000, votes: { PP: 400, PSOE: 350, VOX: 150, OTROS: 100 } };
    const curr = { valid_votes: 1000, votes: { PP: 380, PSOE: 300, VOX: 250, FA: 70 } };
    const top = getTopDeltaParty(curr, prev);
    expect(top?.party).toBe('VOX');
    expect(top?.deltaPp).toBeCloseTo(10, 5);
  });
});
