import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Colegio, DatosColegio } from '../interfaces/colegio.interface';

@Injectable({ providedIn: 'root' })
export class ColegiosService {
  private http = inject(HttpClient);
  private readonly API = `${environment.apiUrl}/colegios`;

  listar(): Observable<Colegio[]> {
    return this.http.get<Colegio[]>(this.API);
  }

  crear(datos: DatosColegio): Observable<unknown> {
    return this.http.post(this.API, datos);
  }

  editar(id: number, datos: DatosColegio): Observable<unknown> {
    return this.http.patch(`${this.API}/${id}`, datos);
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.API}/${id}`);
  }
}
