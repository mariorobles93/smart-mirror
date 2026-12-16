import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { CommandResult } from '@contracts/remote';
import {
  CommandRegistryService,
  SPOKEN_ERROR,
  SPOKEN_NOT_SUPPORTED,
  SPOKEN_TIMEOUT,
  registerCommand,
  type CommandArgs,
} from './command-registry.service';

const ok: CommandResult = { ok: true };

function setup() {
  TestBed.configureTestingModule({});
  return TestBed.inject(CommandRegistryService);
}

describe('CommandRegistryService', () => {
  afterEach(() => vi.useRealTimers());

  it('AC1: a GET_WEATHER intent calls the weather handler with the slots', async () => {
    const registry = setup();
    const handler = vi.fn<(args: CommandArgs) => Promise<CommandResult>>(async () => ({
      ok: true,
      spoken: 'Sunny',
    }));
    registry.register('weather.show', handler);

    const result = await registry.dispatchIntent({
      name: 'GET_WEATHER',
      slots: { day: 'tomorrow', location: 'Paris' },
      confidence: 0.95,
    });

    expect(handler).toHaveBeenCalledWith({ day: 'tomorrow', location: 'Paris' });
    expect(result).toEqual({ ok: true, spoken: 'Sunny' });
  });

  it('dispatch passes args straight to the handler, defaulting to {}', async () => {
    const registry = setup();
    const handler = vi.fn(async () => ok);
    registry.register('media.volume', handler);

    await registry.dispatch('media.volume', { level: 0.4 });
    await registry.dispatch('media.volume');

    expect(handler).toHaveBeenNthCalledWith(1, { level: 0.4 });
    expect(handler).toHaveBeenNthCalledWith(2, {});
  });

  it('AC2: with no handler, dispatch returns a "not supported" result', async () => {
    const registry = setup();

    const result = await registry.dispatch('home.scene', { scene: 'movie' });

    expect(result).toEqual({ ok: false, message: 'not-supported', spoken: SPOKEN_NOT_SUPPORTED });
    expect(registry.lastFailure()?.reason).toBe('not-supported');
  });

  it('AC2: an intent with no mapped command is "not supported"', async () => {
    const registry = setup();

    const result = await registry.dispatchIntent({ name: 'UNKNOWN', slots: {}, confidence: 0 });

    expect(result.ok).toBe(false);
    expect(result.spoken).toBe(SPOKEN_NOT_SUPPORTED);
    expect(registry.lastFailure()?.target).toBe('UNKNOWN');
  });

  it('AC3: a rejecting handler is caught and given a friendly spoken message', async () => {
    const registry = setup();
    registry.register('news.read', async () => {
      throw new Error('upstream 500');
    });

    const result = await registry.dispatch('news.read');

    expect(result).toEqual({ ok: false, message: 'error', spoken: SPOKEN_ERROR });
    expect(registry.lastFailure()).toEqual({
      target: 'news.read',
      reason: 'error',
      message: 'upstream 500',
    });
  });

  it('AC3: a handler that throws synchronously is caught too', async () => {
    const registry = setup();
    registry.register('media.pause', () => {
      throw new Error('boom');
    });

    await expect(registry.dispatch('media.pause')).resolves.toMatchObject({
      ok: false,
      spoken: SPOKEN_ERROR,
    });
  });

  it('one failing handler does not affect other commands', async () => {
    const registry = setup();
    registry.register('media.play', async () => Promise.reject(new Error('x')));
    registry.register('media.next', async () => ok);

    await registry.dispatch('media.play');

    await expect(registry.dispatch('media.next')).resolves.toEqual(ok);
  });

  it('a duplicate registration throws unless replace is set', async () => {
    const registry = setup();
    registry.register('weather.show', async () => ({ ok: true, message: 'first' }));

    expect(() => registry.register('weather.show', async () => ok)).toThrowError(
      /already registered/,
    );

    registry.register('weather.show', async () => ({ ok: true, message: 'second' }), {
      replace: true,
    });
    await expect(registry.dispatch('weather.show')).resolves.toEqual({
      ok: true,
      message: 'second',
    });
  });

  it('a slow handler times out with a friendly message', async () => {
    vi.useFakeTimers();
    const registry = setup();
    registry.timeoutMs = 1000;
    registry.register('news.read', () => new Promise<CommandResult>(() => undefined));

    const pending = registry.dispatch('news.read');
    await vi.advanceTimersByTimeAsync(1000);

    await expect(pending).resolves.toEqual({
      ok: false,
      message: 'timeout',
      spoken: SPOKEN_TIMEOUT,
    });
  });

  it('the unregister function removes only its own handler', async () => {
    const registry = setup();
    const first = async () => ({ ok: true, message: 'first' });
    const second = async () => ({ ok: true, message: 'second' });
    const unregisterFirst = registry.register('weather.show', first);
    registry.register('weather.show', second, { replace: true });

    unregisterFirst();
    expect(registry.has('weather.show')).toBe(true);

    registry.unregister('weather.show', second);
    expect(registry.has('weather.show')).toBe(false);
  });

  it('registerCommand unregisters when the component is destroyed', async () => {
    @Component({ selector: 'app-weather-host', template: '' })
    class WeatherHost {
      constructor() {
        registerCommand('weather.show', async () => ok);
      }
    }
    const registry = setup();

    const fixture = TestBed.createComponent(WeatherHost);
    expect(registry.has('weather.show')).toBe(true);

    fixture.destroy();
    expect(registry.has('weather.show')).toBe(false);
    await expect(registry.dispatch('weather.show')).resolves.toMatchObject({ ok: false });
  });
});
