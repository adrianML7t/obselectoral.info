import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Header } from './components/Header';
import { IntroSplash } from './components/IntroSplash';
import { OnboardingTour } from './components/OnboardingTour';
import { clearDataCache, loadManifest } from './lib/dataLoader';
import type { ElectionMode, ManifestData, PhaseMode, ViewTab } from './types/electoral';
import { MethodologyView } from './views/MethodologyView';
import { ProvincesMapView } from './views/ProvincesMapView';

const TerritorialView = lazy(() => import('./views/TerritorialView').then((m) => ({ default: m.TerritorialView })));
const AbstentionView = lazy(() => import('./views/AbstentionView').then((m) => ({ default: m.AbstentionView })));
const DemographicView = lazy(() => import('./views/DemographicView').then((m) => ({ default: m.DemographicView })));

function detectInitialPhase(manifest: ManifestData): PhaseMode {
  const e26 = manifest.elections['2026'];
  if (e26.cis_ready) return 'post_cis';
  if (e26.sections_ready) return 'post_infoelectoral';
  return 'noche_29n';
}

export function App() {
  const [activeTab, setActiveTab] = useState<ViewTab>('provinces');
  const [territorialProvince, setTerritorialProvince] = useState<string>('ALL');
  const [electionMode, setElectionMode] = useState<ElectionMode>('2026');
  const [phaseMode, setPhaseMode] = useState<PhaseMode>('post_cis');
  const [manifest, setManifest] = useState<ManifestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [introDone, setIntroDone] = useState(false);
  const [tourReplayNonce, setTourReplayNonce] = useState(0);

  const handleIntroComplete = useCallback(() => {
    setIntroDone(true);
  }, []);

  const handleElectionModeChange = useCallback((mode: ElectionMode) => {
    setElectionMode(mode);
    if (mode === 'compare') {
      setActiveTab((curr) => (curr === 'provinces' || curr === 'methodology' ? curr : 'provinces'));
    }
  }, []);

  const handleTabChange = useCallback(
    (tab: ViewTab) => {
      if (electionMode === 'compare' && tab !== 'provinces' && tab !== 'methodology') return;
      setActiveTab(tab);
    },
    [electionMode],
  );

  const handleRetry = useCallback(() => {
    clearDataCache();
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    loadManifest()
      .then((m) => {
        if (cancelled) return;
        setManifest(m);
        setPhaseMode(detectInitialPhase(m));
        if (!m.elections['2026'].municipal_ready && m.elections['2023'].municipal_ready) {
          setElectionMode('2023');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar manifest.json.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      <IntroSplash onComplete={handleIntroComplete} />
      <OnboardingTour
        ready={introDone && !loading && !error && Boolean(manifest)}
        replayNonce={tourReplayNonce}
      />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:bg-slate-950 focus:px-4 focus:py-2.5 focus:text-xs focus:font-semibold focus:text-white"
      >
        Saltar al contenido principal
      </a>

      <Header
        activeTab={activeTab}
        onTabChange={handleTabChange}
        electionMode={electionMode}
        onElectionModeChange={handleElectionModeChange}
        phaseMode={phaseMode}
        onPhaseModeChange={setPhaseMode}
        manifest={manifest}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-7 lg:px-8"
      >
        {loading ? (
          <div
            role="status"
            aria-live="polite"
            className="border-t-2 border-slate-950 bg-white px-5 py-8"
          >
            <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
              Inicializando observatorio
            </p>
            <p className="mt-2 font-serif text-xl font-bold text-slate-950">
              Cargando configuración electoral (manifest.json) y capas de datos...
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Verificando disponibilidad de Infoelectoral, indicadores censales del INE y microdatos del CIS.
            </p>
          </div>
        ) : error || !manifest ? (
          <div
            role="alert"
            className="mx-auto max-w-2xl border-t-2 border-[#9F1239] border-b border-slate-300 bg-white px-6 py-7"
          >
            <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#9F1239]">
              Error de carga
            </p>
            <h2 className="mt-1.5 font-serif text-2xl font-bold text-slate-950">
              No se pudo inicializar el Observatorio Electoral
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-700">
              {error ?? 'No se encontró manifest.json en el origen de datos configurado.'}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Comprueba que <code className="font-mono text-slate-900">public/data/manifest.json</code> está accesible y
              reintenta la carga.
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-5 inline-flex min-h-[44px] items-center bg-slate-950 px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-white transition-colors hover:bg-slate-800 active:bg-black"
            >
              Reintentar carga
            </button>
          </div>
        ) : (
          <Suspense
            fallback={
              <div role="status" aria-live="polite" className="border-t-2 border-slate-950 bg-white px-5 py-8">
                <p className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#B91C1C]">
                  Cargando sección
                </p>
                <p className="mt-1.5 font-serif text-xl font-bold text-slate-950">
                  Preparando vista y gráficos interactivos...
                </p>
              </div>
            }
          >
            {activeTab === 'provinces' && (
              <ProvincesMapView
                electionMode={electionMode}
                manifest={manifest}
                onOpenProvinceSections={(provCode) => {
                  setTerritorialProvince(provCode);
                  setActiveTab('territorial');
                }}
              />
            )}

            {activeTab === 'territorial' && (
              <TerritorialView
                electionMode={electionMode}
                phaseMode={phaseMode}
                manifest={manifest}
                initialProvince={territorialProvince}
                onSwitchTo2023={() => setElectionMode('2023')}
                onPhaseModeChange={setPhaseMode}
                onOpenDemographic={
                  manifest.elections['2023'].cis_ready || manifest.elections['2026'].cis_ready
                    ? () => setActiveTab('demographic')
                    : undefined
                }
              />
            )}

            {activeTab === 'abstention' && (
              <AbstentionView electionMode={electionMode} manifest={manifest} />
            )}

            {activeTab === 'demographic' && (
              <DemographicView
                electionMode={electionMode}
                phaseMode={phaseMode}
                manifest={manifest}
                onSwitchTo2023={() => setElectionMode('2023')}
                onPhaseModeChange={setPhaseMode}
              />
            )}

            {activeTab === 'methodology' && <MethodologyView manifest={manifest} />}
          </Suspense>
        )}
      </main>

      <footer className="border-t-2 border-slate-950 bg-white py-5">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 text-xs text-slate-600 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <p className="font-serif text-sm font-bold text-slate-950">
              {manifest?.elections['2026'].municipal_ready
                ? 'Observatorio Electoral España 29N'
                : 'Observatorio Electoral España · 23J'}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              {manifest?.elections['2023'].cis_ready || manifest?.elections['2026'].cis_ready
                ? 'Fuentes: Infoelectoral (Ministerio del Interior), INE (ADRH y Censo Anual) y microdatos CIS.'
                : 'Fuentes oficiales: Infoelectoral (Ministerio del Interior) e INE (ADRH y Censo 2024).'}
            </p>
            <p className="mt-1 font-mono text-[11px] text-slate-700">
              Por <strong className="font-sans font-semibold text-slate-950">Adrián Martínez López</strong> · LinkedIn:
              Adrián Martínez López
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-slate-600">
            {manifest && <span>Edición {manifest.generated_at.slice(0, 10)}</span>}
            <button
              type="button"
              onClick={() => setTourReplayNonce((n) => n + 1)}
              className="min-h-[44px] border-b border-slate-400 font-sans text-xs font-semibold text-slate-700 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
            >
              Guía rápida
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('methodology')}
              className="min-h-[44px] border-b border-slate-700 font-sans text-xs font-semibold text-slate-900 hover:border-[#B91C1C] hover:text-[#B91C1C] sm:min-h-0"
            >
              Ficha técnica y fuentes
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
