import type { CisPartyCode, IneVariableKey, PartyCode } from '../types/electoral';

export interface PartyMeta {
  code: CisPartyCode;
  name: string;
  shortName: string;
  color: string;
  textColor: string;
  isTerritorial?: boolean;
}

export const PARTIES: Record<CisPartyCode, PartyMeta> = {
  PP: { code: 'PP', name: 'Partido Popular', shortName: 'PP', color: '#1D84CE', textColor: '#000000' },
  PSOE: { code: 'PSOE', name: 'PSOE', shortName: 'PSOE', color: '#E30613', textColor: '#FFFFFF' },
  VOX: { code: 'VOX', name: 'VOX', shortName: 'VOX', color: '#63BE21', textColor: '#0F172A' },
  SUMAR: { code: 'SUMAR', name: 'Sumar', shortName: 'Sumar', color: '#E51C55', textColor: '#FFFFFF' },
  FA: { code: 'FA', name: 'Frente Amplio', shortName: 'Frente Amplio', color: '#A21CAF', textColor: '#FFFFFF' },
  ERC: { code: 'ERC', name: 'ERC', shortName: 'ERC', color: '#FFB232', textColor: '#0F172A', isTerritorial: true },
  JUNTS: { code: 'JUNTS', name: 'Junts', shortName: 'Junts', color: '#00C3B2', textColor: '#0F172A', isTerritorial: true },
  BILDU: { code: 'BILDU', name: 'EH Bildu', shortName: 'EH Bildu', color: '#B5CF18', textColor: '#0F172A', isTerritorial: true },
  ADELANTE: {
    code: 'ADELANTE',
    name: 'Adelante Andalucía',
    shortName: 'Adelante',
    color: '#15803D',
    textColor: '#FFFFFF',
    isTerritorial: true,
  },
  COMPROMIS: {
    code: 'COMPROMIS',
    name: 'Compromís-EUPV',
    shortName: 'Compromís',
    color: '#EA580C',
    textColor: '#FFFFFF',
    isTerritorial: true,
  },
  PNV: { code: 'PNV', name: 'EAJ-PNV', shortName: 'PNV', color: '#008000', textColor: '#FFFFFF', isTerritorial: true },
  BNG: { code: 'BNG', name: 'BNG', shortName: 'BNG', color: '#76B3DD', textColor: '#0F172A', isTerritorial: true },
  CCA: {
    code: 'CCA',
    name: 'Coalición Canaria',
    shortName: 'CCa',
    color: '#CA8A04',
    textColor: '#0F172A',
    isTerritorial: true,
  },
  UPN: {
    code: 'UPN',
    name: 'UPN / UPN-PP',
    shortName: 'UPN',
    color: '#0369A1',
    textColor: '#FFFFFF',
    isTerritorial: true,
  },
  OTROS: { code: 'OTROS', name: 'Otros partidos', shortName: 'Otros', color: '#64748B', textColor: '#FFFFFF' },
  ABST: { code: 'ABST', name: 'Abstención', shortName: 'Abstención', color: '#CBD5E1', textColor: '#0F172A' },
};

export const PARTY_LIST: PartyCode[] = [
  'PP',
  'PSOE',
  'VOX',
  'SUMAR',
  'FA',
  'ERC',
  'JUNTS',
  'BILDU',
  'ADELANTE',
  'COMPROMIS',
  'PNV',
  'BNG',
  'CCA',
  'UPN',
  'OTROS',
];

export const CIS_PARTY_LIST: CisPartyCode[] = [...PARTY_LIST, 'ABST'];

export const MAIN_NATIONAL_PARTIES: PartyCode[] = ['PP', 'PSOE', 'VOX', 'SUMAR', 'FA'];

export const TRANSFER_PARTIES: CisPartyCode[] = [
  'PP',
  'PSOE',
  'VOX',
  'SUMAR',
  'FA',
  'ERC',
  'JUNTS',
  'BILDU',
  'ADELANTE',
  'COMPROMIS',
  'PNV',
  'BNG',
  'CCA',
  'UPN',
  'OTROS',
  'ABST',
];

export interface IneVariableMeta {
  key: IneVariableKey;
  label: string;
  shortLabel: string;
  ecologicalPhrase: string;
  unit: '€' | '%';
  format: (value: number | null) => string;
}

export const INE_VARIABLES: Record<IneVariableKey, IneVariableMeta> = {
  net_income_person: {
    key: 'net_income_person',
    label: 'Renta neta media por persona (ADRH)',
    shortLabel: 'Renta / persona',
    ecologicalPhrase: 'mayor renta neta media por persona',
    unit: '€',
    format: (v) => (v == null ? 'N/D' : `${Math.round(v).toLocaleString('es-ES')} €`),
  },
  net_income_household: {
    key: 'net_income_household',
    label: 'Renta neta media por hogar (ADRH)',
    shortLabel: 'Renta / hogar',
    ecologicalPhrase: 'mayor renta neta media por hogar',
    unit: '€',
    format: (v) => (v == null ? 'N/D' : `${Math.round(v).toLocaleString('es-ES')} €`),
  },
  pct_age_65_plus: {
    key: 'pct_age_65_plus',
    label: '% población de 65 años y más',
    shortLabel: '% mayores 65+',
    ecologicalPhrase: 'mayor proporción de población de 65+ años',
    unit: '%',
    format: (v) => (v == null ? 'N/D' : `${v.toFixed(1)}%`),
  },
  pct_age_18_29: {
    key: 'pct_age_18_29',
    label: '% población joven (18–29 años)',
    shortLabel: '% jóvenes 18–29',
    ecologicalPhrase: 'mayor proporción de población de 18–29 años',
    unit: '%',
    format: (v) => (v == null ? 'N/D' : `${v.toFixed(1)}%`),
  },
  pct_higher_ed: {
    key: 'pct_higher_ed',
    label: '% población con estudios superiores',
    shortLabel: '% est. superiores',
    ecologicalPhrase: 'mayor proporción de residentes con estudios superiores',
    unit: '%',
    format: (v) => (v == null ? 'N/D' : `${v.toFixed(1)}%`),
  },
  pct_self_employed: {
    key: 'pct_self_employed',
    label: '% afiliación de trabajadores autónomos',
    shortLabel: '% autónomos',
    ecologicalPhrase: 'mayor proporción de residentes autónomos',
    unit: '%',
    format: (v) => (v == null ? 'N/D' : `${v.toFixed(1)}%`),
  },
  pct_unemployed: {
    key: 'pct_unemployed',
    label: '% paro registrado estimado',
    shortLabel: '% paro',
    ecologicalPhrase: 'mayor tasa de paro en la sección',
    unit: '%',
    format: (v) => (v == null ? 'N/D' : `${v.toFixed(1)}%`),
  },
  pct_female: {
    key: 'pct_female',
    label: '% población femenina',
    shortLabel: '% mujeres',
    ecologicalPhrase: 'mayor proporción de población femenina',
    unit: '%',
    format: (v) => (v == null ? 'N/D' : `${v.toFixed(1)}%`),
  },
};

export const SCATTER_X_OPTIONS: IneVariableKey[] = [
  'net_income_person',
  'net_income_household',
  'pct_unemployed',
  'pct_age_65_plus',
  'pct_age_18_29',
  'pct_higher_ed',
  'pct_self_employed',
];
