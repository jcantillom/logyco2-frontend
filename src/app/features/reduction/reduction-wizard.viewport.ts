import { Injectable, computed, signal } from '@angular/core';

/** Ventana que ve la persona: ancho y alto en px. */
export interface WizardViewport {
  readonly width: number;
  readonly height: number;
}

/** Desde este alto del diálogo se suma contenido extra (composición, tabla de años…); por debajo de `COMPACT` se recorta. */
export const WIZARD_TALL_FROM_PX = 760;
export const WIZARD_COMPACT_BELOW_PX = 640;
const FALLBACK: WizardViewport = { width: 1280, height: 800 };
const MARGIN_PX = 24;
const MAX_HEIGHT = { normal: 700, tall: 800 } as const;
const MAX_WIDTH = { normal: 920, tall: 1040 } as const;
const TALL_VIEWPORT_PX = 900;
const MIN_SIDE_PX = 280;

export type WizardTier = 'compact' | 'normal' | 'tall';

/** Un número finito y positivo; cualquier otra cosa (texto, `NaN`, 0) no es una medida. */
const measure = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

/** Medidas del diálogo para una ventana: nunca más grande que ella (alto − margen) y más alto en ventanas altas. */
export function wizardSize(viewport: WizardViewport): { readonly width: number; readonly height: number; readonly tier: WizardTier } {
  const tall = viewport.height >= TALL_VIEWPORT_PX;
  const height = Math.max(MIN_SIDE_PX, Math.min(viewport.height - MARGIN_PX, tall ? MAX_HEIGHT.tall : MAX_HEIGHT.normal));
  const width = Math.max(MIN_SIDE_PX, Math.min(viewport.width - 32, tall ? MAX_WIDTH.tall : MAX_WIDTH.normal));

  return { width, height, tier: height < WIZARD_COMPACT_BELOW_PX ? 'compact' : height >= WIZARD_TALL_FROM_PX ? 'tall' : 'normal' };
}

/**
 * Tamaño de la ventana para el asistente. Lo mide el propio asistente (`measure`); si no hay una medida válida (sin `window`, 0, texto) queda la última o 1280×800.
 * Se puede inyectar otro valor con `set` (pruebas y marcos que no son la ventana).
 */
@Injectable({ providedIn: 'root' })
export class WizardViewportService {
  private readonly current = signal<WizardViewport>(FALLBACK);

  readonly viewport = this.current.asReadonly();
  readonly size = computed(() => wizardSize(this.current()));

  set(width: unknown, height: unknown): void {
    const w = measure(width);
    const h = measure(height);

    if (w !== null && h !== null) this.current.set({ width: w, height: h });
  }

  measure(): void {
    if (typeof window !== 'undefined') this.set(window.innerWidth, window.innerHeight);
  }
}
