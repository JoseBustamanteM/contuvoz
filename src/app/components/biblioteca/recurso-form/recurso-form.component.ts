import {
  ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, input, output, signal,
} from '@angular/core';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { BibliotecaService } from '../../../services/biblioteca.service';
import { ClaveTema, MAX_MB_PDF, Recurso, TEMAS } from '../../../interfaces/biblioteca.interface';
import { PortadaComponent } from '../portada/portada.component';
import { achicarImagen } from './achicar-imagen';

/** Subir un recurso nuevo o editar uno que existe (`recurso`). */
@Component({
  selector: 'app-recurso-form',
  imports: [PortadaComponent],
  templateUrl: './recurso-form.component.html',
  styleUrl: './recurso-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecursoFormComponent implements OnInit, OnDestroy {
  private biblioteca = inject(BibliotecaService);

  recurso = input<Recurso | null>(null);
  /** Tema elegido de antemano: el que se estaba mirando. */
  temaInicial = input<ClaveTema | null>(null);
  /** Lo sube un Administrador: lo verán los niños de todos los colegios. */
  paraTodos = input(false);

  guardado = output<Recurso>();
  cancelar = output<void>();

  readonly temas = TEMAS;
  readonly maxMb = MAX_MB_PDF;

  titulo = signal('');
  descripcion = signal('');
  descripcionImagen = signal('');
  tema = signal<ClaveTema | ''>('');

  /** Imagen elegida ahora, ya achicada, y su object URL para la muestra. */
  private imagen = signal<Blob | null>(null);
  urlNueva = signal<string | null>(null);
  pdf = signal<File | null>(null);
  quitarImagen = signal(false);
  quitarPdf = signal(false);

  preparandoImagen = signal(false);
  /** 0 a 100 mientras se envía; null si no se está enviando. */
  avance = signal<number | null>(null);
  error = signal<string | null>(null);

  /** La imagen que ya tenía el recurso y sigue puesta. */
  imagenActual = computed(() => {
    const r = this.recurso();
    return r?.tieneImagen && !this.quitarImagen() && !this.urlNueva() ? r : null;
  });
  hayImagen = computed(() => !!this.urlNueva() || !!this.imagenActual());
  hayPdf = computed(() => !!this.pdf() || (!!this.recurso()?.tienePdf && !this.quitarPdf()));
  nombrePdf = computed(() => this.pdf()?.name ?? 'PDF actual');

  ngOnInit() {
    const r = this.recurso();
    this.titulo.set(r?.titulo ?? '');
    this.descripcion.set(r?.descripcion ?? '');
    this.descripcionImagen.set(r?.descripcionImagen ?? '');
    this.tema.set(r ? (r.tema ?? '') : (this.temaInicial() ?? ''));
  }

  ngOnDestroy() {
    this.ponerImagen(null);
  }

  valor(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  elegirTema(e: Event) {
    this.tema.set(this.valor(e) as ClaveTema | '');
  }

  async elegirImagen(e: Event) {
    const archivo = this.archivoDe(e);
    if (!archivo) return;
    this.error.set(null);
    this.preparandoImagen.set(true);
    try {
      this.ponerImagen(await achicarImagen(archivo));
    } catch {
      this.error.set('No pudimos leer esa imagen. Prueba con una foto JPG o PNG.');
    } finally {
      this.preparandoImagen.set(false);
    }
  }

  elegirPdf(e: Event) {
    const archivo = this.archivoDe(e);
    if (!archivo) return;
    if (archivo.type !== 'application/pdf' && !/\.pdf$/i.test(archivo.name)) {
      this.error.set('Ese archivo no es un PDF.');
    } else if (archivo.size > MAX_MB_PDF * 1024 * 1024) {
      this.error.set(`Ese PDF pesa más de ${MAX_MB_PDF} MB. Prueba con uno más liviano.`);
    } else {
      this.error.set(null);
      this.pdf.set(archivo);
    }
  }

  sacarImagen() {
    this.ponerImagen(null);
    this.quitarImagen.set(true);
  }

  sacarPdf() {
    this.pdf.set(null);
    this.quitarPdf.set(true);
  }

  guardar(e: Event) {
    e.preventDefault();
    if (this.avance() !== null || this.preparandoImagen()) return;

    const falta = this.loQueFalta();
    this.error.set(falta);
    if (falta) return;

    const id = this.recurso()?.idArchivo ?? null;
    this.avance.set(0);
    this.biblioteca
      .guardar(
        {
          titulo: this.titulo().trim(),
          descripcion: this.descripcion().trim(),
          descripcionImagen: this.descripcionImagen().trim(),
          tema: this.tema(),
          imagen: this.imagen(),
          pdf: this.pdf(),
          quitarImagen: this.quitarImagen() && !this.imagen(),
          quitarPdf: this.quitarPdf() && !this.pdf(),
        },
        id,
      )
      .subscribe({
        next: (ev) => {
          if (ev.type === HttpEventType.UploadProgress && ev.total) {
            this.avance.set(Math.round((ev.loaded / ev.total) * 100));
          } else if (ev.type === HttpEventType.Response && ev.body) {
            if (id !== null) this.biblioteca.olvidarImagen(id);
            this.guardado.emit(ev.body);
          }
        },
        error: (err: HttpErrorResponse) => {
          this.avance.set(null);
          this.error.set(this.explicar(err));
        },
      });
  }

  private loQueFalta(): string | null {
    if (!this.titulo().trim()) return 'Falta el título.';
    if (!this.descripcionImagen().trim()) return 'Falta contar qué se ve en la imagen.';
    if (!this.hayImagen() && !this.hayPdf()) return 'Elige una imagen o un PDF.';
    return null;
  }

  private explicar(err: HttpErrorResponse): string {
    if (err.status === 0) return 'No hay conexión con el servidor. Lo que escribiste sigue aquí: inténtalo otra vez.';
    if (err.status === 413) return `Los archivos pesan demasiado. El PDF puede pesar hasta ${MAX_MB_PDF} MB.`;
    if (err.status === 404) return 'Este recurso ya no existe: alguien lo eliminó.';
    const mensaje = err.error?.message;
    if (err.status === 400 && mensaje) return Array.isArray(mensaje) ? mensaje[0] : mensaje;
    return 'No se pudo guardar. Inténtalo otra vez en un momento.';
  }

  private ponerImagen(imagen: Blob | null) {
    const anterior = this.urlNueva();
    if (anterior) URL.revokeObjectURL(anterior);
    this.imagen.set(imagen);
    this.urlNueva.set(imagen && URL.createObjectURL(imagen));
  }

  /** Limpia el campo para que elegir de nuevo el mismo archivo también avise. */
  private archivoDe(e: Event): File | null {
    const campo = e.target as HTMLInputElement;
    const archivo = campo.files?.[0] ?? null;
    campo.value = '';
    return archivo;
  }
}
