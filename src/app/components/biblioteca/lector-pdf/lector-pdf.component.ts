import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input,
  output, signal, viewChild,
} from '@angular/core';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { BibliotecaService } from '../../../services/biblioteca.service';

/** Ancho máximo de la hoja agrandada, en píxeles. */
const ANCHO_GRANDE = 1100;

/**
 * Lee un PDF dentro de la app, una página a la vez. El navegador de muchos
 * celulares no puede mostrar un PDF incrustado (lo descarga), así que las
 * páginas se dibujan en un canvas con pdf.js.
 */
@Component({
  selector: 'app-lector-pdf',
  templateUrl: './lector-pdf.component.html',
  styleUrl: './lector-pdf.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.arrowleft)': 'mover(-1)',
    '(document:keydown.arrowright)': 'mover(1)',
  },
})
export class LectorPdfComponent {
  private biblioteca = inject(BibliotecaService);

  idArchivo = input.required<number>();
  titulo = input.required<string>();
  volver = output<void>();

  private hueco = viewChild.required<ElementRef<HTMLElement>>('hueco');
  private lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');

  private documento = signal<PDFDocumentProxy | null>(null);
  private tamano = signal({ ancho: 0, alto: 0 });

  error = signal(false);
  dibujada = signal(false);
  pagina = signal(1);
  grande = signal(false);
  total = computed(() => this.documento()?.numPages ?? 0);

  /** Cambia al reintentar o al salir: lo que llegue de un intento anterior se
   *  descarta. */
  private intento = 0;
  private worker?: Worker;
  private tarea?: RenderTask;

  constructor() {
    const destruir = inject(DestroyRef);

    effect((alLimpiar) => {
      const el = this.hueco().nativeElement;
      const observador = new ResizeObserver(() =>
        this.tamano.set({ ancho: el.clientWidth, alto: el.clientHeight }),
      );
      observador.observe(el);
      alLimpiar(() => observador.disconnect());
    });

    effect(() => void this.abrir(this.idArchivo()));
    effect(() => void this.dibujar());
    destruir.onDestroy(() => this.soltar());
  }

  mover(paso: number) {
    const p = this.pagina() + paso;
    if (p < 1 || p > this.total()) return;
    this.pagina.set(p);
    this.hueco().nativeElement.scrollTo({ top: 0 });
  }

  async abrir(id: number) {
    this.soltar();
    const intento = ++this.intento;
    this.error.set(false);
    this.dibujada.set(false);
    this.pagina.set(1);
    try {
      const [pdfjs, data] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        this.biblioteca.pdf(id),
      ]);
      if (intento !== this.intento) return;

      this.worker = new Worker(new URL('./pdf.worker', import.meta.url), { type: 'module' });
      const documento = await pdfjs.getDocument({
        data,
        worker: pdfjs.PDFWorker.create({ port: this.worker as never }),
        // Absolutas: el worker las pide desde su propia dirección.
        cMapUrl: new URL('pdfjs/cmaps/', document.baseURI).href,
        standardFontDataUrl: new URL('pdfjs/standard_fonts/', document.baseURI).href,
        wasmUrl: new URL('pdfjs/wasm/', document.baseURI).href,
      }).promise;
      if (intento === this.intento) this.documento.set(documento);
    } catch (e) {
      if (intento !== this.intento) return;
      console.error('No se pudo abrir el PDF', e);
      this.error.set(true);
    }
  }

  private async dibujar() {
    const doc = this.documento();
    const numero = this.pagina();
    const { ancho, alto } = this.tamano();
    const grande = this.grande();
    if (!doc || !ancho || !alto) return;

    const intento = this.intento;
    try {
      this.tarea?.cancel();
      const hoja = await doc.getPage(numero);
      // Mientras cargaba la hoja pudo cambiar la página o el tamaño.
      if (intento !== this.intento || numero !== this.pagina() || grande !== this.grande()) return;

      const base = hoja.getViewport({ scale: 1 });
      const entera = Math.min(ancho / base.width, alto / base.height);
      // Agrandada ocupa el ancho; si ya lo ocupaba (celular), crece igual y se
      // recorre con el dedo.
      const escala = grande
        ? Math.max(Math.min(ancho, ANCHO_GRANDE) / base.width, entera * 1.8)
        : entera;
      const densidad = Math.min(window.devicePixelRatio || 1, 2);
      const vista = hoja.getViewport({ scale: escala * densidad });

      // Se dibuja aparte y se cambia al terminar: mientras tanto sigue a la
      // vista la página anterior, en vez de una hoja en blanco.
      const borrador = document.createElement('canvas');
      borrador.width = Math.floor(vista.width);
      borrador.height = Math.floor(vista.height);
      this.tarea?.cancel();
      const tarea = (this.tarea = hoja.render({ canvas: borrador, viewport: vista }));
      await tarea.promise;
      if (tarea !== this.tarea) return;

      const lienzo = this.lienzo().nativeElement;
      lienzo.width = borrador.width;
      lienzo.height = borrador.height;
      lienzo.style.width = `${Math.floor(vista.width / densidad)}px`;
      lienzo.style.height = `${Math.floor(vista.height / densidad)}px`;
      lienzo.getContext('2d')!.drawImage(borrador, 0, 0);
      this.dibujada.set(true);
    } catch (e) {
      // Cancelar el dibujo anterior al pasar rápido de página es normal.
      if ((e as Error).name === 'RenderingCancelledException' || intento !== this.intento) return;
      console.error('No se pudo dibujar la página', e);
      this.error.set(true);
    }
  }

  private soltar() {
    this.intento++;
    this.tarea?.cancel();
    this.tarea = undefined;
    this.documento.set(null);
    this.worker?.terminate();
    this.worker = undefined;
  }
}
