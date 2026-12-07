import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ErrorHandler,
  ViewContainerRef,
  afterEveryRender,
  inject,
  input,
  output,
  type ComponentRef,
  type OnInit,
} from '@angular/core';
import type { MirrorWidget } from './zones';

/**
 * Hosts one widget and keeps its failures to itself (U-02 AC3). Angular has no error boundaries:
 * an error thrown while rendering one view stops the rest of that render pass. So the widget's
 * view is detached from the page's change detection and checked here, inside try/catch, after
 * every render. A widget that fails to load, to start or to render is removed, the error goes to
 * the app's ErrorHandler once, and `failed` lets the shell collapse its zone.
 */
@Component({
  selector: 'app-widget-host',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-widget]': 'widget().id' },
})
export class WidgetHost implements OnInit {
  readonly widget = input.required<MirrorWidget>();
  readonly failed = output<unknown>();

  readonly #vcr = inject(ViewContainerRef);
  readonly #errors = inject(ErrorHandler);
  #ref: ComponentRef<unknown> | null = null;
  #dead = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#dead = true;
      this.#ref?.destroy();
    });
    afterEveryRender({ write: () => this.#check() });
  }

  ngOnInit(): void {
    void this.#create();
  }

  async #create(): Promise<void> {
    let component;
    try {
      component = await this.widget().load();
    } catch (err) {
      this.#fail(err);
      return;
    }
    if (this.#dead) return;
    try {
      this.#ref = this.#vcr.createComponent(component);
      this.#ref.changeDetectorRef.detach();
      this.#ref.changeDetectorRef.detectChanges();
    } catch (err) {
      this.#fail(err);
    }
  }

  /** Renders the widget if it has changes; a throw removes it instead of breaking the page. */
  #check(): void {
    if (!this.#ref || this.#dead) return;
    try {
      this.#ref.changeDetectorRef.detectChanges();
    } catch (err) {
      this.#fail(err);
    }
  }

  #fail(err: unknown): void {
    if (this.#dead) return;
    this.#dead = true;
    this.#ref?.destroy();
    this.#ref = null;
    this.#vcr.clear();
    this.#errors.handleError(err);
    this.failed.emit(err);
  }
}
