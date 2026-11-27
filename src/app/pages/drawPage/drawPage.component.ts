import { Component, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { LetterSelectorComponent } from '../../components/drawPage/letter-selector/letter-selector.component';
import { LetterTracerComponent } from '../../components/drawPage/letter-tracer/letter-tracer.component';
import { AvisoModoPracticaComponent } from '../../components/shared/aviso-modo-practica/aviso-modo-practica.component';
import { VentanaResultadoComponent } from '../../components/shared/ventana-resultado/ventana-resultado.component';
import { ActividadesService } from '../../services/actividades.service';
import { ResultadoPintado } from '../../interfaces/actividad.interface';

/** Mismo umbral que UMBRAL_APROBADO en el backend (actividades.service.ts). */
const UMBRAL_APROBADO = 80;

/** Las mismas letras que ofrece el carrete. */
const LETRAS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

/** Resultado que muestra la ventana grande. */
interface Ventana {
  aprobado: boolean;
  puntaje: number;
  /** Si lo logró: la letra (al azar, distinta) con que sigue. */
  siguiente: string | null;
}

@Component({
  selector: 'app-draw-page',
  standalone: true,
  imports: [
    LetterTracerComponent,
    LetterSelectorComponent,
    AvisoModoPracticaComponent,
    VentanaResultadoComponent,
    DecimalPipe,
  ],
  templateUrl: './drawPage.component.html',
  styleUrls: ['./drawPage.component.scss'],
})
export class DrawPageComponent {
  private actividadesService = inject(ActividadesService);

  currentLetter: string = 'A';
  estadoGuardado = signal<'idle' | 'guardando' | 'ok' | 'error'>('idle');
  ultimoResultado = signal<(ResultadoPintado & { aprobadoPintado: boolean }) | null>(null);

  // Guardamos el payload que falló, para poder reintentar sin perder el dato
  private pendienteDeGuardar: ResultadoPintado | null = null;

  /** Ventana grande con el resultado de la letra recién verificada. */
  ventana = signal<Ventana | null>(null);

  onResultadoListo(resultado: ResultadoPintado) {
    // La ventana se abre al instante con el cálculo local (el mismo umbral que
    // el servidor), sin esperar a que se guarde.
    const aprobado = resultado.puntajeFinal >= UMBRAL_APROBADO;
    this.ventana.set({
      aprobado,
      puntaje: Math.round(resultado.puntajeFinal),
      siguiente: aprobado ? this.letraAlAzar(resultado.letraEsperada) : null,
    });

    // Modo práctica: el backend respondería 403, así que se muestra el resultado
    // calculado localmente y no se intenta guardar.
    if (!this.actividadesService.puedeGuardarProgreso()) {
      this.ultimoResultado.set({
        ...resultado,
        aprobadoPintado: resultado.puntajeFinal >= UMBRAL_APROBADO,
      });
      return;
    }

    this.pendienteDeGuardar = resultado;
    this.intentarGuardar(resultado);
  }

  reintentarManualmente() {
    if (this.pendienteDeGuardar) {
      this.intentarGuardar(this.pendienteDeGuardar);
    }
  }

  private intentarGuardar(resultado: ResultadoPintado) {
    this.estadoGuardado.set('guardando');
    this.ultimoResultado.set(null);

    this.actividadesService.guardarPintado(resultado).subscribe({
      next: (guardado) => {
        this.estadoGuardado.set('ok');
        // Si ya pasó a otra letra, el puntaje de la anterior no va en su pizarra.
        if (guardado.letraEsperada === this.currentLetter) this.ultimoResultado.set(guardado);
        this.pendienteDeGuardar = null;   // ya se guardó, no hace falta reintentar más
        setTimeout(() => this.estadoGuardado.set('idle'), 3000);
      },
      error: (err) => {
        console.error('Error al guardar la actividad:', err);
        this.estadoGuardado.set('error');
        // pendienteDeGuardar se mantiene: el botón de reintento manual puede usarlo
      },
    });
  }

  /** Cerrar la ventana. Si lo logró, pasa a la letra nueva igual: el niño
   *  puede elegir otra en el carrete cuando quiera. */
  cerrarVentana() {
    const siguiente = this.ventana()?.siguiente;
    this.ventana.set(null);
    if (siguiente) this.onLetraCambiada(siguiente);
  }

  /** Consejo para cuando no lo logró, según cómo le fue. */
  consejo(puntaje: number): string {
    return puntaje > 40
      ? 'Casi: cuida no salirte de los bordes de la letra'
      : 'Sigue la letra con tu dedo, despacio y por dentro';
  }

  /** Una letra al azar, distinta de la que acaba de lograr. */
  private letraAlAzar(actual: string): string {
    const otras = LETRAS.filter((l) => l !== actual.toUpperCase());
    return otras[Math.floor(Math.random() * otras.length)];
  }

  onLetraCambiada(letra: string) {
    this.currentLetter = letra;
    this.ultimoResultado.set(null);
    this.pendienteDeGuardar = null;   // si cambia de letra, ya no tiene sentido reintentar la anterior
  }
}
