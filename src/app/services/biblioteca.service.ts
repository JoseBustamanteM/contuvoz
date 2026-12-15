import { Injectable, OnDestroy, inject } from '@angular/core';
import { HttpClient, HttpEvent } from '@angular/common/http';
import { Observable, firstValueFrom, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { DatosRecurso, Recurso } from '../interfaces/biblioteca.interface';

/**
 * Recursos de la biblioteca del colegio.
 *
 * Las imágenes y los PDF piden sesión, y un <img src> no puede mandar el
 * token: se descargan con HttpClient y se muestran como object URL. Por eso el
 * servicio se provee en la página (no en root): al salir de ella se liberan.
 */
@Injectable()
export class BibliotecaService implements OnDestroy {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private readonly API = `${environment.apiUrl}/biblioteca`;
  private imagenes = new Map<number, Promise<string>>();

  listar(): Observable<Recurso[]> {
    return this.http.get<Recurso[]>(this.API);
  }

  /** Emite el avance de la subida (HttpEventType.UploadProgress) y, al final,
   *  el recurso guardado. Con `id`, edita el que existe.
   *
   *  Antes renueva la sesión: si el token venciera con el formulario abierto,
   *  el servidor cortaría la subida a la mitad y el navegador lo informaría
   *  como falta de conexión, sin poder reintentar. */
  guardar(datos: DatosRecurso, id: number | null): Observable<HttpEvent<Recurso>> {
    const cuerpo = new FormData();
    cuerpo.set('titulo', datos.titulo);
    cuerpo.set('descripcion', datos.descripcion);
    cuerpo.set('descripcionImagen', datos.descripcionImagen);
    cuerpo.set('tema', datos.tema);
    if (datos.imagen) cuerpo.set('imagen', datos.imagen, 'imagen.jpg');
    if (datos.pdf) cuerpo.set('pdf', datos.pdf);
    if (id !== null && datos.quitarImagen) cuerpo.set('quitarImagen', '1');
    if (id !== null && datos.quitarPdf) cuerpo.set('quitarPdf', '1');

    const opciones = { reportProgress: true, observe: 'events' } as const;
    return this.auth.refreshCompartido().pipe(
      switchMap(() =>
        id === null
          ? this.http.post<Recurso>(this.API, cuerpo, opciones)
          : this.http.patch<Recurso>(`${this.API}/${id}`, cuerpo, opciones),
      ),
    );
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.API}/${id}`);
  }

  pdf(id: number): Promise<ArrayBuffer> {
    return firstValueFrom(this.http.get(`${this.API}/${id}/pdf`, { responseType: 'arraybuffer' }));
  }

  /** Object URL de la imagen. Se descarga una vez por visita a la página. */
  imagen(id: number): Promise<string> {
    let url = this.imagenes.get(id);
    if (!url) {
      url = firstValueFrom(this.http.get(`${this.API}/${id}/imagen`, { responseType: 'blob' })).then(
        (blob) => URL.createObjectURL(blob),
      );
      this.imagenes.set(id, url);
      // Si falló (sin conexión), la próxima vez se intenta de nuevo.
      url.catch(() => this.imagenes.delete(id));
    }
    return url;
  }

  /** Tras editar o eliminar, la imagen guardada ya no vale. */
  olvidarImagen(id: number) {
    this.imagenes.get(id)?.then(URL.revokeObjectURL, () => undefined);
    this.imagenes.delete(id);
  }

  ngOnDestroy() {
    for (const id of [...this.imagenes.keys()]) this.olvidarImagen(id);
  }
}
