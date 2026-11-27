import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { AvisoModoPracticaComponent } from '../../components/shared/aviso-modo-practica/aviso-modo-practica.component';
import { ActividadesService } from '../../services/actividades.service';
import { sortearRonda, PalabraBanco } from '../../interfaces/banco-palabras';
import { Confusion, ResultadoUnePalabras } from '../../interfaces/une-palabras.interface';

const PARES_POR_RONDA = 5;
const UMBRAL_APROBADO = 80;

/** Colores de las cuerdas, uno por par (en el orden de las palabras). */
const COLORES_CUERDA = ['#3f9b3f', '#c99400', '#8e5626', '#f08c2e', '#25661f'];

/** Cuerda dibujada entre una palabra y su dibujo, en px del tablero. */
interface Cuerda {
  id: number;
  d: string;
  color: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** La cuerda que el niño va tirando con el dedo, en px del tablero. */
interface Arrastre {
  palabra: PalabraBanco;
  idPuntero: number;
  /** Donde nace la cuerda: el borde derecho del letrero. */
  x0: number;
  y0: number;
  /** Donde tocó el dedo al empezar. */
  inicioX: number;
  inicioY: number;
  /** Donde está el dedo ahora. */
  x: number;
  y: number;
  /** Si se movió lo suficiente para ser un arrastre (y no un toque). */
  movido: boolean;
}

/** Cuánto hay que mover el dedo (px) para que cuente como arrastre. */
const UMBRAL_ARRASTRE = 10;

/** Una tarjeta de la columna derecha (el dibujo). */
interface Dibujo {
  id: number;
  emoji: string;
  texto: string;
}

@Component({
  selector: 'une-page',
  standalone: true,
  imports: [AvisoModoPracticaComponent],
  templateUrl: './unePalabras.component.html',
  styleUrls: ['./unePalabras.component.scss'],
})
export class UnePalabrasComponent {
  private actividadesService = inject(ActividadesService);

  palabras = signal<PalabraBanco[]>([]);
  dibujos = signal<Dibujo[]>([]);

  /** Palabra tocada, esperando que se toque un dibujo. null = nada seleccionado. */
  seleccionada = signal<PalabraBanco | null>(null);

  /** ids de las palabras ya resueltas. */
  resueltas = signal<Set<number>>(new Set());

  /** id del dibujo que acaba de fallar, para pintarlo en rojo un instante. */
  errorEn = signal<number | null>(null);

  errores = signal(0);
  terminado = signal(false);
  guardando = signal(false);
  errorGuardado = signal(false);

  /** Palabras que ya tuvieron al menos un error. Sirve para no contarlas como
   *  acierto limpio aunque después se resuelvan bien. */
  private falladas = new Set<number>();

  /** Confusiones acumuladas, indexadas por "palabra→eligio". */
  private confusiones = new Map<string, Confusion>();

  /** Se fija al primer toque, no al abrir la página: mide el trabajo real. */
  private inicio: number | null = null;

  progreso = computed(() => this.resueltas().size);
  aciertosLimpios = computed(
    () => this.palabras().filter((p) => this.resueltas().has(p.id) && !this.falladas.has(p.id)).length,
  );

  // ── Cuerdas entre los pares unidos ───────────────────────
  private tablero = viewChild<ElementRef<HTMLElement>>('tablero');
  private palabrasEl = viewChildren<ElementRef<HTMLElement>>('palabraEl');
  private dibujosEl = viewChildren<ElementRef<HTMLElement>>('dibujoEl');
  /** Sube cada vez que el tablero cambia de tamaño, para volver a medir. */
  private medida = signal(0);

  cuerdas = signal<Cuerda[]>([]);
  cajaCuerdas = signal('0 0 100 100');

  // ── Unir con el dedo ──────────────────────────────────────
  // Lo principal es arrastrar: el niño pone el dedo en la palabra y tira la
  // cuerda hasta su dibujo (trabaja la motricidad). Sigue funcionando tocar
  // la palabra y después el dibujo, para quien le cueste arrastrar, y con
  // teclado (Enter en la palabra y en el dibujo).

  arrastre = signal<Arrastre | null>(null);
  /** El clic que el navegador manda después de un arrastre o toque con el
   *  dedo ya se atendió en pointerup: se ignora. Los clics de teclado sí pasan. */
  private ignorarClic = false;

  /** Curva suave entre dos puntos, como las cuerdas ya unidas. */
  curva(x1: number, y1: number, x2: number, y2: number): string {
    const m = (x1 + x2) / 2;
    return `M${x1} ${y1} C ${m} ${y1}, ${m} ${y2}, ${x2} ${y2}`;
  }

