import { BOOTSTRAP_RELOAD_MS, reloadAfterBootstrapFailure } from './bootstrap-recovery';

describe('reloadAfterBootstrapFailure (F-02 AC2)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reloads within 30 s when the app fails to start', () => {
    vi.useFakeTimers();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = vi.fn();
    reloadAfterBootstrapFailure(new Error('boom'), {
      setTimeout: globalThis.setTimeout.bind(globalThis) as Window['setTimeout'],
      location: { reload },
    });

    expect(error).toHaveBeenCalled();
    vi.advanceTimersByTime(BOOTSTRAP_RELOAD_MS - 1);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledOnce();
    expect(BOOTSTRAP_RELOAD_MS).toBeLessThan(30_000);
  });
});
