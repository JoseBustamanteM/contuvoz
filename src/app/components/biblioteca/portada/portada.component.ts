import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { BibliotecaService } from '../../../services/biblioteca.service';
import { Recurso } from '../../../interfaces/biblioteca.interface';

/**
 * La imagen de un recurso. Sin imagen (o si no se pudo cargar), muestra en su
 * lugar el texto que la describe, como una hoja escrita.
 */
@Component({
  selector: 'app-portada',
  template: `
    @if (url(); as u) {
      <img [src]="u" [alt]="recurso().descripcionImagen" />
    } @else if (cargando()) {
      <span class="sk" aria-hidden="true"></span>
    } @else {
      <span class="texto">{{ recurso().descripcionImagen }}</span>
    }
  `,
  styleUrl: './portada.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortadaComponent {
  private biblioteca = inject(BibliotecaService);

  recurso = input.required<Recurso>();

  url = signal<string | null>(null);
  cargando = signal(false);

  constructor() {
    effect((alLimpiar) => {
      const { idArchivo, tieneImagen } = this.recurso();
      let vigente = true;
      alLimpiar(() => (vigente = false));

      this.url.set(null);
      this.cargando.set(tieneImagen);
      if (!tieneImagen) return;

      this.biblioteca.imagen(idArchivo).then(
        (u) => {
          if (!vigente) return;
          this.url.set(u);
          this.cargando.set(false);
        },
        () => vigente && this.cargando.set(false),
      );
    });
  }
}
