import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CisVoteChart } from './CisVoteChart';
import { SampleGuardrailBadge } from './SampleGuardrailBadge';
import type { CisAnalysisResult } from '../types/electoral';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

const smallSample: CisAnalysisResult = {
  n: 32,
  nEff: 28.4,
  maxMe95Pct: 18.4,
  status: 'insufficient',
  totalWeight: 32,
  estimates: [
    {
      party: 'PP',
      proportion: 0.4,
      pct: 40,
      me95: 0.18,
      me95Pct: 18,
      ciLowPct: 22,
      ciHighPct: 58,
      unweightedCount: 13,
      weightedSum: 12.8,
    },
  ],
};

describe('Guardrails visuales de la Vista CIS', () => {
  it('muestra semáforo rojo y bloquea porcentajes por defecto cuando n < 50', () => {
    const onClear = vi.fn();
    render(
      <>
        <SampleGuardrailBadge analysis={smallSample} weightMode="rw" />
        <CisVoteChart analysis={smallSample} activeYear="2026" onClearFilters={onClear} />
      </>,
    );

    expect(screen.getByText(/Muestra insuficiente \(n < 50\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Porcentajes bloqueados por muestra insuficiente/i)).toBeInTheDocument();

    // Permite desbloquear con marca de agua solo para inspección técnica
    fireEvent.click(screen.getByRole('button', { name: /Mostrar solo para inspección técnica/i }));
    expect(screen.getByText(/MARCA DE AGUA TÉCNICA/i)).toBeInTheDocument();
  });
});
