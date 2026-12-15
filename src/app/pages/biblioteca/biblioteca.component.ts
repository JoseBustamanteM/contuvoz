import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Location, NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { BibliotecaService } from '../../services/biblioteca.service';
import { ClaveTema, Recurso, TEMAS } from '../../interfaces/biblioteca.interface';
import { Rol } from '../../interfaces/rol.enum';
import { PortadaComponent } from '../../components/biblioteca/portada/portada.component';
import { RecursoFormComponent } from '../../components/biblioteca/recurso-form/recurso-form.component';
import { LectorPdfComponent } from '../../components/biblioteca/lector-pdf/lector-pdf.component';
import { VentanaDirective } from '../../components/biblioteca/ventana.directive';

const PUEDEN_SUBIR: readonly number[] = [Rol.ADMINISTRADOR, Rol.ADMIN_COLEGIO, Rol.PROFESOR];
const TODO = 'todo';
const MS_AVISO = 3000;

/** Formas de pantalla (las mismas del .scss) y tarjetas que caben en cada una:
 *  4 × 2 en horizontal, 2 × 3 en vertical y 4 × 1 en un celular acostado. */
const VERTICAL = '(max-aspect-ratio: 4/5)';
const BAJA = '(max-height: 480px) and (min-aspect-ratio: 4/5)';

/**
 * Biblioteca del colegio: se elige un tema, luego un recurso, y se abre en
 * grande o se lee su PDF. Los adultos además suben, editan y eliminan.
 *
 * Dónde está el usuario vive en la dirección (?tema=senas&recurso=12), así el
 * botón "atrás" del celular vuelve un paso en vez de salir de la biblioteca:
 *
 *   (nada)            temas
 *   ?tema=            recursos de un tema ("todo" = todos)
 *   &recurso=         un recurso abierto; con &ver=pdf, su PDF
 *   &subir=1          formulario nuevo · &editar=ID, formulario de uno
 */