  empezarArrastre(evento: PointerEvent, palabra: PalabraBanco) {
    if (this.terminado() || this.resueltas().has(palabra.id) || !evento.isPrimary) return;
    const tablero = this.tablero()?.nativeElement;
    const letrero = evento.currentTarget as HTMLElement;
    if (!tablero) return;

    // Captura el dedo: los movimientos siguen llegando aunque salga del letrero.
    try {
      letrero.setPointerCapture(evento.pointerId);
    } catch {
      /* algún navegador no lo permite: el arrastre igual funciona sobre el letrero */
    }
    const t = tablero.getBoundingClientRect();
    const l = letrero.getBoundingClientRect();
    this.arrastre.set({
      palabra,
      idPuntero: evento.pointerId,
      x0: l.right - t.left,
      y0: l.top + l.height / 2 - t.top,
      inicioX: evento.clientX - t.left,
      inicioY: evento.clientY - t.top,
      x: evento.clientX - t.left,
      y: evento.clientY - t.top,
      movido: false,
    });
  }

  moverArrastre(evento: PointerEvent) {
    const a = this.arrastre();
    const tablero = this.tablero()?.nativeElement;
    if (!a || !tablero || evento.pointerId !== a.idPuntero) return;
    const t = tablero.getBoundingClientRect();
    const x = evento.clientX - t.left;
    const y = evento.clientY - t.top;
    const movido = a.movido || Math.hypot(x - a.inicioX, y - a.inicioY) > UMBRAL_ARRASTRE;
    if (movido && !a.movido) {
      // Empieza a tirar: la palabra queda elegida y los dibujos se ofrecen.
      this.inicio ??= performance.now();
      this.seleccionada.set(a.palabra);
      this.errorEn.set(null);
    }
    this.arrastre.set({ ...a, x, y, movido });
  }

  soltarArrastre(evento: PointerEvent) {
    const a = this.arrastre();
    if (!a || evento.pointerId !== a.idPuntero) return;
    this.arrastre.set(null);
    this.ignorarClic = true;

    if (!a.movido) {
      // Fue un toque: el modo de tocar palabra y después dibujo.
      this.tocarPalabra(a.palabra);
      return;
    }

    // ¿Dónde soltó el dedo? Si fue sobre un dibujo, se intenta unir.
    const debajo = document.elementFromPoint(evento.clientX, evento.clientY);
    const medallon = debajo?.closest<HTMLElement>('.medallon');
    const dibujo = medallon && this.dibujos().find((d) => String(d.id) === medallon.dataset['id']);
    if (dibujo && !this.resueltas().has(dibujo.id)) {
      this.seleccionada.set(a.palabra);
      this.tocarDibujo(dibujo);
    } else {
      // Soltó en otro lado: la cuerda vuelve y no cuenta como error.
      this.seleccionada.set(null);
    }
  }

  cancelarArrastre() {
    this.arrastre.set(null);
  }

  /** Clic en la palabra: solo los de teclado (los del dedo ya se atendieron). */
  alHacerClic(palabra: PalabraBanco) {
    if (this.ignorarClic) {
      this.ignorarClic = false;
      return;
    }
    this.tocarPalabra(palabra);
  }

  constructor() {
    this.nuevaRonda();

    // Las cuerdas se dibujan midiendo dónde quedaron las tarjetas: así calzan
    // en cualquier pantalla. Se recalculan al unir un par o al cambiar el
    // tamaño del tablero.
    let observador: ResizeObserver | null = null;
    let observado: HTMLElement | null = null;
    inject(DestroyRef).onDestroy(() => observador?.disconnect());

    afterRenderEffect({
      read: () => {
        const tablero = this.tablero()?.nativeElement;
        const resueltas = this.resueltas();
        this.medida();
        const palabras = this.palabrasEl();
        const dibujos = this.dibujosEl();
        if (!tablero) return;

        // Cada ronda crea un tablero nuevo: se observa el que esté en pantalla.
        if (observado !== tablero) {
          observador ??= new ResizeObserver(() => this.medida.update((n) => n + 1));
          if (observado) observador.unobserve(observado);
          observador.observe(tablero);
          observado = tablero;
        }

        const t = tablero.getBoundingClientRect();
        const buscar = (lista: readonly ElementRef<HTMLElement>[], id: number) =>
          lista.find((e) => e.nativeElement.dataset['id'] === String(id))?.nativeElement.getBoundingClientRect();

        const cuerdas: Cuerda[] = [];
        this.palabras().forEach((palabra, i) => {
          if (!resueltas.has(palabra.id)) return;
          const a = buscar(palabras, palabra.id);
          const b = buscar(dibujos, palabra.id);
          if (!a || !b) return;
          const x1 = a.right - t.left;
          const y1 = a.top + a.height / 2 - t.top;
          const x2 = b.left - t.left;
          const y2 = b.top + b.height / 2 - t.top;
          const m = (x1 + x2) / 2;
          cuerdas.push({
            id: palabra.id,
            d: `M${x1} ${y1} C ${m} ${y1}, ${m} ${y2}, ${x2} ${y2}`,
            color: COLORES_CUERDA[i % COLORES_CUERDA.length],
            x1,
            y1,
            x2,
            y2,
          });
        });

        this.cajaCuerdas.set(`0 0 ${t.width} ${t.height}`);
        this.cuerdas.set(cuerdas);
      },
    });
  }

