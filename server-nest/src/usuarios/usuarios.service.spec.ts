import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { UsuariosService } from './usuarios.service';
import { Rol } from '../enums/rol.enum';

/**
 * Matriz de permisos para ver/editar a un usuario (verificarAlcance), probada
 * a través de obtenerUno:
 * - Administrador: a cualquiera.
 * - Admin. colegio: profesores, apoderados y estudiantes de SU colegio.
 * - Profesor: solo sus alumnos y los apoderados de ellos (o los que creó).
 * - Apoderado: a nadie.
 */

const COLEGIO = 1;

const USUARIOS: Record<number, { idUsuario: number; idRol: Rol; idColegio: number }> = {
  1: { idUsuario: 1, idRol: Rol.ADMINISTRADOR, idColegio: COLEGIO },
  2: { idUsuario: 2, idRol: Rol.ADMIN_COLEGIO, idColegio: COLEGIO },
  3: { idUsuario: 3, idRol: Rol.ADMIN_COLEGIO, idColegio: 2 }, // otro colegio
  10: { idUsuario: 10, idRol: Rol.PROFESOR, idColegio: COLEGIO },
  20: { idUsuario: 20, idRol: Rol.APODERADO, idColegio: COLEGIO },
  50: { idUsuario: 50, idRol: Rol.ESTUDIANTE, idColegio: COLEGIO }, // alumno del profesor 10
  51: { idUsuario: 51, idRol: Rol.ESTUDIANTE, idColegio: COLEGIO }, // alumno de otro profesor
};

/** Alumnos del profesor 10 y apoderados de ellos (lo que resuelve alcanceProfesor en la base). */
const EN_ALCANCE_DEL_PROFESOR = new Set([50, 20]);

function crearServicio() {
  const prisma = {
    usuario: {
      findUnique: jest.fn(({ where }: { where: { idUsuario: number } }) =>
        Promise.resolve(USUARIOS[where.idUsuario] ?? null),
      ),
      count: jest.fn(({ where }: { where: { idUsuario: number } }) =>
        Promise.resolve(EN_ALCANCE_DEL_PROFESOR.has(where.idUsuario) ? 1 : 0),
      ),
    },
  };
  return new UsuariosService(prisma as never, {} as never);
}

const actor = (id: number) => ({ idUsuario: id, idRol: USUARIOS[id].idRol });

