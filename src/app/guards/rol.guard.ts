import { CanActivateFn, Router } from '@angular/router';
import { inject } from '@angular/core';
import { AuthService } from '../services/auth.service';
import { Rol } from '../interfaces/rol.enum';

const soloRoles = (...permitidos: Rol[]): CanActivateFn => () => {
  const usuario = inject(AuthService).usuario();
  if (usuario && permitidos.includes(usuario.idRol)) return true;

  inject(Router).navigate(['/']);
  return false;
};

export const rolGuard = soloRoles(Rol.ADMINISTRADOR, Rol.ADMIN_COLEGIO, Rol.PROFESOR);
export const administradorGuard = soloRoles(Rol.ADMINISTRADOR);
