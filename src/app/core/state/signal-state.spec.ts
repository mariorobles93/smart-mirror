import { SignalState } from './signal-state';

interface CounterState {
  count: number;
  label: string;
}

describe('SignalState', () => {
  it('exposes the initial state read-only', () => {
    const store = new SignalState<CounterState>({ count: 0, label: 'a' });
    expect(store.state()).toEqual({ count: 0, label: 'a' });
    expect('set' in store.state).toBe(false);
  });

  it('patches shallowly and keeps the other keys', () => {
    const store = new SignalState<CounterState>({ count: 0, label: 'a' });
    store.patch({ count: 2 });
    expect(store.state()).toEqual({ count: 2, label: 'a' });
  });

  it('recomputes selected values when the state changes', () => {
    const store = new SignalState<CounterState>({ count: 1, label: 'a' });
    const doubled = store.select((s) => s.count * 2);
    expect(doubled()).toBe(2);
    store.update((s) => ({ ...s, count: s.count + 1 }));
    expect(doubled()).toBe(4);
    store.set({ count: 10, label: 'b' });
    expect(doubled()).toBe(20);
  });
});
