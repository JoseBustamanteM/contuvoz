import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { Rol } from '../enums/rol.enum';
import { extensionReal, MAX_IMAGEN, validarImagen, validarPdf } from './archivos';
import { BibliotecaService } from './biblioteca.service';

/**
 * Permisos de la biblioteca (ver la tabla en biblioteca.service.ts) y que los
 * archivos en disco acompañen siempre a lo que dice la base.
 */

const PDF = { buffer: Buffer.from('%PDF-1.7 contenido'), size: 18 };
const JPG = { buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]), size: 8 };
const HTML = { buffer: Buffer.from('<script>alert(1)</script>'), size: 25 };

/** Colegio de cada usuario. El Administrador (1) no tiene. */
const COLEGIO: Record<number, number | null> = { 1: null, 2: 1, 3: 2, 10: 1, 11: 1, 50: 1 };
const admin = { idUsuario: 1, idRol: Rol.ADMINISTRADOR };
const adminColegio = { idUsuario: 2, idRol: Rol.ADMIN_COLEGIO };
const adminOtroColegio = { idUsuario: 3, idRol: Rol.ADMIN_COLEGIO };
const profesor = { idUsuario: 10, idRol: Rol.PROFESOR };
const otroProfesor = { idUsuario: 11, idRol: Rol.PROFESOR };
const estudiante = { idUsuario: 50, idRol: Rol.ESTUDIANTE };

const dto = { titulo: 'La boca de la A', descripcionImagen: 'Una boca abierta' };

let carpeta: string;
beforeEach(() => { carpeta = mkdtempSync(path.join(tmpdir(), 'biblioteca-')); });
afterEach(() => rmSync(carpeta, { recursive: true, force: true }));
const enDisco = () => readdirSync(carpeta);

