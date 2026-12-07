import { TestBed } from '@angular/core/testing';
import { MirrorShell } from './mirror-shell';

describe('MirrorShell', () => {
  it('renders the empty mirror with its four regions', async () => {
    const fixture = TestBed.createComponent(MirrorShell);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const regions = Array.from(el.querySelectorAll('[data-region]')).map((r) =>
      r.getAttribute('data-region'),
    );
    expect(regions).toEqual(['top-left', 'top-right', 'middle', 'bottom']);
    // Empty shell: no widget content yet.
    expect(el.textContent?.trim()).toBe('');
  });
});
