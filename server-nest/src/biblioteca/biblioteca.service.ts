import {
  BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { registrarAuditoria } from '../auditoria/auditoria';
import type { UsuarioToken } from '../auth/decorators/usuario-actual.decorator';
import type { Entorno } from '../config/entorno';
import { Rol } from '../enums/rol.enum';
import { PrismaService } from '../prisma/prisma.service';
import { ArchivoSubido, borrar, guardar, validarImagen, validarPdf } from './archivos';
import { EditarRecursoDto, RecursoDto } from './dto/recurso.dto';

export interface ArchivosRecurso {
  imagen?: ArchivoSubido;
  pdf?: ArchivoSubido;
}

const SELECT_RECURSO = {
  idArchivo: true,
  tituloArchivo: true,
  descripcionArchivo: true,
  tema: true,
  descripcionImagen: true,
  fechaSubido: true,
  idUsuario: true,
  imagenUrl: true,
  rutaArchivoUrl: true,
  usuario: { select: { idColegio: true, colegio: { select: { nomColegio: true } } } },
} as const satisfies Prisma.ArchivoBibliotecaSelect;

type Fila = Prisma.ArchivoBibliotecaGetPayload<{ select: typeof SELECT_RECURSO }>;

/**
 * Reglas de la biblioteca:
 *
 * | Acción            | Quién                                                    |
 * |-------------------|----------------------------------------------------------|
 * | Ver               | Lo de su colegio y lo que subió un Administrador ·       |
 * |                   | el Administrador, lo de todos                            |
 * | Subir             | Profesor · Admin. Colegio · Administrador                |
 * | Editar y eliminar | Profesor, lo suyo · Admin. Colegio, lo de su colegio ·   |
 * |                   | Administrador, todo                                      |
 *
 * El colegio de un recurso es el de quien lo subió. El Administrador no tiene
 * colegio: lo que sube es para todos. Un recurso de otro colegio
 * responde 404, igual que uno que no existe.
 */
@Injectable()
export class BibliotecaService {
  private readonly logger = new Logger('Biblioteca');
  readonly carpeta: string;

  constructor(
    private prisma: PrismaService,
    config: ConfigService<Entorno, true>,
  ) {
    this.carpeta = config.get('ARCHIVOS_DIR', { infer: true });
  }

  async listar(actor: UsuarioToken) {
    const filas = await this.prisma.archivoBiblioteca.findMany({
      where: await this.visiblesPara(actor),
      select: SELECT_RECURSO,
      orderBy: [{ fechaSubido: 'desc' }, { idArchivo: 'desc' }],
    });
    return filas.map((f) => this.presentar(actor, f));
  }

  /** Nombre en disco de la imagen o el PDF, si el actor puede verlo. */
  async nombreArchivo(actor: UsuarioToken, id: number, cual: 'imagen' | 'pdf'): Promise<string> {
    const fila = await this.buscar(actor, id);
    const nombre = cual === 'imagen' ? fila.imagenUrl : fila.rutaArchivoUrl;
    if (!nombre) throw new NotFoundException('El recurso no tiene ese archivo');
    return nombre;
  }

  async crear(actor: UsuarioToken, dto: RecursoDto, archivos: ArchivosRecurso, ip?: string) {
    if (!archivos.imagen && !archivos.pdf) {
      throw new BadRequestException('Sube una imagen o un PDF');
    }
    const nuevos = await this.guardarArchivos(archivos);

    const fila = await this.oBorrar(nuevos, () =>
      this.prisma.$transaction(async (tx) => {
        const creada = await tx.archivoBiblioteca.create({
          data: {
            ...this.textos(dto),
            imagenUrl: nuevos.imagen,
            rutaArchivoUrl: nuevos.pdf,
            tipoArchivo: nuevos.pdf ? 'pdf' : 'imagen',
            idUsuario: actor.idUsuario,
          },
          select: SELECT_RECURSO,
        });
        await registrarAuditoria(tx, {
          idActor: actor.idUsuario,
          accion: 'subir_recurso',
          detalle: { idArchivo: creada.idArchivo, titulo: creada.tituloArchivo },
          ip,
        });
        return creada;
      }),
    );
    return this.presentar(actor, fila);
  }

  async editar(
    actor: UsuarioToken, id: number, dto: EditarRecursoDto, archivos: ArchivosRecurso, ip?: string,
  ) {
    const antes = await this.buscarParaCambiar(actor, id);
    const quedaImagen = archivos.imagen || (antes.imagenUrl && !dto.quitarImagen);
    const quedaPdf = archivos.pdf || (antes.rutaArchivoUrl && !dto.quitarPdf);
    if (!quedaImagen && !quedaPdf) {
      throw new BadRequestException('El recurso debe tener una imagen o un PDF');
    }

    const nuevos = await this.guardarArchivos(archivos);
    const imagenUrl = nuevos.imagen ?? (quedaImagen ? antes.imagenUrl : null);
    const rutaArchivoUrl = nuevos.pdf ?? (quedaPdf ? antes.rutaArchivoUrl : null);

    const fila = await this.oBorrar(nuevos, () =>
      this.prisma.$transaction(async (tx) => {
        const editada = await tx.archivoBiblioteca.update({
          where: { idArchivo: id },
          data: {
            ...this.textos(dto),
            imagenUrl,
            rutaArchivoUrl,
            tipoArchivo: rutaArchivoUrl ? 'pdf' : 'imagen',
          },
          select: SELECT_RECURSO,
        });
        await registrarAuditoria(tx, {
          idActor: actor.idUsuario,
          idUsuarioAfectado: antes.idUsuario,
          accion: 'editar_recurso',
          detalle: { idArchivo: id, titulo: editada.tituloArchivo },
          ip,
        });
        return editada;
      }),
    );

    // Los archivos viejos se borran al final: si algo fallaba antes, el
    // recurso seguía entero.
    if (antes.imagenUrl !== imagenUrl) await this.borrarSinFallar(antes.imagenUrl);
    if (antes.rutaArchivoUrl !== rutaArchivoUrl) await this.borrarSinFallar(antes.rutaArchivoUrl);
    return this.presentar(actor, fila);
  }

  async eliminar(actor: UsuarioToken, id: number, ip?: string): Promise<void> {
    const fila = await this.buscarParaCambiar(actor, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.archivoBiblioteca.delete({ where: { idArchivo: id } });
      await registrarAuditoria(tx, {
        idActor: actor.idUsuario,
        idUsuarioAfectado: fila.idUsuario,
        accion: 'eliminar_recurso',
        detalle: { idArchivo: id, titulo: fila.tituloArchivo },
        ip,
      });
    });
    await this.borrarSinFallar(fila.imagenUrl);
    await this.borrarSinFallar(fila.rutaArchivoUrl);
  }

  // ── Permisos ─────────────────────────────────────────────

  private async visiblesPara(actor: UsuarioToken): Promise<Prisma.ArchivoBibliotecaWhereInput> {
    if (actor.idRol === Rol.ADMINISTRADOR) return {};
    const { idColegio } = await this.prisma.usuario.findUniqueOrThrow({
      where: { idUsuario: actor.idUsuario },
      select: { idColegio: true },
    });
    return { usuario: { OR: [{ idColegio }, { idColegio: null }] } };
  }

  private async buscar(actor: UsuarioToken, id: number): Promise<Fila> {
    const fila = await this.prisma.archivoBiblioteca.findFirst({
      where: { idArchivo: id, ...(await this.visiblesPara(actor)) },
      select: SELECT_RECURSO,
    });
    if (!fila) throw new NotFoundException('El recurso no existe');
    return fila;
  }

  private async buscarParaCambiar(actor: UsuarioToken, id: number): Promise<Fila> {
    const fila = await this.buscar(actor, id);
    if (!this.puedeCambiar(actor, fila)) {
      throw new ForbiddenException('Solo puedes cambiar los recursos que subiste tú');
    }
    return fila;
  }

  private puedeCambiar(actor: UsuarioToken, fila: Fila): boolean {
    if (actor.idRol === Rol.ADMINISTRADOR) return true;
    // Lo que subió un Administrador lo usan también los demás colegios.
    if (actor.idRol === Rol.ADMIN_COLEGIO) return fila.usuario.idColegio !== null;
    return actor.idRol === Rol.PROFESOR && fila.idUsuario === actor.idUsuario;
  }

  // ── Datos ────────────────────────────────────────────────

  private presentar(actor: UsuarioToken, f: Fila) {
    return {
      idArchivo: f.idArchivo,
      titulo: f.tituloArchivo,
      descripcion: f.descripcionArchivo,
      tema: f.tema,
      descripcionImagen: f.descripcionImagen,
      fechaSubido: f.fechaSubido,
      tieneImagen: f.imagenUrl !== null,
      tienePdf: f.rutaArchivoUrl !== null,
      puedeCambiar: this.puedeCambiar(actor, f),
      // Solo el Administrador ve recursos de varios colegios. null = para todos.
      ...(actor.idRol === Rol.ADMINISTRADOR ? { colegio: f.usuario.colegio?.nomColegio ?? null } : {}),
    };
  }

  private textos(dto: RecursoDto) {
    return {
      tituloArchivo: dto.titulo,
      descripcionArchivo: dto.descripcion ?? null,
      descripcionImagen: dto.descripcionImagen,
      tema: dto.tema ?? null,
    };
  }

  // ── Archivos ─────────────────────────────────────────────

  private async guardarArchivos({ imagen, pdf }: ArchivosRecurso) {
    // Se validan los dos antes de escribir ninguno.
    const extImagen = imagen && validarImagen(imagen);
    const extPdf = pdf && validarPdf(pdf);
    const nuevos: { imagen: string | null; pdf: string | null } = { imagen: null, pdf: null };
    return this.oBorrar(nuevos, async () => {
      if (imagen && extImagen) nuevos.imagen = await guardar(this.carpeta, imagen, extImagen);
      if (pdf && extPdf) nuevos.pdf = await guardar(this.carpeta, pdf, extPdf);
      return nuevos;
    });
  }

  /** Si `accion` falla, borra los archivos recién guardados: no quedan
   *  archivos sueltos que nadie ve. */
  private async oBorrar<T>(
    nuevos: { imagen: string | null; pdf: string | null }, accion: () => Promise<T>,
  ): Promise<T> {
    try {
      return await accion();
    } catch (error) {
      await this.borrarSinFallar(nuevos.imagen);
      await this.borrarSinFallar(nuevos.pdf);
      throw error;
    }
  }

  /** La base ya quedó bien: un archivo que no se pudo borrar solo ocupa
   *  espacio, no es motivo para responder error. */
  private async borrarSinFallar(nombre: string | null) {
    try {
      await borrar(this.carpeta, nombre);
    } catch (error) {
      this.logger.warn(`No se pudo borrar ${nombre}: ${String(error)}`);
    }
  }
}