@Component({
  selector: 'app-biblioteca',
  imports: [NgTemplateOutlet, PortadaComponent, RecursoFormComponent, LectorPdfComponent, VentanaDirective],
  providers: [BibliotecaService],
  templateUrl: './biblioteca.component.html',
  styleUrl: './biblioteca.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BibliotecaComponent implements OnInit {
  private biblioteca = inject(BibliotecaService);
  private auth = inject(AuthService);
  private ruta = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);

  readonly temas = [...TEMAS, { clave: TODO, nombre: 'Todo', img: null }];

  recursos = signal<Recurso[]>([]);
  cargando = signal(true);
  error = signal(false);

  private params = toSignal(this.ruta.queryParamMap, { requireSync: true });

  puedeSubir = computed(() => PUEDEN_SUBIR.includes(this.auth.usuario()?.idRol ?? 0));

  /** Lo que sube o edita ahora lo ven todos los colegios (es de un Administrador). */
  paraTodos = computed(() => {
    const r = this.editando();
    return r ? r.colegio === null : this.auth.usuario()?.idRol === Rol.ADMINISTRADOR;
  });

  tema = computed(() => this.temas.find((t) => t.clave === this.params().get('tema')) ?? null);
  /** El tema abierto, si es uno de verdad (no "Todo"). */
  claveTema = computed(() => {
    const clave = this.tema()?.clave;
    return clave && clave !== TODO ? (clave as ClaveTema) : null;
  });
  abierto = computed(() => this.porId('recurso'));
  leyendo = computed(() => (this.params().get('ver') === 'pdf' && this.abierto()?.tienePdf ? this.abierto() : null));

  editando = computed(() => {
    const r = this.porId('editar');
    return r?.puedeCambiar ? r : null;
  });
  formulario = computed(() => (this.puedeSubir() && this.params().has('subir')) || !!this.editando());

  // ── Recursos del tema, por páginas ──
  private porPagina = signal(8);
  delTema = computed(() => {
    const clave = this.claveTema();
    return clave ? this.recursos().filter((r) => r.tema === clave) : this.recursos();
  });
  paginas = computed(() => Math.max(1, Math.ceil(this.delTema().length / this.porPagina())));
  private paginaPedida = signal(0);
  pagina = computed(() => Math.min(this.paginaPedida(), this.paginas() - 1));
  visibles = computed(() => {
    const n = this.porPagina();
    return this.delTema().slice(this.pagina() * n, (this.pagina() + 1) * n);
  });
  columnas = computed(() => Math.min(4, Math.max(1, this.visibles().length)));

  confirmando = signal(false);
  eliminando = signal(false);
  errorEliminar = signal<string | null>(null);

  aviso = signal<string | null>(null);
  private timerAviso?: ReturnType<typeof setTimeout>;

  constructor() {
    const vertical = window.matchMedia(VERTICAL);
    const baja = window.matchMedia(BAJA);
    const alCambiar = () => this.porPagina.set(vertical.matches ? 6 : baja.matches ? 4 : 8);
    alCambiar();
    for (const m of [vertical, baja]) m.addEventListener('change', alCambiar);
    inject(DestroyRef).onDestroy(() => {
      for (const m of [vertical, baja]) m.removeEventListener('change', alCambiar);
      clearTimeout(this.timerAviso);
    });
  }

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.cargando.set(true);
    this.error.set(false);
    this.biblioteca.listar().subscribe({
      next: (r) => {
        this.recursos.set(r);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set(true);
        this.cargando.set(false);
      },
    });
  }

  // ── Navegación ───────────────────────────────────────────

  abrirTema(clave: string) {
    this.paginaPedida.set(0);
    this.ir({ tema: clave });
  }
  abrir(r: Recurso) { this.ir({ tema: this.tema()?.clave, recurso: r.idArchivo }); }
  verPdf(r: Recurso) { this.ir({ tema: this.tema()?.clave, recurso: r.idArchivo, ver: 'pdf' }); }
  subir() { this.ir({ tema: this.tema()?.clave, subir: 1 }); }
  editar(r: Recurso) { this.ir({ tema: this.tema()?.clave, editar: r.idArchivo }); }

  cancelarFormulario() {
    const r = this.editando();
    if (r) this.volverAlRecurso(r);
    else this.verRecursos();
  }

  verTemas() { this.volver({}); }
  verRecursos() { this.volver({ tema: this.tema()?.clave }); }
  volverAlRecurso(r: Recurso) { this.volver({ tema: this.tema()?.clave, recurso: r.idArchivo }); }

  pasar(paso: number) {
    const total = this.paginas();
    this.paginaPedida.set((this.pagina() + paso + total) % total);
  }

  /** Un paso adelante. La marca dice que el paso anterior es de aquí mismo. */
  private ir(queryParams: Params) {
    this.limpiarPregunta();
    void this.router.navigate([], { relativeTo: this.ruta, queryParams, state: { desdeBiblioteca: true } });
  }

  /** Un paso atrás, como el botón del navegador: así "atrás" no reabre lo que
   *  se acaba de cerrar. Si se llegó por un enlace directo, no hay paso
   *  anterior y se va a `destino`. */
  private volver(destino: Params) {
    this.limpiarPregunta();
    const estado = this.location.getState() as { desdeBiblioteca?: boolean } | null;
    if (estado?.desdeBiblioteca) this.location.back();
    else this.reemplazar(destino);
  }

  private reemplazar(queryParams: Params) {
    void this.router.navigate([], { relativeTo: this.ruta, queryParams, replaceUrl: true });
  }

  private limpiarPregunta() {
    this.confirmando.set(false);
    this.errorEliminar.set(null);
  }

  // ── Cambios ──────────────────────────────────────────────

  alGuardar(r: Recurso) {
    const era = this.recursos().some((x) => x.idArchivo === r.idArchivo);
    this.recursos.update((l) =>
      era ? l.map((x) => (x.idArchivo === r.idArchivo ? r : x)) : [r, ...l],
    );
    this.paginaPedida.set(0);
    this.reemplazar({ tema: r.tema ?? TODO });
    this.avisar(era ? 'Cambios guardados' : 'Recurso subido');
  }

  eliminar(r: Recurso) {
    if (this.eliminando()) return;
    this.eliminando.set(true);
    this.errorEliminar.set(null);
    this.biblioteca.eliminar(r.idArchivo).subscribe({
      next: () => {
        this.eliminando.set(false);
        this.biblioteca.olvidarImagen(r.idArchivo);
        this.recursos.update((l) => l.filter((x) => x.idArchivo !== r.idArchivo));
        this.verRecursos();
        this.avisar('Recurso eliminado');
      },
      error: () => {
        this.eliminando.set(false);
        this.errorEliminar.set('No se pudo eliminar. Inténtalo otra vez.');
      },
    });
  }

  private avisar(texto: string) {
    this.aviso.set(texto);
    clearTimeout(this.timerAviso);
    this.timerAviso = setTimeout(() => this.aviso.set(null), MS_AVISO);
  }

  private porId(param: string): Recurso | null {
    const id = Number(this.params().get(param));
    return (id && this.recursos().find((r) => r.idArchivo === id)) || null;
  }
}