  nuevaRonda() {
    const elegidas = sortearRonda(PARES_POR_RONDA);

    this.palabras.set(elegidas);
    // Los dibujos van en otro orden: si coincidieran fila a fila, el niño podría
    // resolver por posición sin leer.
    this.dibujos.set(
      [...elegidas]
        .sort(() => Math.random() - 0.5)
        .map((p) => ({ id: p.id, emoji: p.emoji, texto: p.texto })),
    );

    this.seleccionada.set(null);
    this.resueltas.set(new Set());
    this.cuerdas.set([]);
    this.errorEn.set(null);
    this.errores.set(0);
    this.terminado.set(false);
    this.errorGuardado.set(false);
    this.falladas.clear();
    this.confusiones.clear();
    this.inicio = null;
  }

  /** Toque en una palabra (columna izquierda). */
  tocarPalabra(palabra: PalabraBanco) {
    if (this.terminado() || this.resueltas().has(palabra.id)) return;

    this.inicio ??= performance.now();

    // Volver a tocar la misma la deselecciona: es la forma de arrepentirse
    // sin tener que unirla mal.
    this.seleccionada.set(this.seleccionada()?.id === palabra.id ? null : palabra);
    this.errorEn.set(null);
  }

  /** Toque en un dibujo (columna derecha). */
  tocarDibujo(dibujo: Dibujo) {
    if (this.terminado() || this.resueltas().has(dibujo.id)) return;

    const palabra = this.seleccionada();
    // Sin palabra elegida el toque no hace nada: el orden es palabra → dibujo.
    if (!palabra) return;

    this.inicio ??= performance.now();

    if (palabra.id === dibujo.id) {
      this.resueltas.update((s) => new Set(s).add(palabra.id));
      this.seleccionada.set(null);
      this.errorEn.set(null);

      if (this.resueltas().size === this.palabras().length) {
        this.finalizar();
      }
      return;
    }

    // Error: se registra la confusión y se deja la palabra seleccionada para
    // que pueda reintentar sin volver a tocarla.
    this.errores.update((n) => n + 1);
    this.falladas.add(palabra.id);
    this.registrarConfusion(palabra.texto, dibujo.texto);

    this.errorEn.set(dibujo.id);
    setTimeout(() => this.errorEn.set(null), 600);
  }

  private registrarConfusion(palabra: string, eligio: string) {
    const clave = `${palabra}→${eligio}`;
    const previa = this.confusiones.get(clave);

    if (previa) {
      previa.veces++;
    } else {
      this.confusiones.set(clave, { palabra, eligio, veces: 1 });
    }
  }

  private finalizar() {
    this.terminado.set(true);

    const total = this.palabras().length;
    const aciertos = this.aciertosLimpios();
    const duracion = this.inicio
      ? Math.round((performance.now() - this.inicio) / 1000)
      : 0;

    const datos: ResultadoUnePalabras = {
      totalPares: total,
      aciertos,
      errores: this.errores(),
      // El servidor lo recalcula igual; se envía por compatibilidad con el DTO.
      puntajeFinal: total > 0 ? (aciertos / total) * 100 : 0,
      duracion,
      pares: this.palabras().map((p) => p.texto),
      confusiones: [...this.confusiones.values()],
    };

    // Modo práctica: el backend respondería 403 para este rol.
    if (!this.actividadesService.puedeGuardarProgreso()) return;

    this.guardando.set(true);
    this.actividadesService.guardarUnePalabras(datos).subscribe({
      next: () => this.guardando.set(false),
      error: () => {
        this.guardando.set(false);
        this.errorGuardado.set(true);
      },
    });
  }

  /** Reintenta el guardado sin rehacer la ronda. */
  reintentarGuardado() {
    if (!this.terminado()) return;
    this.errorGuardado.set(false);
    this.finalizar();
  }

  puntaje = computed(() => {
    const total = this.palabras().length;
    return total > 0 ? Math.round((this.aciertosLimpios() / total) * 100) : 0;
  });

  aprobado = computed(() => this.puntaje() >= UMBRAL_APROBADO);
}
