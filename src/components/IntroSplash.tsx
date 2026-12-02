import { useCallback, useEffect, useState } from 'react';
import { SPAIN_SILHOUETTE_PATH, SPAIN_SILHOUETTE_VIEWBOX } from '../constants/spainSilhouettePath';

const SESSION_KEY = 'observatorio_intro_seen_v3';

interface IntroSplashProps {
  /** Permite forzar la visualización en pruebas unitarias sin afectar el comportamiento normal de sesión. */
  forceShow?: boolean;
  onComplete?: () => void;
}

function shouldShowIntro(forceShow?: boolean): boolean {
  if (forceShow) return true;
  if (typeof window === 'undefined') return false;
  if (import.meta.env.MODE === 'test') return false;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  try {
    return window.sessionStorage.getItem(SESSION_KEY) !== '1';
  } catch {
    return true;
  }
}

export function IntroSplash({ forceShow, onComplete }: IntroSplashProps) {
  const [visible, setVisible] = useState<boolean>(() => shouldShowIntro(forceShow));
  const [fading, setFading] = useState(false);

  const dismiss = useCallback(() => {
    setFading(true);
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // Ignorar si sessionStorage no está disponible en modo privado estricto.
    }
    window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 620);
  }, [onComplete]);

  useEffect(() => {
    if (!visible) {
      onComplete?.();
    }
  }, [visible, onComplete]);

  useEffect(() => {
    if (!visible) return;
    const autoTimer = window.setTimeout(dismiss, 4200);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(autoTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible, dismiss]);

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Portada de entrada del Observatorio Electoral"
      onClick={dismiss}
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overscroll-contain bg-white px-6 text-center transition-opacity duration-500 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center">
        <svg
          viewBox={SPAIN_SILHOUETTE_VIEWBOX}
          className="intro-fade-map h-auto w-72 text-black sm:w-[420px]"
          role="img"
          aria-label="Silueta de España"
        >
          <path d={SPAIN_SILHOUETTE_PATH} fill="currentColor" stroke="currentColor" strokeWidth="0.6" />
        </svg>

        <h1 className="intro-fade-title mt-6 font-serif text-2xl font-bold tracking-tight text-black sm:text-3xl">
          Observatorio electoral 29N - 23J
        </h1>

        <p className="intro-fade-author mt-2 inline-flex items-center gap-1.5 text-sm font-medium tracking-tight text-slate-700">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 shrink-0 fill-[#0A66C2]"
            aria-hidden="true"
          >
            <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
          </svg>
          <span>Adrián Martínez López</span>
        </p>
      </div>
    </div>
  );
}
