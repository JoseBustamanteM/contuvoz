// src/app/services/auth.service.ts
import { Injectable, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap, catchError, of, shareReplay, finalize, switchMap, retry, timer } from 'rxjs';
import { environment } from '../../environments/environment';

interface LoginResponse {
  accessToken: string;
}

export interface UsuarioActual {
  idUsuario: number;
  rutUsuario: string;
  primerNombre: string;
  segundoNombre: string | null;
  aPaterno: string;
  aMaterno: string | null;
  correo: string | null;
  urlAvatar: string | null;
  idRol: number;
  idColegio: number | null;
  /** Adulto con una clave que le dio otra persona: debe cambiarla en el
   *  perfil antes de seguir (authGuard lo lleva ahí). */
  debeCambiarClave: boolean;
  rol: { nomRol: string };
  /** null: Administrador, que no pertenece a un colegio. */
  colegio: { nomColegio: string } | null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/auth`;



  private accessToken = signal<string | null>(null);

  // true cuando ya intentamos restaurar la sesión al arrancar
  sesionVerificada = signal(false);

  getAccessToken(): string | null {
    return this.accessToken();
  }

  isLoggedIn(): boolean {
    return this.accessToken() !== null;
  }

login(rutUsuario: string, password: string): Observable<UsuarioActual | null> {
    return this.http
      .post<LoginResponse>(
        `${this.API}/login`,
        { rutUsuario, password },
        { withCredentials: true },
      )
      .pipe(
        tap((res) => this.accessToken.set(res.accessToken)),
        // El token solo no alcanza: el header, el rolGuard y cualquier vista que
        // dependa de usuario() necesitan el perfil cargado ANTES de navegar.
        switchMap(() => this.cargarUsuario()),
      );
  }

  refresh(): Observable<LoginResponse | null> {
    return this.http
      .post<LoginResponse>(`${this.API}/refresh`, {}, { withCredentials: true })
      .pipe(
        // Si dos pestañas renuevan a la vez con la misma cookie, el backend
        // acepta solo una y la otra recibe 401. Para entonces el navegador ya
        // guardó la cookie nueva de la ganadora, así que un segundo intento
        // poco después funciona. Si la sesión murió de verdad, falla igual.
        retry({ count: 1, delay: () => timer(400) }),
        tap((res) => this.accessToken.set(res.accessToken)),
        catchError(() => {
          this.accessToken.set(null);
          return of(null);
        }),
      );
  }

  /** Se llama una sola vez, al arrancar la app */
restaurarSesion(): Observable<UsuarioActual | null> {
  return this.refresh().pipe(
    switchMap((res) => (res ? this.cargarUsuario() : of(null))),
    tap(() => this.sesionVerificada.set(true)),
  );
}

  logout(): Observable<any> {
    return this.http
      .post(`${this.API}/logout`, {}, { withCredentials: true })
      .pipe(
        tap(() => {
          this.accessToken.set(null);
          this.usuario.set(null);      // 👈 falta esto
        }),
        catchError(() => {
          this.accessToken.set(null);
          this.usuario.set(null);      // 👈 y acá también
          return of(null);
        }),
      );
  }



  usuario = signal<UsuarioActual | null>(null);

  /**
   * Cambia la propia contraseña. El servidor cierra TODAS las sesiones,
   * también esta (quien conocía la clave anterior queda fuera), así que se
   * vuelve a entrar con la clave nueva sin pedírsela otra vez. Devuelve el
   * usuario, o null si no se pudo volver a entrar (habrá que ir al login).
   */
  cambiarClave(claveActual: string, claveNueva: string): Observable<UsuarioActual | null> {
    const rut = this.usuario()?.rutUsuario ?? '';
    return this.http
      .post(`${this.API}/cambiar-clave`, { claveActual, claveNueva }, { withCredentials: true })
      .pipe(
        tap(() => this.accessToken.set(null)),
        switchMap(() =>
          this.login(rut, claveNueva).pipe(
            catchError(() => {
              this.usuario.set(null);
              return of(null);
            }),
          ),
        ),
      );
  }

cargarUsuario(): Observable<UsuarioActual | null> {
  return this.http
    .get<UsuarioActual>(`${this.API}/me`, { withCredentials: true })
    .pipe(
      tap((u) => this.usuario.set(u)),
      catchError(() => {
        this.usuario.set(null);
        return of(null);
      }),
    );
}

// Guarda el refresh en curso para que varias peticiones compartan uno solo
private refreshEnCurso: Observable<LoginResponse | null> | null = null;

refreshCompartido(): Observable<LoginResponse | null> {
  // Si ya hay uno en vuelo, nos colgamos de ese en vez de disparar otro
  if (this.refreshEnCurso) return this.refreshEnCurso;

  this.refreshEnCurso = this.refresh().pipe(
    shareReplay(1),
    finalize(() => {
      this.refreshEnCurso = null; // liberamos para el próximo 401
    }),
  );

  return this.refreshEnCurso;
}


}
