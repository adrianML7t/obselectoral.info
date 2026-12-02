import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';

const DEFAULT_TOUR_STORAGE_KEY = 'observatorio_tour_seen_v1';

export interface TourStep {
  id: string;
  targetId?: string;
  title: string;
  body: string;
}

const DEFAULT_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: 'Qué puedes ver en este observatorio',
    body: 'Resultados 100% oficiales del 29N 2026 y del 23J 2023 (Ministerio del Interior) cruzados con renta, paro y autónomos del INE en las 52 provincias y 8.132 municipios.',
  },
  {
    id: 'elections',
    targetId: 'tour-elections',
    title: 'Selector de convocatoria',
    body: 'Alterna en un clic entre el escrutinio provisional del 29N 2026, el definitivo del 23J 2023 o la comparativa directa 29N vs 23J.',
  },
  {
    id: 'provinces',
    targetId: 'tab-provinces',
    title: '01 · Mapa de España',
    body: 'Pulsa cualquier provincia para consultar sus escaños, participación, último diputado en juego y hacia qué partido subió más el voto.',
  },
  {
    id: 'territorial',
    targetId: 'tab-territorial',
    title: '02 · Voto por situación',
    body: 'Explora los 8.132 municipios (y 36.460 secciones del 23J) por renta media del hogar, paro y autónomos en nube de puntos, barras y cuartiles.',
  },
  {
    id: 'abstention',
    targetId: 'tab-abstention',
    title: '03 · Abstención y Blanco',
    body: 'Contabiliza abstención y voto en blanco y simula cuántos escaños D\'Hondt ganaría cada opción en las 52 provincias.',
  },
  {
    id: 'methodology',
    targetId: 'tab-methodology',
    title: '04 · Fuentes y Metodología',
    body: 'Accede al enlace directo de cada tabla oficial de Interior e INE y a las fórmulas usadas para contrastar cualquier cifra.',
  },
];

interface HighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OnboardingTourProps {
  /** Espera a que termine la portada inicial y la app haya cargado el manifest. */
  ready: boolean;
  /** Incrementar para volver a abrir la guía manualmente desde el pie de página. */
  replayNonce?: number;
  /** Permite forzar la apertura en pruebas unitarias. */
  forceShow?: boolean;
  /** Pasos personalizados para reutilizar la guía en vistas concretas. */
  steps?: TourStep[];
  /** Clave de localStorage para recordar si el usuario ya vio esta guía. */
  storageKey?: string;
  /** Etiqueta superior de la tarjeta de guía. */
  badgeLabel?: string;
}

function hasSeenTour(storageKey: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(storageKey) === '1';
  } catch {
    return false;
  }
}

