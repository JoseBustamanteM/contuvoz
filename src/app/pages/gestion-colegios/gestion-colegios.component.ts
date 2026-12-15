import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ColegiosService } from '../../services/colegios.service';
import { Colegio } from '../../interfaces/colegio.interface';
import { PestanasAdminComponent } from '../../components/gestion-usuarios/pestanas-admin/pestanas-admin.component';

const MS_AVISO_EXITO = 3500;

/** Colegios de la app. Solo para el Administrador (administradorGuard). */
@Component({
  selector: 'app-gestion-colegios',
  imports: [PestanasAdminComponent],
  templateUrl: './gestion-colegios.component.html',
  // Mismo aspecto que Gestión de usuarios: es el mismo panel.
  styleUrls: ['../gestion-usuarios/gestion-usuarios.component.scss', './gestion-colegios.component.scss'],
  host: { '(document:keydown.escape)': 'cerrar()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GestionColegiosComponent implements OnInit {
  private servicio = inject(ColegiosService);

  colegios = signal<Colegio[]>([]);
  cargando = signal(true);
  errorCarga = signal(false);
  exito = signal<string | null>(null);

  /** Ventana abierta: formulario (colegio null = nuevo) o eliminar. */
  ventana = signal<{ tipo: 'formulario' | 'eliminar'; colegio: Colegio | null } | null>(null);
  guardando = signal(false);
  error = signal<string | null>(null);

  nombre = signal('');
  direccion = signal('');
  especial = signal(false);

  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  ngOnInit() {
    this.cargar();
  }

  cargar() {
    this.errorCarga.set(false);
    this.servicio.listar().subscribe({
      next: (lista) => {
        this.colegios.set(lista);
        this.cargando.set(false);
      },
      error: () => {
        this.errorCarga.set(true);
        this.cargando.set(false);
      },
    });
  }

  abrirFormulario(colegio: Colegio | null) {
    this.nombre.set(colegio?.nomColegio ?? '');
    this.direccion.set(colegio?.direccion ?? '');
    this.especial.set(colegio?.especial ?? false);
    this.error.set(null);
    this.ventana.set({ tipo: 'formulario', colegio });
  }

  pedirEliminar(colegio: Colegio) {
    this.error.set(null);
    this.ventana.set({ tipo: 'eliminar', colegio });
  }

  cerrar() {
    if (!this.guardando()) this.ventana.set(null);
  }

  guardar(evento: Event) {
    evento.preventDefault();
    const nombre = this.nombre().trim();
    if (!nombre) {
      this.error.set('Escribe el nombre del colegio.');
      return;
    }
    const datos = { nombre, direccion: this.direccion().trim(), especial: this.especial() };
    const colegio = this.ventana()?.colegio;
    this.enviar(
      colegio ? this.servicio.editar(colegio.idColegio, datos) : this.servicio.crear(datos),
      colegio ? 'Cambios guardados.' : `${nombre} quedó creado. Ya puedes agregarle usuarios.`,
    );
  }

  eliminar(colegio: Colegio) {
    this.enviar(this.servicio.eliminar(colegio.idColegio), `${colegio.nomColegio} fue eliminado.`);
  }

  valor(evento: Event): string {
    return (evento.target as HTMLInputElement).value;
  }

  private enviar(peticion: ReturnType<ColegiosService['crear']>, aviso: string) {
    if (this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.ventana.set(null);
        this.exito.set(aviso);
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.exito.set(null), MS_AVISO_EXITO);
        this.cargar();
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        const mensaje = err.error?.message;
        this.error.set(
          Array.isArray(mensaje) ? mensaje.join('. ')
          : typeof mensaje === 'string' && err.status < 500 ? mensaje
          : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.',
        );
      },
    });
  }
}
