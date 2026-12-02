export type PartyCode =
  | 'PP'
  | 'PSOE'
  | 'VOX'
  | 'SUMAR'
  | 'FA'
  | 'ERC'
  | 'JUNTS'
  | 'BILDU'
  | 'ADELANTE'
  | 'COMPROMIS'
  | 'PNV'
  | 'BNG'
  | 'CCA'
  | 'UPN'
  | 'OTROS';

export type CisPartyCode = PartyCode | 'ABST';

export type ElectionYear = '2023' | '2026';

export type ElectionMode = '2026' | '2023' | 'compare';

export type PhaseMode = 'noche_29n' | 'post_infoelectoral' | 'post_cis';

export type ViewTab = 'provinces' | 'territorial' | 'abstention' | 'demographic' | 'methodology';

export type NonVoteScenario = 'abstention' | 'blank' | 'both';

export type GeoLevel = 'municipal' | 'sections';

export type MapColorMode = 'winner' | 'party' | 'turnout' | 'delta';

export type IneVariableKey =
  | 'net_income_person'
  | 'net_income_household'
  | 'pct_age_18_29'
  | 'pct_age_65_plus'
  | 'pct_female'
  | 'pct_higher_ed'
  | 'pct_self_employed'
  | 'pct_unemployed';

export type IneIndicators = Record<IneVariableKey, number | null>;

export interface SectionRecord {
  cusec: string;
  cumun: string;
  prov_code: string;
  municipality: string;
  province: string;
  ccaa: string;
  census: number;
  valid_votes: number;
  turnout_pct: number;
  winner: PartyCode;
  votes: Partial<Record<PartyCode, number>>;
  ine: IneIndicators;
}

export interface MunicipalRecord {
  cumun: string;
  prov_code: string;
  municipality: string;
  province: string;
  ccaa: string;
  sections_count: number;
  census: number;
  valid_votes: number;
  turnout_pct: number;
  winner: PartyCode;
  votes: Partial<Record<PartyCode, number>>;
  ine: IneIndicators;
  lat?: number;
  lng?: number;
}

export interface GeoIndexEntry {
  prov_code: string;
  province: string;
  ccaa: string;
  center: [number, number];
  zoom: number;
  geo_file: string;
  sections_count: number;
}

export interface SectionGeoFeature {
  type: 'Feature';
  properties: {
    cusec: string;
    cumun: string;
    prov_code: string;
    municipality: string;
    province: string;
    ccaa: string;
  };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

export interface SectionGeoCollection {
  type: 'FeatureCollection';
  features: SectionGeoFeature[];
}

export interface ProvinceRecord {
  prov_code: string;
  province: string;
  ccaa: string;
  seats: number;
  census: number;
  valid_votes: number;
  blank_votes?: number;
  null_votes?: number;
  turnout_pct: number;
  winner: PartyCode;
  votes: Partial<Record<PartyCode, number>>;
  official_seats_by_party?: Partial<Record<PartyCode, number>>;
  minor_seat_holders?: Array<{ sigla: string; seats: number; votes: number }>;
  has_sections_layer: boolean;
  ine: {
    net_income_person: number | null;
    pct_age_65_plus: number | null;
    pct_unemployed?: number | null;
    pct_self_employed?: number | null;
  };
}

export interface ProvinceGeoFeature {
  type: 'Feature';
  properties: {
    prov_code: string;
    name: string;
    ccaa: string;
    is_canary: boolean;
  };
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
}

export interface ProvinceGeoCollection {
  type: 'FeatureCollection';
  features: ProvinceGeoFeature[];
}

export interface DHondtResult {
  seatsByParty: Partial<Record<PartyCode, number>>;
  lastSeatParty: PartyCode | null;
  runnerUpParty: PartyCode | null;
  votesToFlipLastSeat: number | null;
}

export type CisDimensionKey = 'sex' | 'age' | 'edu' | 'lab' | 'cls' | 'ccaa';

export type WeightMode = 'w' | 'rw';

export interface CisRecord {
  w: number;
  rw: number;
  sex: string;
  age: string;
  edu: string;
  lab: string;
  cls: string;
  ccaa: string;
  v: CisPartyCode;
  pv: CisPartyCode;
}

export type CisFilters = Partial<Record<CisDimensionKey, string>>;

export type GuardrailStatus = 'reliable' | 'caution' | 'insufficient';

export interface CisVoteEstimate {
  party: CisPartyCode;
  proportion: number;
  pct: number;
  me95: number;
  me95Pct: number;
  ciLowPct: number;
  ciHighPct: number;
  unweightedCount: number;
  weightedSum: number;
}

export interface CisAnalysisResult {
  n: number;
  nEff: number;
  maxMe95Pct: number;
  status: GuardrailStatus;
  totalWeight: number;
  estimates: CisVoteEstimate[];
}

export interface BreakdownCategoryResult {
  value: string;
  label: string;
  n: number;
  nEff: number;
  maxMe95Pct: number;
  status: GuardrailStatus;
  shares: Record<CisPartyCode, number>;
}

export interface TransferMatrixRow {
  fromParty: CisPartyCode;
  n: number;
  nEff: number;
  status: GuardrailStatus;
  fidelityPct: number;
  cells: Record<CisPartyCode, number>;
}

export interface WeightedRegressionPoint {
  x: number;
  y: number;
  weight: number;
}

export interface WeightedRegressionResult {
  slope: number;
  intercept: number;
  rSquared: number;
  r: number;
  meanX: number;
  meanY: number;
  minX: number;
  maxX: number;
  lineStart: { x: number; y: number };
  lineEnd: { x: number; y: number };
  count: number;
}

export interface ElectionManifestEntry {
  label: string;
  municipal_ready: boolean;
  sections_ready: boolean;
  sections_partitioned?: boolean;
  cis_ready: boolean;
  cis_study_id: string;
  cis_sample_size: number;
  municipalities_count?: number;
  sections_count?: number;
}

export interface ManifestData {
  generated_at: string;
  is_demo_data: boolean;
  coverage?: {
    provinces: number;
    municipalities: number;
    sections: number;
  };
  elections: Record<ElectionYear, ElectionManifestEntry>;
  ine_reference: {
    adrh_year: number;
    census_year: number;
  };
}

export interface CisDimensionOption {
  value: string;
  label: string;
}

export interface CisMetaData {
  studies: Record<
    ElectionYear,
    {
      study_id: string;
      title: string;
      sample_size: number;
      previous_election_label: string;
      official_targets: Partial<Record<CisPartyCode, number>>;
    }
  >;
  dimensions: Record<
    CisDimensionKey,
    {
      label: string;
      options: CisDimensionOption[];
    }
  >;
}
