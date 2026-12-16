import { TestBed } from '@angular/core/testing';
import { LocalStore } from './local-store';

describe('LocalStore', () => {
  beforeEach(() => localStorage.clear());

  it('writes, reads and removes values in localStorage', () => {
    const store = TestBed.inject(LocalStore);
    expect(store.read('k')).toBeNull();
    expect(store.write('k', 'v')).toBe(true);
    expect(store.read('k')).toBe('v');
    expect(localStorage.getItem('k')).toBe('v');
    store.remove('k');
    expect(store.read('k')).toBeNull();
  });

  it('treats blocked storage as empty and reports failed writes', () => {
    const store = TestBed.inject(LocalStore);
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(store.read('k')).toBeNull();
    expect(store.write('k', 'v')).toBe(false);
    get.mockRestore();
    set.mockRestore();
  });
});
