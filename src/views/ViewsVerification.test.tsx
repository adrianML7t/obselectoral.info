import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { IntroSplash } from '../components/IntroSplash';
import { OnboardingTour } from '../components/OnboardingTour';
import { clearDataCache } from '../lib/dataLoader';
import { DemographicView } from './DemographicView';
import { TerritorialView } from './TerritorialView';
import type {
  CisMetaData,
  CisRecord,
  GeoIndexEntry,
  ManifestData,
  MunicipalRecord,
  ProvinceGeoCollection,
  ProvinceRecord,
  SectionRecord,
} from '../types/electoral';

const MOCK_MANIFEST: ManifestData = {
  generated_at: '2026-11-29T23:30:00Z',
  is_demo_data: true,
  elections: {
    '2023': {
      label: 'Generales 23J 2023',
      municipal_ready: true,
      sections_ready: true,
      cis_ready: true,
      cis_study_id: '3420',
      cis_sample_size: 200,
    },
    '2026': {
      label: 'Generales 29N 2026',
      municipal_ready: true,
      sections_ready: true,
      cis_ready: true,
      cis_study_id: '29N-POST',
      cis_sample_size: 200,
    },
  },
  ine_reference: { adrh_year: 2024, census_year: 2025 },
};

const MOCK_CIS_META: CisMetaData = {
  studies: {
    '2023': {
      study_id: '3420',
      title: 'Postelectoral 23J 2023',
      sample_size: 200,
      previous_election_label: 'Generales 10N 2019',
      official_targets: { PP: 0.25, PSOE: 0.25, ABST: 0.3 },
    },
    '2026': {
      study_id: '29N-POST',
      title: 'Postelectoral 29N 2026',
      sample_size: 200,
      previous_election_label: 'Generales 23J 2023',
      official_targets: { PP: 0.28, PSOE: 0.22, ABST: 0.3 },
    },
  },
  dimensions: {
    sex: {
      label: 'Sexo',
      options: [
        { value: 'M', label: 'Hombre' },
        { value: 'F', label: 'Mujer' },
      ],
    },
    age: {
      label: 'Franja de edad',
      options: [
        { value: '18-24', label: '18–24 años' },
        { value: '65+', label: '65+ años' },
      ],
    },
    edu: {
      label: 'Nivel de estudios',
      options: [
        { value: 'primaria', label: 'Primaria o menos' },
        { value: 'superior', label: 'Estudios superiores' },
      ],
    },
    lab: {
      label: 'Situación laboral',
      options: [
        { value: 'asalariado', label: 'Asalariado' },
        { value: 'jubilado', label: 'Jubilado' },
      ],
    },
    cls: {
      label: 'Clase social subjetiva',
      options: [
        { value: 'media', label: 'Media' },
        { value: 'trabajadora', label: 'Trabajadora' },
      ],
    },
    ccaa: {
      label: 'Comunidad Autónoma',
      options: [
        { value: 'MD', label: 'Comunidad de Madrid' },
        { value: 'PV', label: 'País Vasco' },
      ],
    },
  },
};

const MOCK_CIS_RECORDS: CisRecord[] = Array.from({ length: 200 }, (_, i) => ({
  w: i % 2 === 0 ? 0.9 : 1.1,
  rw: i % 4 === 0 ? 1.9 : 0.7,
  sex: i % 2 === 0 ? 'M' : 'F',
  age: i < 20 ? '18-24' : '65+',
  edu: i < 15 ? 'primaria' : 'superior',
  lab: i < 100 ? 'asalariado' : 'jubilado',
  cls: i % 2 === 0 ? 'media' : 'trabajadora',
  ccaa: i < 12 ? 'PV' : 'MD',
  v: i % 4 === 0 ? 'ABST' : i % 4 === 1 ? 'PP' : i % 4 === 2 ? 'PSOE' : 'VOX',
  pv: i % 4 === 0 ? 'ABST' : i % 4 === 1 ? 'PP' : i % 4 === 2 ? 'PSOE' : 'VOX',
}));

const MOCK_GEO_INDEX: GeoIndexEntry[] = [
  {
    prov_code: '28',
    province: 'Madrid',
    ccaa: 'Comunidad de Madrid',
    center: [40.4168, -3.7038],
    zoom: 10,
    geo_file: 'geo/28.geojson',
    sections_count: 1,
  },
];

