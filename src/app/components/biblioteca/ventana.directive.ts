import { Directive, ElementRef, afterNextRender, inject, output } from '@angular/core';

/**
 * Abre un <dialog> como ventana: el navegador deja el foco adentro, bloquea lo
 * de atrás y avisa con Escape. También se cierra tocando fuera.
 */
@Directive({
  selector: 'dialog[appVentana]',
  host: {
    '(cancel)': '$event.preventDefault(); cerrar.emit()',
    '(click)': '$event.target === el && cerrar.emit()',
  },
})
export class VentanaDirective {
  readonly el = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
  cerrar = output<void>();

  constructor() {
    afterNextRender(() => this.el.showModal());
  }
}
