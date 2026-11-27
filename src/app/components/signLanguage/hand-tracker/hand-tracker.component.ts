import {
  Component, ElementRef, ViewChild, AfterViewInit, OnDestroy,
  signal, computed, Output, EventEmitter,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { VentanaResultadoComponent } from '../../shared/ventana-resultado/ventana-resultado.component';
import { SignLanguageService, DEBUG_SIGN } from '../../../services/signLanguage.service';
import { DrawingUtils, HandLandmarker } from '@mediapipe/tasks-vision';
import { Landmark, VowelLevel, ResultadoSign } from '../../../interfaces/sign-language.interface';

const VOCALES = ['A', 'E', 'I', 'O', 'U'];
const SEGUNDOS_POR_LETRA = 7;
const UMBRAL_APROBADO = 70;

/** Diferencia mínima entre la letra objetivo y la rival más parecida, EN EL MISMO FRAME.
 *  Sin esto, una postura ambigua que puntúa 72 en la objetivo y 71 en otra se acepta
 *  como acierto. */
const MARGEN_MINIMO = 15;

/** Cuánto hay que SOSTENER la seña correcta para darla por buena.
 *
 *  ⚠️ Medido en milisegundos, no en frames. El bucle corre con requestAnimationFrame,
 *  así que contar frames ata la dificultad al hardware: 60 frames son 1 segundo en un
 *  equipo de 60fps y 2 segundos en uno de 30fps. En un notebook escolar lento el niño
 *  podía no alcanzar nunca dentro de los 7 segundos de la letra. */
const MS_RETENCION = 800;

/** Puntaje mínimo para atribuir el fallo a otra letra en vez de a 'NINGUNA'. */
const UMBRAL_ATRIBUCION = 50;

/** Cuánto debe sostenerse una letra rival para atribuirle el fallo.
 *
 *  ⚠️ Sin esto, la atribución se queda con frames de TRANSICIÓN. Al mover la mano
 *  hacia una O, los dedos pasan un instante por ángulo de garra con el pulgar
 *  todavía afuera: eso es una E perfecta durante dos o tres cuadros. Ese pico
 *  suelto le ganaba a la O realmente sostenida, y en pantalla salía "vimos una E".
 *  Es más corto que MS_RETENCION porque acá solo se describe lo que pasó, no se
 *  aprueba nada. */
const MS_ATRIBUCION = 400;

export type Veredicto = 'logrado' | 'no-logrado';

/**
 * Calibración de la distancia, al entrar a la actividad: antes de la primera
 * letra el niño pone la mano abierta frente a la cámara y se le guía hasta
 * que tenga un buen tamaño. El puntaje no depende de la distancia (las
 * medidas se normalizan por el tamaño de la mano), pero una mano muy cerca se
 * sale de la imagen y una muy lejos se detecta mal. Esto les recuerda, cada
 * vez, a qué distancia ponerse.
 *
 * Tamaño = alto de la mano (o ancho, si es mayor) respecto de la parte de la
 * imagen que se VE (la cámara llena la pantalla recortando los bordes).
 * Con una cámara de notebook, 0,30-0,58 es más o menos de 35 a 60 cm.
 *
 * En pantalla vertical (celular) la cámara se ve chica, así que el recuadro
 * guía es más alto (62 % en vez de 46 %, ver el SCSS) y el rango sube con él:
 * el niño acerca la mano al celular. Si cambias un recuadro, mueve su rango.
 */
const TAMANO_MIN = 0.3;
const TAMANO_MAX = 0.58;
const TAMANO_MIN_VERTICAL = 0.46;
const TAMANO_MAX_VERTICAL = 0.78;
/** Margen del borde: más afuera que esto, la mano está cortada. */
const MARGEN_BORDE = 0.03;
/** Cuánto hay que mantener la mano bien puesta para empezar. */
const MS_CALIBRACION = 1000;

export type EstadoCalibracion = 'sin-mano' | 'lejos' | 'cerca' | 'cortada' | 'bien';

@Component({
  selector: 'hand-tracker',
  standalone: true,
  imports: [CommonModule, VentanaResultadoComponent],
  templateUrl: './hand-tracker.component.html',
  styleUrls: ['./hand-tracker.component.scss'],
})
export class HandTrackerComponent implements AfterViewInit, OnDestroy {
  @ViewChild('videoElement') videoRef!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasElement') canvasRef!: ElementRef<HTMLCanvasElement>;

  @Output() resultadoListo = new EventEmitter<ResultadoSign>();
  @Output() testTerminado = new EventEmitter<void>();

  readonly LEVELS: VowelLevel[] = [
    { letter: 'A', image: '../../images/lsh-a.png', description: 'Cierra el puño con el pulgar al lado.' },
    { letter: 'E', image: '../../images/lsh-e.png', description: 'Encoge tus dedos como una garra.' },
    { letter: 'I', image: '../../images/lsh-i.png', description: 'Levanta solo el dedo meñique.' },
    { letter: 'O', image: '../../images/lsh-o.png', description: 'Forma un círculo con tus dedos.' },
    { letter: 'U', image: '../../images/lsh-u.png', description: 'Levanta el índice y el meñique (cachos).' },
  ];

  /** Los templates de Angular solo ven miembros de la clase: la constante VOCALES
   *  de nivel de módulo no es visible desde el HTML sin esta línea. */
  readonly VOCALES = VOCALES;

  /** Segundos de cada letra, para el reloj circular. */
  readonly SEGUNDOS = SEGUNDOS_POR_LETRA;

  isModelReady = computed(() => this.signService.isModelReady());

  /** Mientras esto sea true, el HTML debe mostrar "Preparando la cámara…" y NO
   *  el cronómetro: el modelo todavía se está descargando del CDN. */
  cargandoModelo = computed(
    () => !this.signService.isModelReady() && !this.signService.errorModelo(),
  );

  /** Error de carga del modelo (red del colegio, CDN caído). Separado del de cámara. */
  errorModelo = computed(() => this.signService.errorModelo());

  indiceActual = signal(0);
  tiempoRestante = signal(SEGUNDOS_POR_LETRA);
  isCorrect = signal(false);
  testFinalizado = signal(false);

  /** Resultado de la letra actual. Mientras es null se está evaluando; cuando
   *  tiene valor, se muestra "¡Lo lograste!" o "¡Casi lo logras!" y la letra
   *  espera el botón "Siguiente" (ya no avanza sola). */
  veredicto = signal<Veredicto | null>(null);

  /** Veredicto de cada letra ya evaluada, para colorear los círculos de arriba. */
  resultados = signal<Record<string, Veredicto>>({});

  esUltimaLetra = computed(() => this.indiceActual() === VOCALES.length - 1);

  /** 'calibrando' hasta que la mano tiene buen tamaño (o el niño salta el paso). */
  fase = signal<'calibrando' | 'jugando'>('calibrando');
  calibracion = signal<EstadoCalibracion>('sin-mano');
  /** 0 → 1 mientras la mano se mantiene bien puesta. */
  progresoCalibracion = signal(0);
  private inicioBien: number | null = null;

  mensajeCalibracion = computed(() => {
    switch (this.calibracion()) {
      case 'lejos': return 'Acerca tu mano a la cámara 👉';
      case 'cerca': return 'Aleja un poco tu mano 👈';
      case 'cortada': return 'Pon toda tu mano dentro del cuadro';
      case 'bien': return '¡Así está perfecto! Quédate así…';
      default: return 'Muestra tu mano abierta a la cámara ✋';
    }
  });

  /** Mensaje de error de cámara, para mostrarlo en el HTML en vez de dejar el recuadro vacío. */
  errorCamara = signal<string | null>(null);

  currentLevel = computed(() => this.LEVELS[this.indiceActual()]);
  debug = DEBUG_SIGN;
  puntajesDebug = signal<Record<string, number>>({});
  medidasCrudasDebug = signal<Record<string, number>>({});

  private animationId?: number;
  private smoothed?: Landmark[];
  private intervaloTimer?: ReturnType<typeof setInterval>;

  /** Cuándo empezó a contar la letra actual, para su duración. */
  private inicioLetra = 0;

  private loopIniciado = false;
  private letraCerrada = false;
  private destruido = false;

  /** Momento en que empezó la racha actual de frames válidos. null = no hay racha. */
  private inicioRetencion: number | null = null;

  /** Rival que se está sosteniendo ahora mismo. Solo pasa a `mejorRival` si aguanta
   *  MS_ATRIBUCION; así se descartan las poses de paso. */
  private rivalCandidata: { letra: string; puntaje: number; inicio: number } | null = null;

  private mejorConfianza = 0;

  /** Mejor puntaje alcanzado por CUALQUIER otra vocal durante la ventana, para
   *  poder decir qué seña hizo el niño en realidad cuando falla la pedida.
   *
   *  ⚠️ Se lleva como máximo GLOBAL, independiente del mejor frame de la letra
   *  objetivo. Estuvo atado a ese frame y provocaba un bug: si la objetivo
   *  puntuaba 0 en toda la ventana (lo normal cuando el niño hace otra letra,
   *  ahora que las vocales son mutuamente excluyentes), la condición
   *  `puntaje > mejorConfianza` nunca se cumplía, la rival no se registraba
   *  jamás y en la BD quedaba 'NINGUNA' aunque la seña fuera clarísima.
   *
   *  El margen mínimo NO usa este campo: compara contra la rival del frame en
   *  curso, que es una variable local de evaluarFrame(). */
  private mejorRival: { letra: string; puntaje: number } | null = null;

  constructor(private signService: SignLanguageService) {}

  async ngAfterViewInit() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });

      if (this.destruido) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.videoRef.nativeElement.srcObject = stream;

      this.videoRef.nativeElement.onloadedmetadata = async () => {
        // onloadedmetadata puede dispararse más de una vez en algunos navegadores.
        // Sin este guard quedarían dos bucles de rAF corriendo en paralelo.
        if (this.loopIniciado) return;
        this.loopIniciado = true;

        this.videoRef.nativeElement.play();

        // El loop arranca ya: mientras el modelo no esté, detect() devuelve null y
        // solo se ve el video. Lo que NO puede arrancar es el cronómetro.
        this.startLoop();

        // ⚠️ Antes el cronómetro partía acá mismo. Como el modelo se descarga de un
        // CDN externo (varios MB), en una red lenta el niño perdía la letra A entera
        // sin que se evaluara un solo frame.
        // Con el modelo listo empieza la calibración (en el bucle de render);
        // la primera letra parte cuando la mano tiene buen tamaño.
        await this.signService.esperarModelo();
      };
    } catch (e) {
      console.error('Error cámara', e);
      this.errorCamara.set(
        'No pudimos usar la cámara. Revisa que le hayas dado permiso al navegador.',
      );
    }
  }

  /** Reintento manual de la carga del modelo, para el botón de la pantalla de error. */
  async reintentarModelo() {
    // Si carga, la calibración sigue sola en el bucle de render.
    await this.signService.reintentarCarga();
  }

  /** Termina la calibración (bien puesta o con "Empezar ya") y parte la primera letra. */
  comenzar() {
    if (this.fase() === 'jugando' || this.destruido) return;
    this.fase.set('jugando');
    this.iniciarLetraActual();
  }

  /** Mira el tamaño y la posición de la mano en la parte visible de la imagen. */
  private calibrar(mano: Landmark[], video: HTMLVideoElement, canvas: HTMLCanvasElement) {
    // La pantalla muestra la cámara recortada (object-fit: cover): qué
    // fracción del ancho y del alto de la imagen se ve.
    const aspectoVideo = video.videoWidth / video.videoHeight;
    const aspectoPantalla = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const anchoVisible = aspectoVideo > aspectoPantalla ? aspectoPantalla / aspectoVideo : 1;
    const altoVisible = aspectoVideo > aspectoPantalla ? 1 : aspectoVideo / aspectoPantalla;
    const x0 = (1 - anchoVisible) / 2;
    const y0 = (1 - altoVisible) / 2;

    // Coordenadas dentro de lo visible (0..1).
    const xs = mano.map((p) => (p.x - x0) / anchoVisible);
    const ys = mano.map((p) => (p.y - y0) / altoVisible);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const tamano = Math.max(maxX - minX, maxY - minY);

    // Misma regla que la @container vertical del SCSS (el host más alto que ancho).
    const host = canvas.closest('hand-tracker') as HTMLElement | null;
    const vertical = !!host && host.clientWidth <= host.clientHeight;
    const minimo = vertical ? TAMANO_MIN_VERTICAL : TAMANO_MIN;
    const maximo = vertical ? TAMANO_MAX_VERTICAL : TAMANO_MAX;

    let estado: EstadoCalibracion = 'bien';
    if (minX < MARGEN_BORDE || maxX > 1 - MARGEN_BORDE || minY < MARGEN_BORDE || maxY > 1 - MARGEN_BORDE) {
      estado = tamano > maximo ? 'cerca' : 'cortada';
    } else if (tamano < minimo) {
      estado = 'lejos';
    } else if (tamano > maximo) {
      estado = 'cerca';
    }
    this.actualizarCalibracion(estado);
  }

  private actualizarCalibracion(estado: EstadoCalibracion) {
    this.calibracion.set(estado);
    if (estado !== 'bien') {
      this.inicioBien = null;
      this.progresoCalibracion.set(0);
      return;
    }
    this.inicioBien ??= performance.now();
    const progreso = Math.min(1, (performance.now() - this.inicioBien) / MS_CALIBRACION);
    this.progresoCalibracion.set(progreso);
    if (progreso >= 1) this.comenzar();
  }

  private iniciarLetraActual() {
    this.tiempoRestante.set(SEGUNDOS_POR_LETRA);
    this.mejorConfianza = 0;
    this.mejorRival = null;
    this.rivalCandidata = null;
    this.inicioRetencion = null;
    this.letraCerrada = false;
    this.isCorrect.set(false);
    this.veredicto.set(null);
    this.inicioLetra = performance.now();

    if (this.intervaloTimer) clearInterval(this.intervaloTimer);

    this.intervaloTimer = setInterval(() => {
      this.tiempoRestante.update((t) => t - 1);
      if (this.tiempoRestante() <= 0) {
        this.finalizarLetraActual(false);
      }
    }, 1000);
  }

  /** @param acerto true si se cierra por detección correcta, false si se acabó el tiempo. */
  private finalizarLetraActual(acerto: boolean) {
    // Puede llegar por dos caminos (acierto y cronómetro). Sin este guard, la letra
    // se emitiría dos veces y se guardarían filas duplicadas en resultado_sign.
    if (this.letraCerrada) return;
    this.letraCerrada = true;

    if (this.intervaloTimer) clearInterval(this.intervaloTimer);

    const letraEsperada = VOCALES[this.indiceActual()];

    // Criterio único: la letra vale solo si se sostuvo MS_RETENCION. El mismo
    // veredicto rige el verde en pantalla y el registro en la BD.
    const letraDetectada = acerto
      ? letraEsperada
      : this.mejorRival && this.mejorRival.puntaje >= UMBRAL_ATRIBUCION
        ? this.mejorRival.letra
        : 'NINGUNA';

    this.isCorrect.set(acerto);

    this.resultadoListo.emit({
      letraEsperada,
      letraDetectada,
      porcConfianza: this.mejorConfianza,
      // El servidor no puede observar la duración: se la reportamos para que
      // aplique la regla completa (umbral Y sostenida) al calcular aprobado_sign.
      // Sin esto, un pico de 100 que duró 3 frames se guardaba como aprobado.
      sostenida: acerto,
      // Del inicio de la letra al veredicto: hasta 7 s, menos si la logró antes.
      duracion: Math.round((performance.now() - this.inicioLetra) / 1000),
    });

    // Ya no se avanza sola: se muestra el veredicto y se espera el botón.
    const veredicto: Veredicto = acerto ? 'logrado' : 'no-logrado';
    this.veredicto.set(veredicto);
    this.resultados.update((r) => ({ ...r, [letraEsperada]: veredicto }));
  }

  /** Botón "Intentar de nuevo": la misma letra, con 7 segundos nuevos. El
   *  intento fallido ya quedó guardado (como en las otras actividades, cada
   *  intento cuenta); el círculo de la letra toma el resultado del último. */
  reintentarLetra() {
    if (this.veredicto() !== 'no-logrado') return;
    this.iniciarLetraActual();
  }

  /** Botón "Siguiente letra" (o "Ver mis resultados" en la última). */
  siguienteLetra() {
    if (!this.veredicto()) return;

    const siguiente = this.indiceActual() + 1;
    if (siguiente >= VOCALES.length) {
      this.testFinalizado.set(true);
      this.detenerLoop();
      this.testTerminado.emit();
      return;
    }
    this.indiceActual.set(siguiente);
    this.iniciarLetraActual();
  }

  /** Evalúa un frame y decide si cuenta como acierto. */
  private evaluarFrame(hand: Landmark[]) {
    const letraEsperada = VOCALES[this.indiceActual()];
    const todos = this.signService.scoreTodasLasVocales(hand);

    if (this.debug) {
      this.puntajesDebug.set(todos);
      this.medidasCrudasDebug.set(this.signService.medidasCrudas(hand, letraEsperada));
    }

    const puntajeObjetivo = todos[letraEsperada];

    // Rival más alta de ESTE frame.
    let rival: { letra: string; puntaje: number } | null = null;
    for (const [letra, puntaje] of Object.entries(todos)) {
      if (letra === letraEsperada) continue;
      if (!rival || puntaje > rival.puntaje) rival = { letra, puntaje };
    }

    const superaUmbral = puntajeObjetivo >= UMBRAL_APROBADO;
    const superaMargen = !rival || puntajeObjetivo - rival.puntaje >= MARGEN_MINIMO;

    // ⚠️ Solo cuentan los frames que pasan el margen. Antes se guardaba el máximo
    // sin filtrar, y una postura ambigua (I en 100, E en 90) dejaba mejorConfianza
    // en 100 aunque el tracker hubiera rechazado la seña por falta de margen. El
    // servidor veía ese 100, aplicaba `>= 70` y guardaba aprobado=1 junto a
    // letra_detectada='E': una fila que se contradecía sola.
    if (superaMargen && puntajeObjetivo > this.mejorConfianza) {
      this.mejorConfianza = puntajeObjetivo;
    }

    // Se actualiza por separado: si la objetivo puntúa 0 en toda la ventana, la
    // rival igual queda registrada y la BD guarda la letra que el niño sí hizo.
    this.actualizarRival(rival);

    if (superaUmbral && superaMargen) {
      this.inicioRetencion ??= performance.now();

      if (performance.now() - this.inicioRetencion >= MS_RETENCION) {
        // Verde inmediato: el niño ve la recompensa mientras todavía tiene la mano puesta.
        this.isCorrect.set(true);
        this.finalizarLetraActual(true);
      }
    } else {
      // Un solo frame malo reinicia la racha. Con el suavizado EMA de smooth() los
      // temblores ya vienen filtrados, así que esto no debería dispararse por ruido.
      this.inicioRetencion = null;
    }
  }

  /** Acumula la rival actual y la promueve solo si se mantuvo MS_ATRIBUCION. */
  private actualizarRival(rival: { letra: string; puntaje: number } | null) {
    const ahora = performance.now();

    if (!rival || rival.puntaje < UMBRAL_ATRIBUCION) {
      this.rivalCandidata = null;
      return;
    }

    // Cambió la letra que va puntera: arranca una racha nueva.
    if (!this.rivalCandidata || this.rivalCandidata.letra !== rival.letra) {
      this.rivalCandidata = { letra: rival.letra, puntaje: rival.puntaje, inicio: ahora };
      return;
    }

    this.rivalCandidata.puntaje = Math.max(this.rivalCandidata.puntaje, rival.puntaje);

    if (ahora - this.rivalCandidata.inicio < MS_ATRIBUCION) return;

    if (!this.mejorRival || this.rivalCandidata.puntaje > this.mejorRival.puntaje) {
      this.mejorRival = {
        letra: this.rivalCandidata.letra,
        puntaje: this.rivalCandidata.puntaje,
      };
    }
  }

  private startLoop() {
    const video = this.videoRef.nativeElement;
    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d')!;
    const drawingUtils = new DrawingUtils(ctx);

    const render = () => {
      if (canvas.width !== video.videoWidth && video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }

      const results = this.signService.detect(video);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (results?.landmarks?.length && !this.testFinalizado()) {
        const raw = results.landmarks[0] as unknown as Landmark[];
        const hand = this.smooth(raw);

        // El trazo del esqueleto: SIN CAMBIOS, mismo grosor y color
        drawingUtils.drawConnectors(hand as any, HandLandmarker.HAND_CONNECTIONS, {
          color: this.isCorrect() ? '#00FF00' : '#00ACC1',
          lineWidth: 5,
        });

        // Calibrando: solo se mira el tamaño de la mano, no se puntúa.
        // Durante la pausa entre letras se sigue dibujando la mano, pero no se puntúa.
        // Se puntúa con la mano llevada a la forma de la cámara de calibración
        // (16:9): en un celular vertical, sin esto, no se reconocía ninguna seña.
        if (this.fase() === 'calibrando') {
          this.calibrar(raw, video, canvas);
        } else if (!this.letraCerrada) {
          this.evaluarFrame(
            this.signService.aProporcionDeCalibracion(hand, video.videoWidth, video.videoHeight),
          );
        }
      } else {
        this.smoothed = undefined;
        this.inicioRetencion = null;
        this.rivalCandidata = null;
        if (this.fase() === 'calibrando' && this.signService.isModelReady()) {
          this.actualizarCalibracion('sin-mano');
        }
      }

      this.animationId = requestAnimationFrame(render);
    };

    render();
  }

  private detenerLoop() {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = undefined;
    }
  }

  private smooth(hand: Landmark[]): Landmark[] {
    const alpha = 0.5;
    if (!this.smoothed || this.smoothed.length !== hand.length) {
      this.smoothed = hand.map((p) => ({ ...p }));
      return this.smoothed;
    }
    for (let i = 0; i < hand.length; i++) {
      this.smoothed[i] = {
        x: this.smoothed[i].x + (hand[i].x - this.smoothed[i].x) * alpha,
        y: this.smoothed[i].y + (hand[i].y - this.smoothed[i].y) * alpha,
        z: (this.smoothed[i].z ?? 0) + ((hand[i].z ?? 0) - (this.smoothed[i].z ?? 0)) * alpha,
      } as Landmark;
    }
    return this.smoothed;
  }

  ngOnDestroy() {
    this.destruido = true;
    this.detenerLoop();
    if (this.intervaloTimer) clearInterval(this.intervaloTimer);

    const stream = this.videoRef?.nativeElement?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
  }
}