describe('UsuariosService: quién puede ver y editar a quién', () => {
  it.each([
    ['administrador → admin. colegio', 1, 2],
    ['administrador → alumno', 1, 51],
    ['admin. colegio → alumno de su colegio', 2, 51],
    ['admin. colegio → profesor de su colegio', 2, 10],
    ['profesor → su alumno', 10, 50],
    ['profesor → apoderado de su alumno', 10, 20],
  ])('permite: %s', async (_caso, idActor, idObjetivo) => {
    await expect(crearServicio().obtenerUno(actor(idActor), idObjetivo)).resolves.toMatchObject({
      idUsuario: idObjetivo,
    });
  });

  it.each([
    ['admin. colegio → alumno de otro colegio', 3, 50],
    ['admin. colegio → otro admin. colegio', 2, 2],
    ['profesor → alumno de otro profesor', 10, 51],
    ['profesor → admin. colegio', 10, 2],
    ['apoderado → alumno', 20, 50],
  ])('rechaza: %s', async (_caso, idActor, idObjetivo) => {
    await expect(crearServicio().obtenerUno(actor(idActor), idObjetivo)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

describe('UsuariosService: cambio de clave obligatorio para adultos', () => {
  /** Servicio con una base simulada donde el usuario 40 tiene el rol indicado. */
  function conObjetivo(idRol: Rol) {
    const tx = {
      usuario: { update: jest.fn().mockResolvedValue({ idUsuario: 40 }), create: jest.fn().mockResolvedValue({ idUsuario: 40 }) },
      sesion: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      sesionToken: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      auditoria: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue({ idRol, idColegio: COLEGIO, rutUsuario: '1', correo: 'a@b.cl', telefonoUsuario: '1' }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      vinculoEstudiante: { count: jest.fn().mockResolvedValue(0) },
      actividad: { count: jest.fn().mockResolvedValue(0) },
      archivoBiblioteca: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    const servicio = new UsuariosService(prisma as never, {} as never);
    const datos = () => tx.usuario.update.mock.calls[0][0].data;
    return { servicio, datos };
  }
  const admin = { idUsuario: 1, idRol: Rol.ADMINISTRADOR };

  it('el admin le pone clave nueva a un profesor: debe cambiarla al entrar', async () => {
    const { servicio, datos } = conObjetivo(Rol.PROFESOR);
    await servicio.actualizar(admin, 40, { password: 'clave-temporal-1' });
    expect(datos().debeCambiarClave).toBe(true);
  });

  it('el admin le pone clave nueva a un estudiante: NO queda obligado', async () => {
    const { servicio, datos } = conObjetivo(Rol.ESTUDIANTE);
    await servicio.actualizar(admin, 40, { password: 'clave-temporal-1' });
    expect(datos().debeCambiarClave).toBe(false);
  });

  it('editar otros datos de un adulto no cambia la marca', async () => {
    const { servicio, datos } = conObjetivo(Rol.APODERADO);
    await servicio.actualizar(admin, 40, { primerNombre: 'Ana' });
    expect(datos().debeCambiarClave).toBeUndefined();
  });
});

describe('UsuariosService: eliminar', () => {
  /** Base simulada donde el usuario 40 es el objetivo; anota qué se borró. */
  function crear(objetivo: { idRol: Rol; idColegio?: number; archivos?: number } | null) {
    const orden: string[] = [];
    const tabla = (nombre: string) => ({
      deleteMany: jest.fn(() => (orden.push(nombre), Promise.resolve({ count: 3 }))),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      delete: jest.fn(() => (orden.push(nombre), Promise.resolve({}))),
      create: jest.fn().mockResolvedValue({}),
    });
    const tx = {
      resultadoPintado: tabla('pintado'), resultadoPronunciacion: tabla('pronunciacion'),
      resultadoSign: tabla('sign'), resultadoUnePalabras: tabla('une'), actividad: tabla('actividad'),
      sesionToken: tabla('token'), sesion: tabla('sesion'), vinculoEstudiante: tabla('vinculo'),
      usuario: tabla('usuario'), auditoria: tabla('auditoria'),
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn(({ where }: { where: { idUsuario: number } }) =>
          Promise.resolve(
            where.idUsuario !== 40
              ? { idColegio: COLEGIO }
              : objetivo && {
                  idRol: objetivo.idRol,
                  idColegio: objetivo.idColegio ?? COLEGIO,
                  _count: { archivos: objetivo.archivos ?? 0 },
                },
          ),
        ),
      },
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    return { servicio: new UsuariosService(prisma as never, {} as never), tx, orden, prisma };
  }
  const admin = { idUsuario: 1, idRol: Rol.ADMINISTRADOR };
  const adminColegio = { idUsuario: 2, idRol: Rol.ADMIN_COLEGIO };

  it('borra primero lo que depende del usuario y deja el registro', async () => {
    const { servicio, tx, orden } = crear({ idRol: Rol.ESTUDIANTE });
    await servicio.eliminar(admin, 40);
    expect(orden).toEqual([
      'pintado', 'pronunciacion', 'sign', 'une', 'actividad', 'token', 'sesion', 'vinculo', 'usuario',
    ]);
    expect(tx.usuario.delete).toHaveBeenCalledWith({ where: { idUsuario: 40 } });
    expect(tx.auditoria.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ idActor: 1, idUsuarioAfectado: 40, accion: 'eliminar_usuario' }),
    });
  });

  it('los usuarios que creó pasan a quien lo elimina', async () => {
    const { servicio, tx } = crear({ idRol: Rol.PROFESOR });
    await servicio.eliminar(adminColegio, 40);
    expect(tx.usuario.updateMany).toHaveBeenCalledWith({ where: { creadoPor: 40 }, data: { creadoPor: 2 } });
  });

  it.each([
    ['la propia cuenta', { idUsuario: 40, idRol: Rol.ADMINISTRADOR }, { idRol: Rol.ADMINISTRADOR }, BadRequestException],
    ['un usuario que no existe', admin, null, NotFoundException],
    ['alguien de otro colegio', adminColegio, { idRol: Rol.ESTUDIANTE, idColegio: 2 }, ForbiddenException],
    ['admin. colegio → administrador', adminColegio, { idRol: Rol.ADMINISTRADOR }, ForbiddenException],
    ['alguien con recursos en la biblioteca', admin, { idRol: Rol.PROFESOR, archivos: 2 }, ConflictException],
  ])('rechaza: %s', async (_caso, quien, objetivo, error) => {
    const { servicio, prisma } = crear(objetivo);
    await expect(servicio.eliminar(quien, 40)).rejects.toBeInstanceOf(error);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('UsuariosService: colegio de cada usuario', () => {
  /** El usuario 40 tiene este rol y colegio; existen los colegios 1 y 2. */
  function crear(objetivo: { idRol: Rol; idColegio: number | null }, vinculos = 0) {
    const tx = {
      usuario: { create: jest.fn().mockResolvedValue({ idUsuario: 41 }), update: jest.fn().mockResolvedValue({}) },
      sesion: { updateMany: jest.fn() }, sesionToken: { updateMany: jest.fn() },
      auditoria: { create: jest.fn() },
    };
    const prisma = {
      usuario: {
        findUnique: jest.fn(({ where }: { where: { idUsuario: number } }) =>
          Promise.resolve(where.idUsuario === 40 ? { ...objetivo, rutUsuario: '1', correo: 'a@b.cl', telefonoUsuario: '1' } : { idColegio: 1 }),
        ),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      colegio: {
        findFirst: jest.fn(({ where }: { where: { idColegio: number } }) =>
          Promise.resolve([1, 2].includes(where.idColegio) ? { idColegio: where.idColegio } : null),
        ),
      },
      vinculoEstudiante: { count: jest.fn().mockResolvedValue(vinculos) },
      actividad: { count: jest.fn().mockResolvedValue(0) },
      archivoBiblioteca: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    };
    return {
      servicio: new UsuariosService(prisma as never, {} as never),
      creado: () => tx.usuario.create.mock.calls[0][0].data.idColegio as number | null,
      editado: () => tx.usuario.update.mock.calls[0][0].data.idColegio as number | null,
    };
  }
  const admin = { idUsuario: 1, idRol: Rol.ADMINISTRADOR };
  const profe = { idRol: Rol.PROFESOR, idColegio: 1 };
  const nuevo = (idRol: Rol, idColegio?: number) => ({
    idRol, idColegio, rutUsuario: '111111111', password: 'clave-de-prueba', primerNombre: 'Ana', aPaterno: 'Soto',
    correo: 'x@y.cl', telefonoUsuario: '12345678',
  });

  it('un Administrador nuevo queda sin colegio, aunque se envíe uno', async () => {
    const { servicio, creado } = crear(profe);
    await servicio.crear(admin, nuevo(Rol.ADMINISTRADOR, 1));
    expect(creado()).toBeNull();
  });

  it('los demás necesitan un colegio que exista', async () => {
    const { servicio, creado } = crear(profe);
    await expect(servicio.crear(admin, nuevo(Rol.PROFESOR))).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.crear(admin, nuevo(Rol.PROFESOR, 9))).rejects.toBeInstanceOf(BadRequestException);
    await servicio.crear(admin, nuevo(Rol.PROFESOR, 2));
    expect(creado()).toBe(2);
  });

  it('el Administrador cambia de colegio a un profesor sin vínculos', async () => {
    const { servicio, editado } = crear(profe);
    await servicio.actualizar(admin, 40, { idColegio: 2 });
    expect(editado()).toBe(2);
    await expect(crear(profe, 1).servicio.actualizar(admin, 40, { idColegio: 2 })).rejects.toBeInstanceOf(ConflictException);
  });

  it('el admin. de colegio no cambia el colegio de nadie', async () => {
    const { servicio } = crear(profe);
    await expect(
      servicio.actualizar({ idUsuario: 2, idRol: Rol.ADMIN_COLEGIO }, 40, { idColegio: 2 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('al pasar a Administrador pierde el colegio, y al dejar de serlo necesita uno', async () => {
    const sube = crear(profe);
    await sube.servicio.actualizar(admin, 40, { idRol: Rol.ADMINISTRADOR });
    expect(sube.editado()).toBeNull();
    const baja = crear({ idRol: Rol.ADMINISTRADOR, idColegio: null });
    await expect(baja.servicio.actualizar(admin, 40, { idRol: Rol.PROFESOR })).rejects.toBeInstanceOf(BadRequestException);
  });
});