const MOCK_MUNICIPAL: MunicipalRecord[] = [
  {
    cumun: '28079',
    prov_code: '28',
    municipality: 'Madrid',
    province: 'Madrid',
    ccaa: 'Comunidad de Madrid',
    sections_count: 1,
    census: 1500,
    valid_votes: 1100,
    turnout_pct: 73.33,
    winner: 'PP',
    votes: { PP: 520, PSOE: 330, VOX: 130, SUMAR: 120 },
    ine: {
      net_income_person: 21450,
      net_income_household: 52100,
      pct_age_18_29: 14.2,
      pct_age_65_plus: 24.8,
      pct_female: 52.6,
      pct_higher_ed: 48.5,
      pct_self_employed: 13.4,
      pct_unemployed: 6.8,
    },
    lat: 40.4168,
    lng: -3.7038,
  },
];

const MOCK_SECTIONS: SectionRecord[] = [
  {
    cusec: '2807901001',
    cumun: '28079',
    prov_code: '28',
    municipality: 'Madrid',
    province: 'Madrid',
    ccaa: 'Comunidad de Madrid',
    census: 1500,
    valid_votes: 1100,
    turnout_pct: 73.33,
    winner: 'PP',
    votes: { PP: 520, PSOE: 330, VOX: 130, SUMAR: 120 },
    ine: MOCK_MUNICIPAL[0].ine,
  },
];

const MOCK_PROVINCES_GEO: ProvinceGeoCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { prov_code: '28', name: 'Madrid', ccaa: 'Comunidad de Madrid', is_canary: false },
      geometry: { type: 'MultiPolygon', coordinates: [[[[-4.0, 40.6], [-3.4, 40.6], [-3.4, 40.2], [-4.0, 40.2], [-4.0, 40.6]]]] },
    },
    {
      type: 'Feature',
      properties: { prov_code: '08', name: 'Barcelona', ccaa: 'Cataluña', is_canary: false },
      geometry: { type: 'MultiPolygon', coordinates: [[[[1.8, 41.6], [2.4, 41.6], [2.4, 41.2], [1.8, 41.2], [1.8, 41.6]]]] },
    },
  ],
};

const MOCK_PROVINCES_2023: ProvinceRecord[] = [
  {
    prov_code: '28',
    province: 'Madrid',
    ccaa: 'Comunidad de Madrid',
    seats: 37,
    census: 4930000,
    valid_votes: 3500000,
    turnout_pct: 71.0,
    winner: 'PP',
    votes: { PP: 1417500, PSOE: 976500, SUMAR: 542500, VOX: 490000, OTROS: 73500 },
    has_sections_layer: true,
    ine: { net_income_person: 20600, pct_age_65_plus: 18.9 },
  },
  {
    prov_code: '08',
    province: 'Barcelona',
    ccaa: 'Cataluña',
    seats: 32,
    census: 4196000,
    valid_votes: 2790000,
    turnout_pct: 66.5,
    winner: 'PSOE',
    votes: { PSOE: 996000, SUMAR: 424000, PP: 385000, ERC: 343000, JUNTS: 271000, VOX: 212000, OTROS: 159000 },
    has_sections_layer: true,
    ine: { net_income_person: 19400, pct_age_65_plus: 20.1 },
  },
];

const MOCK_PROVINCES_2026: ProvinceRecord[] = [
  {
    ...MOCK_PROVINCES_2023[0],
    valid_votes: 3560000,
    turnout_pct: 72.2,
    votes: { PP: 1520000, PSOE: 925000, VOX: 560000, SUMAR: 465000, OTROS: 90000 },
  },
  {
    ...MOCK_PROVINCES_2023[1],
    valid_votes: 2810000,
    turnout_pct: 67.0,
    votes: { PSOE: 955000, PP: 445000, SUMAR: 365000, JUNTS: 325000, ERC: 300000, VOX: 255000, OTROS: 165000 },
  },
];

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

