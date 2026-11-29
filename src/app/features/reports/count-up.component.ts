import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, viewChild } from '@angular/core';
import { COUNT_UP_MS, tweenValue } from './reports-chart.model';
import { REDUCED_MOTION } from './reports-motion';

/**
 * Cifra que «cuenta» hasta su valor al cargar y al cambiar (con `transform`/opacidad no se puede, así que escribe el texto con `requestAnimationFrame`, sin
 * pasar por la detección de cambios). El valor final siempre está en el texto para lector de pantalla (`sr-only`) y, con movimiento reducido o sin
 * `requestAnimationFrame`, la cifra visible es la final desde el primer pintado.
 */
@Component({
  selector: 'app-count-up',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span #visible aria-hidden="true"></span><span class="sr-only">{{ format()(value()) }}</span>`,
})
export class CountUpComponent {
  readonly value = input.required<number>();
  readonly format = input.required<(value: number) => string>();

  private readonly visible = viewChild<ElementRef<HTMLElement>>('visible');
  private readonly reduced = inject(REDUCED_MOTION);
  private shown: number | null = null;
  private frame = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
    effect(() => {
      const to = this.value();
      const format = this.format();
      const visible = this.visible()?.nativeElement;

      if (!visible) return;

      this.cancel();

      const from = this.shown ?? 0;

      if (this.reduced() || typeof requestAnimationFrame !== 'function' || !Number.isFinite(to) || from === to) {
        this.shown = to;
        visible.textContent = format(to);

        return;
      }

      const started = performance.now();
      const tick = (now: number): void => {
        const progress = (now - started) / COUNT_UP_MS;

        this.shown = tweenValue(from, to, progress);
        visible.textContent = format(progress >= 1 ? to : this.shown);

        if (progress < 1) this.frame = requestAnimationFrame(tick);
      };

      this.frame = requestAnimationFrame(tick);
    });
  }

  private cancel(): void {
    if (this.frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.frame);

    this.frame = 0;
  }
}
