import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache, fetchJsonStrict } from './dataLoader';

describe('dataLoader (Vercel-ready)', () => {
  beforeEach(() => {
    clearDataCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('falla limpiamente si el endpoint devuelve HTML en lugar de JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html><body>SPA fallback</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
      ),
    );

    await expect(fetchJsonStrict('sections_2026.json')).rejects.toThrow(/se esperaba JSON/i);
  });

  it('añade parámetro ?v= de cache-busting y cachea respuestas JSON válidas', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchJsonStrict<{ ok: boolean }>('manifest.json', '2026-11-29T23:30:00Z');
    const second = await fetchJsonStrict<{ ok: boolean }>('manifest.json', '2026-11-29T23:30:00Z');

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('?v=2026-11-29T23%3A30%3A00Z');
  });
});