beforeEach(() => {
  clearDataCache();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async (input: string | URL) => {
      const rel = String(input).replace(/^\/data\//, '').split('?')[0];
      const map: Record<string, unknown> = {
        'manifest.json': MOCK_MANIFEST,
        'cis_meta.json': MOCK_CIS_META,
        'cis_2023.json': MOCK_CIS_RECORDS,
        'cis_2026.json': MOCK_CIS_RECORDS,
        'geo/index.json': MOCK_GEO_INDEX,
        'municipal_2023.json': MOCK_MUNICIPAL,
        'municipal_2026.json': MOCK_MUNICIPAL,
        'sections_2023.json': MOCK_SECTIONS,
        'sections_2026.json': MOCK_SECTIONS,
        'geo/28.geojson': { type: 'FeatureCollection', features: [] },
        'geo/spain_provinces.geojson': MOCK_PROVINCES_GEO,
        'provinces_2023.json': MOCK_PROVINCES_2023,
        'provinces_2026.json': MOCK_PROVINCES_2026,
      };
      const payload = map[rel] ?? [];
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Verificación funcional end-to-end (Fases, Raking, Guardrails y Anti-falacia ecológica)', () => {
  it('Fase 1 (Noche 29N) deshabilita limpiamente CIS 2026 ofreciendo acceso directo a 23J 2023', () => {
    const onSwitchTo2023 = vi.fn();

    render(
      <DemographicView
        electionMode="2026"
        phaseMode="noche_29n"
        manifest={MOCK_MANIFEST}
        onSwitchTo2023={onSwitchTo2023}
        onPhaseModeChange={vi.fn()}
      />,
    );

    expect(
      screen.getByText(/Estudio postelectoral del CIS \(29N 2026\) todavía no publicado/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Explorar histórico completo 23J 2023/i }));
    expect(onSwitchTo2023).toHaveBeenCalledTimes(1);
  });

  it('Vista CIS: alternar entre w y Raking rw actualiza n_eff y %; encadenar filtros hasta n < 50 bloquea resultados', async () => {
    render(
      <DemographicView
        electionMode="2026"
        phaseMode="post_cis"
        manifest={MOCK_MANIFEST}
        onSwitchTo2023={vi.fn()}
        onPhaseModeChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Fiable \(n ≥ 100\)/i)).toBeInTheDocument();
    });

    const badge = screen.getByLabelText(/Indicador de fiabilidad muestral/i);
    const rwSnapshot = badge.textContent;
    expect(rwSnapshot).toContain('Raking rw');

    fireEvent.click(screen.getByRole('button', { name: /Ponderación CIS original \(w\)/i }));
    const wSnapshot = badge.textContent;
    expect(wSnapshot).toContain('CIS w');
    expect(wSnapshot).not.toEqual(rwSnapshot);

    // Encadenar filtros demográficos hasta bajar de n < 50
    fireEvent.change(screen.getByLabelText('Franja de edad'), { target: { value: '18-24' } });
    fireEvent.change(screen.getByLabelText('Nivel de estudios'), { target: { value: 'primaria' } });
    fireEvent.change(screen.getByLabelText('Comunidad Autónoma'), { target: { value: 'PV' } });

    await waitFor(() => {
      expect(badge).toHaveAttribute('data-guardrail-status', 'insufficient');
    });
    expect(screen.getByText(/Porcentajes bloqueados por muestra insuficiente/i)).toBeInTheDocument();
  });

  it('Vista Territorial en Fase 1 bloquea secciones 2026 al pulsar Secciones Censales y mantiene lenguaje anti-falacia', () => {
    const onSwitchTo2023 = vi.fn();
    render(
      <TerritorialView
        electionMode="2026"
        phaseMode="noche_29n"
        manifest={MOCK_MANIFEST}
        onSwitchTo2023={onSwitchTo2023}
        onPhaseModeChange={vi.fn()}
      />,
    );

    expect(screen.getByText(/lectura territorial agregada \(no individual\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Secciones Censales/i }));
    expect(
      screen.getByText(/Secciones censales del 29N 2026 pendientes de publicación/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Explorar histórico completo 23J 2023/i }));
    expect(onSwitchTo2023).toHaveBeenCalledTimes(1);
  });

  it('Recorrido completo de controles en App (Mapa de España por provincias, Territorio, dossier con Escape, CIS y colofón)', async () => {
    render(<App />);

    // Pestaña inicial 01: Mapa de España interactivo por provincias
    await waitFor(() => {
      expect(screen.getByText(/Resultados por provincia y reparto de 350 escaños del Congreso/i)).toBeInTheDocument();
    });

    // Al cargar muestra cifras de Madrid y al clicar Barcelona en el mapa SVG actualiza el dossier provincial
    expect(screen.getByLabelText(/Cifras electorales de Madrid/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Barcelona, Cataluña/i }));
    const bcnDossier = screen.getByLabelText(/Cifras electorales de Barcelona/i);
    expect(bcnDossier).toBeInTheDocument();
    expect(within(bcnDossier).getByText(/32 escaños/i)).toBeInTheDocument();
    expect(within(bcnDossier).getByText(/Último escaño en juego:/i)).toBeInTheDocument();

    // Filtrado en la tabla provincial y salto directo a secciones censales de Madrid
    fireEvent.change(screen.getByLabelText(/Filtrar provincia o comunidad autónoma/i), { target: { value: 'Madrid' } });
    fireEvent.click(screen.getByRole('button', { name: /^Madrid$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Explorar secciones censales de Madrid/i }));

    await waitFor(() => {
      expect(screen.getByText(/Geografía del voto y brecha socioeconómica por barrio/i)).toBeInTheDocument();
    });

    // Vista por defecto 'Todos los partidos' (Nube de puntos / Barras 100% / Curvas)
    expect(screen.getByRole('button', { name: /Todos los partidos/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Nube de puntos/i })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Curvas/i }));
    fireEvent.click(screen.getByRole('button', { name: /Barras 100%/i }));
    fireEvent.click(screen.getByRole('button', { name: /Nube de puntos/i }));

    // Nota metodológica expandible + salto directo a Vista CIS
    fireEvent.click(screen.getByRole('button', { name: /Leer nota técnica/i }));
    expect(screen.getByText(/Cruce por código CUSEC/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ocultar nota/i }));
    expect(screen.queryByText(/Cruce por código CUSEC/i)).not.toBeInTheDocument();

    // Búsqueda sin resultados (estado vacío explícito) y con coincidencia abriendo dossier lateral
    const searchInput = screen.getByLabelText(/Buscar municipio o código CUSEC/i);
    fireEvent.change(searchInput, { target: { value: 'zzzzz' } });
    expect(screen.getByText(/Sin coincidencias para «zzzzz»/i)).toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'Madrid' } });
    const searchMatches = screen.getAllByRole('button', { name: /Madrid.*2807901001/i });
    fireEvent.click(searchMatches[0]);
    expect(screen.getByRole('dialog', { name: /Detalle territorial de Madrid/i })).toBeInTheDocument();

    // Cierre del dossier con Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Pestañas del ranking y botón "Ver ficha" + cierre por botón X
    fireEvent.click(screen.getByRole('tab', { name: /Más jóvenes \(18-29\)/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Mayores vuelcos vs 23J/i }));
    fireEvent.click(screen.getByRole('button', { name: /Abrir ficha de Madrid/i }));
    expect(screen.getByRole('dialog', { name: /Detalle territorial de Madrid/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar panel de detalle/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Selector de convocatoria electoral y bloqueo de pestañas intermedias en 29N vs 23J
    fireEvent.click(screen.getByRole('button', { name: /23J 2023/i }));
    fireEvent.click(screen.getByRole('button', { name: /29N vs 23J/i }));
    expect(screen.getByRole('tab', { name: /Voto por situación/i })).toBeDisabled();
    expect(screen.getByRole('tab', { name: /Abstención y Blanco/i })).toBeDisabled();
    expect(screen.getByRole('tab', { name: /Mapa de España/i })).not.toBeDisabled();
    expect(screen.getByRole('tab', { name: /Fuentes y Metodología/i })).not.toBeDisabled();
    await waitFor(() => {
      expect(screen.getByText(/Crecimiento de voto por partido \(29N vs 23J\)/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /29N 2026/i }));
    expect(screen.getByRole('tab', { name: /Abstención y Blanco/i })).not.toBeDisabled();

    // Cambio a Vista 03 (Abstención y Blanco) y comprobación de los 3 escenarios
    fireEvent.click(screen.getByRole('tab', { name: /Abstención y Blanco/i }));
    await waitFor(() => {
      expect(screen.getByText(/Cuántos escaños ganaría no votar o votar en blanco/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Solo Abstención/i }));
    fireEvent.click(screen.getByRole('button', { name: /Solo Voto en blanco/i }));
    fireEvent.click(screen.getByRole('button', { name: /Abstención \+ Blanco/i }));

    // Cambio a Vista CIS, explicación de Raking, abstención y desglose
    fireEvent.click(screen.getByRole('tab', { name: /Demografía del Votante \(CIS\)/i }));
    await waitFor(() => {
      expect(screen.getByText(/Radiografía demográfica del votante y transferencias de voto/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /¿Qué cambia con Raking\?/i }));
    expect(screen.getByText(/suele infrarrepresentar la abstención/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ocultar explicación/i }));

    fireEvent.click(screen.getByLabelText(/Incluir abstención/i));
    fireEvent.click(screen.getByLabelText(/Incluir abstención/i));
    fireEvent.change(screen.getByLabelText(/Dimensión de desglose demográfico/i), { target: { value: 'edu' } });
    expect(screen.getByText(/Voto por nivel de estudios/i)).toBeInTheDocument();

    // Cambio a Vista 03 vía botón del pie de página
    fireEvent.click(screen.getByRole('button', { name: /Ficha técnica y fuentes/i }));
    expect(screen.getByText(/Metodología estadística y estado del pipeline de datos/i)).toBeInTheDocument();
    expect(screen.getByText(/Opción A · Actualización directa vía Git/i)).toBeInTheDocument();
  });

  it('IntroSplash muestra silueta de España, título, autoría y permite saltar al pulsar', () => {
    render(<IntroSplash forceShow />);
    expect(screen.getByRole('img', { name: /Silueta de España/i })).toBeInTheDocument();
    expect(screen.getByText(/Observatorio electoral 29N - 23J/i)).toBeInTheDocument();
    expect(screen.getByText(/Adrián Martínez López/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('dialog', { name: /Portada de entrada/i }));
  });

  it('OnboardingTour muestra resumen inicial, recorre convocatorias y secciones y permite saltar', () => {
    render(
      <div>
        <div id="tour-elections">Convocatoria</div>
        <button id="tab-provinces" type="button">
          Mapa
        </button>
        <button id="tab-territorial" type="button">
          Territorio
        </button>
        <button id="tab-abstention" type="button">
          Abstención
        </button>
        <button id="tab-methodology" type="button">
          Fuentes
        </button>
        <OnboardingTour ready forceShow />
      </div>,
    );

    expect(screen.getByText(/Qué puedes ver en este observatorio/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Empezar/i }));
    expect(screen.getByText(/Selector de convocatoria/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }));
    expect(screen.getByText(/01 · Mapa de España/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }));
    expect(screen.getByText(/02 · Voto por situación/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Saltar/i }));
    expect(screen.queryByRole('dialog', { name: /Guía rápida/i })).not.toBeInTheDocument();
  });

  it('OnboardingTour admite pasos personalizados para el mini-tutorial de Territorio y Barrios', () => {
    render(
      <div>
        <div id="tour-territorial-scope">Territorio</div>
        <div id="tour-territorial-charts">Gráficos</div>
        <OnboardingTour
          ready
          forceShow
          badgeLabel="Guía de territorio"
          storageKey="test_territorial_tour"
          steps={[
            {
              id: 'scope',
              targetId: 'tour-territorial-scope',
              title: 'Selecciona un territorio concreto',
              body: 'Filtra por provincia.',
            },
            {
              id: 'charts',
              targetId: 'tour-territorial-charts',
              title: 'Tres gráficos diferentes',
              body: 'Alterna entre nube, barras y curvas.',
            },
          ]}
        />
      </div>,
    );

    expect(screen.getByText(/Selecciona un territorio concreto/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/i }));
    expect(screen.getByText(/Tres gráficos diferentes/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Explorar ahora/i }));
    expect(screen.queryByRole('dialog', { name: /Guía de territorio/i })).not.toBeInTheDocument();
  });
});