/** Base de mentira con una sola tabla en memoria. */
function crearServicio({ fallaAuditoria = false } = {}) {
  let filas: Record<string, any>[] = [];
  let siguiente = 1;
  const visibles = (where: any) =>
    filas.filter(
      (f) =>
        (where.idArchivo === undefined || f.idArchivo === where.idArchivo) &&
        (!where.usuario || where.usuario.OR.some((o: any) => o.idColegio === COLEGIO[f.idUsuario])),
    );
  const tx = {
    archivoBiblioteca: {
      create: jest.fn(({ data }: any) => {
        const idColegio = COLEGIO[data.idUsuario];
        const usuario = { idColegio, colegio: idColegio && { nomColegio: `Colegio ${idColegio}` } };
        const fila = { idArchivo: siguiente++, fechaSubido: new Date(0), usuario, ...data };
        filas.push(fila);
        return Promise.resolve(fila);
      }),
      update: jest.fn(({ where, data }: any) => {
        filas = filas.map((f) => (f.idArchivo === where.idArchivo ? { ...f, ...data } : f));
        return Promise.resolve(filas.find((f) => f.idArchivo === where.idArchivo));
      }),
      delete: jest.fn(({ where }: any) => {
        filas = filas.filter((f) => f.idArchivo !== where.idArchivo);
        return Promise.resolve({});
      }),
      findMany: jest.fn(({ where }: any) => Promise.resolve(visibles(where))),
      findFirst: jest.fn(({ where }: any) => Promise.resolve(visibles(where)[0] ?? null)),
    },
    auditoria: {
      create: jest.fn(() => (fallaAuditoria ? Promise.reject(new Error('base caída')) : Promise.resolve({}))),
    },
  };
  const prisma = {
    ...tx,
    usuario: {
      findUniqueOrThrow: jest.fn(({ where }: any) =>
        Promise.resolve({ idColegio: COLEGIO[where.idUsuario] }),
      ),
    },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const config = { get: () => carpeta };
  return { servicio: new BibliotecaService(prisma as never, config as never), tx };
}

describe('BibliotecaService: quién ve y quién cambia', () => {
  it('cada colegio ve solo lo suyo', async () => {
    const { servicio } = crearServicio();
    const { idArchivo } = await servicio.crear(profesor, dto, { imagen: JPG, pdf: PDF });

    await expect(servicio.listar(estudiante)).resolves.toHaveLength(1);
    await expect(servicio.listar(adminOtroColegio)).resolves.toHaveLength(0);
    await expect(servicio.nombreArchivo(estudiante, idArchivo, 'pdf')).resolves.toMatch(/\.pdf$/);
    await expect(servicio.nombreArchivo(adminOtroColegio, idArchivo, 'pdf')).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.eliminar(adminOtroColegio, idArchivo)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el Administrador ve lo de todos, con su colegio', async () => {
    const { servicio } = crearServicio();
    await servicio.crear(profesor, dto, { pdf: PDF });
    await servicio.crear(adminOtroColegio, dto, { pdf: PDF });
    const lista = await servicio.listar(admin);
    expect(lista.map((r) => r.colegio)).toEqual(['Colegio 1', 'Colegio 2']);
    expect((await servicio.listar(estudiante))[0]).not.toHaveProperty('colegio');
  });

  it('lo que sube el Administrador lo ven todos, y solo él lo cambia', async () => {
    const { servicio } = crearServicio();
    const { idArchivo } = await servicio.crear(admin, dto, { pdf: PDF });
    await expect(servicio.listar(estudiante)).resolves.toMatchObject([{ puedeCambiar: false }]);
    await expect(servicio.listar(adminOtroColegio)).resolves.toMatchObject([{ puedeCambiar: false }]);
    await expect(servicio.eliminar(adminColegio, idArchivo)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(servicio.eliminar(admin, idArchivo)).resolves.toBeUndefined();
  });

  it.each([
    ['quien lo subió', profesor, true],
    ['administrador', admin, true],
    ['admin. de su colegio', adminColegio, true],
    ['otro profesor', otroProfesor, false],
    ['estudiante', estudiante, false],
  ])('cambiar un recurso: %s → %s', async (_caso, actor, puede) => {
    const { servicio } = crearServicio();
    const { idArchivo } = await servicio.crear(profesor, dto, { imagen: JPG });

    expect((await servicio.listar(actor))[0].puedeCambiar).toBe(puede);
    if (puede) {
      await expect(servicio.editar(actor, idArchivo, dto, {})).resolves.toMatchObject({ idArchivo });
      await expect(servicio.eliminar(actor, idArchivo)).resolves.toBeUndefined();
      expect(enDisco()).toHaveLength(0);
    } else {
      await expect(servicio.editar(actor, idArchivo, dto, {})).rejects.toBeInstanceOf(ForbiddenException);
      await expect(servicio.eliminar(actor, idArchivo)).rejects.toBeInstanceOf(ForbiddenException);
      expect(enDisco()).toHaveLength(1);
    }
  });
});

describe('BibliotecaService: archivos', () => {
  it('acepta solo PDF o solo imagen, pero no ninguno', async () => {
    const { servicio } = crearServicio();
    await expect(servicio.crear(profesor, dto, { pdf: PDF })).resolves.toMatchObject({ tieneImagen: false, tienePdf: true });
    await expect(servicio.crear(profesor, dto, { imagen: JPG })).resolves.toMatchObject({ tieneImagen: true, tienePdf: false });
    await expect(servicio.crear(profesor, dto, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('si uno de los dos no sirve, no guarda ninguno', async () => {
    const { servicio } = crearServicio();
    await expect(servicio.crear(profesor, dto, { imagen: JPG, pdf: HTML })).rejects.toBeInstanceOf(BadRequestException);
    expect(enDisco()).toHaveLength(0);
  });

  it('si la base falla, no deja archivos sueltos', async () => {
    const { servicio } = crearServicio({ fallaAuditoria: true });
    await expect(servicio.crear(profesor, dto, { imagen: JPG, pdf: PDF })).rejects.toThrow('base caída');
    expect(enDisco()).toHaveLength(0);
  });

  it('al reemplazar o quitar, borra el archivo anterior', async () => {
    const { servicio } = crearServicio();
    const { idArchivo } = await servicio.crear(profesor, dto, { imagen: JPG, pdf: PDF });
    const antes = await servicio.nombreArchivo(profesor, idArchivo, 'imagen');

    await servicio.editar(profesor, idArchivo, dto, { imagen: JPG });
    expect(enDisco()).toHaveLength(2);
    expect(enDisco()).not.toContain(antes);

    await expect(servicio.editar(profesor, idArchivo, { ...dto, quitarImagen: '1' }, {})).resolves.toMatchObject({ tieneImagen: false });
    expect(enDisco()).toHaveLength(1);
    // Quitar también el PDF lo dejaría vacío.
    await expect(servicio.editar(profesor, idArchivo, { ...dto, quitarPdf: '1' }, {})).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('archivos: se reconocen por su contenido', () => {
  it('distingue los tipos aceptados y rechaza el resto', () => {
    expect(extensionReal(PDF.buffer)).toBe('.pdf');
    expect(extensionReal(JPG.buffer)).toBe('.jpg');
    expect(extensionReal(HTML.buffer)).toBeNull();
    expect(extensionReal(Buffer.alloc(0))).toBeNull();
    expect(() => validarImagen(PDF)).toThrow(BadRequestException);
    expect(() => validarPdf(JPG)).toThrow(BadRequestException);
    expect(() => validarImagen({ ...JPG, size: MAX_IMAGEN + 1 })).toThrow('4 MB');
  });
});