export function OnboardingTour({
  ready,
  replayNonce = 0,
  forceShow,
  steps = DEFAULT_STEPS,
  storageKey = DEFAULT_TOUR_STORAGE_KEY,
  badgeLabel = 'Guía rápida',
}: OnboardingTourProps) {
  const [open, setOpen] = useState(Boolean(forceShow));
  const [stepIdx, setStepIdx] = useState(0);
  const [activeSteps, setActiveSteps] = useState<TourStep[]>(steps);
  const [rect, setRect] = useState<HighlightRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  // Apertura automática solo en la primera visita, cuando el splash y los datos ya están listos.
  useEffect(() => {
    if (forceShow) {
      setOpen(true);
      return;
    }
    if (!ready) return;
    if (import.meta.env.MODE === 'test') return;
    if (!hasSeenTour(storageKey)) {
      setStepIdx(0);
      setOpen(true);
    }
  }, [ready, forceShow, storageKey]);

  // Reapertura manual desde el botón "Guía rápida" del pie de página.
  useEffect(() => {
    if (replayNonce > 0) {
      setStepIdx(0);
      setOpen(true);
    }
  }, [replayNonce]);

  // Filtrar solo pasos cuyo elemento objetivo exista en el DOM ya montado.
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const available = steps.filter((s) => !s.targetId || document.getElementById(s.targetId) !== null);
    setActiveSteps(available.length > 0 ? available : [steps[0]]);
  }, [open, ready, steps]);

  const currentStep = activeSteps[stepIdx] ?? activeSteps[0];

  const closeTour = useCallback(() => {
    setOpen(false);
    setRect(null);
    try {
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // Ignorar si localStorage no está disponible.
    }
  }, [storageKey]);

  const nextStep = useCallback(() => {
    if (stepIdx + 1 >= activeSteps.length) {
      closeTour();
    } else {
      setStepIdx((i) => i + 1);
    }
  }, [stepIdx, activeSteps.length, closeTour]);

  const prevStep = useCallback(() => {
    setStepIdx((i) => Math.max(0, i - 1));
  }, []);

  // Medir el elemento objetivo y actualizar el foco visual al cambiar paso o redimensionar.
  useEffect(() => {
    if (!open || !currentStep) return;

    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      if (!currentStep.targetId) {
        setRect(null);
        return;
      }
      const el = document.getElementById(currentStep.targetId);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setRect(null);
        return;
      }
      const pad = 5;
      setRect({
        top: Math.max(2, r.top - pad),
        left: Math.max(2, r.left - pad),
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      });
    };

    if (currentStep.targetId) {
      const targetEl = document.getElementById(currentStep.targetId);
      targetEl?.scrollIntoView?.({ behavior: 'auto', block: 'nearest', inline: 'center' });
    }

    measure();
    const t = window.setTimeout(measure, 120);
    window.addEventListener('resize', measure, { passive: true });
    window.addEventListener('scroll', measure, { capture: true, passive: true });

    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, { capture: true });
    };
  }, [open, currentStep]);

  // Navegación rápida por teclado.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTour();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextStep();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevStep();
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        nextStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeTour, nextStep, prevStep]);

  if (!open || !currentStep) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === activeSteps.length - 1;
  const isMobile = viewport.w < 640;

  // Calcular posición de la tarjeta cerca del elemento resaltado en escritorio.
  const cardWidth = Math.min(370, viewport.w - 32);
  let cardStyle: CSSProperties | undefined;
  if (rect && !isMobile) {
    const preferredTop = rect.top + rect.height + 14;
    const fitsBelow = preferredTop + 210 < viewport.h;
    const top = fitsBelow ? preferredTop : Math.max(16, rect.top - 210);
    const left = Math.max(16, Math.min(rect.left, viewport.w - cardWidth - 16));
    cardStyle = { top, left, width: cardWidth };
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${badgeLabel}: ${currentStep.title}`}
      className="fixed inset-0 z-50 overscroll-contain"
    >
      {/* Fondo atenuado en 4 cuadrantes alrededor del elemento resaltado (para que quede 100% nítido) */}
      {rect ? (
        <>
          <div
            onClick={closeTour}
            className="fixed left-0 right-0 top-0 bg-slate-950/55"
            style={{ height: rect.top }}
            aria-hidden="true"
          />
          <div
            onClick={closeTour}
            className="fixed bottom-0 left-0 right-0 bg-slate-950/55"
            style={{ top: rect.top + rect.height }}
            aria-hidden="true"
          />
          <div
            onClick={closeTour}
            className="fixed left-0 bg-slate-950/55"
            style={{ top: rect.top, height: rect.height, width: rect.left }}
            aria-hidden="true"
          />
          <div
            onClick={closeTour}
            className="fixed right-0 bg-slate-950/55"
            style={{ top: rect.top, height: rect.height, left: rect.left + rect.width }}
            aria-hidden="true"
          />
          <div
            className="pointer-events-none fixed border-2 border-[#B91C1C] shadow-[0_0_0_2px_rgba(255,255,255,0.95)] transition-[top,left,width,height] duration-200"
            style={{
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            }}
            aria-hidden="true"
          />
        </>
      ) : (
        <div onClick={closeTour} className="fixed inset-0 bg-slate-950/55" aria-hidden="true" />
      )}

      {/* Tarjeta editorial compacta */}
      <div
        style={rect && !isMobile ? cardStyle : undefined}
        className={
          rect && !isMobile
            ? 'fixed z-10 border-2 border-slate-950 bg-white p-5 shadow-2xl'
            : rect && isMobile
              ? 'fixed inset-x-4 bottom-4 z-10 border-2 border-slate-950 bg-white p-4 shadow-2xl'
              : 'fixed left-1/2 top-1/2 z-10 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 border-2 border-slate-950 bg-white p-6 shadow-2xl'
        }
      >
        {/* Barra fina de progreso */}
        <div className="mb-3 h-0.5 w-full bg-slate-200" aria-hidden="true">
          <div
            className="h-full bg-[#B91C1C] transition-[width] duration-200"
            style={{ width: `${((stepIdx + 1) / activeSteps.length) * 100}%` }}
          />
        </div>

        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#B91C1C]">
              {badgeLabel} · {stepIdx + 1} / {activeSteps.length}
            </p>
            <h2 className="mt-1 font-serif text-lg font-bold leading-snug text-slate-950">{currentStep.title}</h2>
          </div>

          <button
            type="button"
            onClick={closeTour}
            aria-label="Cerrar guía rápida"
            className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center border border-slate-300 text-slate-700 hover:border-slate-950 hover:text-slate-950"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-700">{currentStep.body}</p>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={closeTour}
            className="min-h-[44px] px-1 text-xs font-semibold text-slate-600 hover:text-slate-950 sm:min-h-[34px]"
          >
            Saltar
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={prevStep}
                className="min-h-[44px] border border-slate-400 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:border-slate-950 hover:bg-slate-50 sm:min-h-[34px]"
              >
                Atrás
              </button>
            )}
            <button
              type="button"
              onClick={nextStep}
              className="min-h-[44px] bg-slate-950 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 active:bg-black sm:min-h-[34px]"
            >
              {isLast ? 'Explorar ahora' : isFirst && !currentStep.targetId ? 'Empezar' : 'Siguiente'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
