import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { Rol } from '../../../interfaces/rol.enum';

/** Pestañas del panel del Administrador. Los demás roles no las ven: solo
 *  tienen acceso a Usuarios. */
@Component({
  selector: 'app-pestanas-admin',
  imports: [RouterLink, RouterLinkActive],
  template: `
    @if (esAdministrador()) {
      <nav aria-label="Panel del administrador">
        <a routerLink="/gestion-usuarios" routerLinkActive="activa" ariaCurrentWhenActive="page">👥 Usuarios</a>
        <a routerLink="/gestion-colegios" routerLinkActive="activa" ariaCurrentWhenActive="page">🏫 Colegios</a>
      </nav>
    }
  `,
  styles: `
    nav { display: flex; gap: 0.5rem; }
    a {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      min-height: 46px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.85);
      color: #065f46;
      font-weight: 800;
      text-decoration: none;
      transition: background 0.15s ease;
    }
    a:hover { background: #fff; }
    a:focus-visible { outline: 3px solid #6ee7b7; outline-offset: 2px; }
    .activa, .activa:hover { background: #047857; color: #fff; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PestanasAdminComponent {
  private auth = inject(AuthService);
  esAdministrador = computed(() => this.auth.usuario()?.idRol === Rol.ADMINISTRADOR);
}
