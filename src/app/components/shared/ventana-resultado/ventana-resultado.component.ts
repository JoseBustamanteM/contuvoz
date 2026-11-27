import {
  Component,
  ElementRef,
  afterNextRender,
  input,
  output,
  viewChild,
} from '@angular/core';

export type TipoResultado = 'exito' | 'fallo' | 'repetir';

let siguienteId = 0;

/**
 * Ventana grande con el resultado de un intento, la misma en todas las
 * actividades: "¡Excelente, lo lograste!" o "¡Sigamos intentándolo, tú
 * puedes!". Va en el centro de la pantalla, sobre todo lo demás, para que el
 * niño no se la pierda (antes el resultado salía en un texto chico).
 *
 * - Un botón principal (recibe el foco) y, si se pide, uno secundario.
 * - Una imagen opcional: lo que se ponga dentro con el atributo `visual`.
 * - Si es `cerrable`, también se cierra con la X, con Escape o tocando afuera.
 */
@Component({
  selector: 'app-ventana-resultado',
  standalone: true,
  templateUrl: './ventana-resultado.component.html',
  styleUrl: './ventana-resultado.component.scss',
  host: { '(document:keydown.escape)': 'alEscape()' },
})
export class VentanaResultadoComponent {
  tipo = input<TipoResultado>('exito');
  emoji = input('');
  titulo = input.required<string>();
  detalle = input<string | null>(null);
  principal = input.required<string>();
  secundario = input<string | null>(null);
  cerrable = input(false);

  accionPrincipal = output<void>();
  accionSecundaria = output<void>();
  cerrar = output<void>();

  readonly idTitulo = `ventana-resultado-${siguienteId++}`;

  private botonPrincipal = viewChild<ElementRef<HTMLButtonElement>>('botonPrincipal');

  constructor() {
    // El botón principal recibe el foco: con teclado o lector de pantalla no
    // hay que buscarlo, y Enter hace lo esperado.
    afterNextRender(() => this.botonPrincipal()?.nativeElement.focus({ preventScroll: true }));
  }

  alEscape() {
    if (this.cerrable()) this.cerrar.emit();
  }

  alTocarFondo() {
    if (this.cerrable()) this.cerrar.emit();
  }
}
