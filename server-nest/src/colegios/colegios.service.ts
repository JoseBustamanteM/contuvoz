import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { registrarAuditoria } from '../auditoria/auditoria';
import type { UsuarioToken } from '../auth/decorators/usuario-actual.decorator';
import { Rol } from '../enums/rol.enum';
import { PrismaService } from '../prisma/prisma.service';
import { ColegioDto } from './dto/colegio.dto';

const SELECT_COLEGIO = {
  idColegio: true,
  nomColegio: true,
  direcColegio: true,
  colegioNormal: true,
} as const satisfies Prisma.ColegioSelect;

type Fila = Prisma.ColegioGetPayload<{ select: typeof SELECT_COLEGIO }>;

@Injectable()
export class ColegiosService {
  constructor(private prisma: PrismaService) {}

  async listar() {
    const [filas, conteos] = await Promise.all([
      this.prisma.colegio.findMany({
        where: { activo: true },
        select: SELECT_COLEGIO,
        orderBy: { nomColegio: 'asc' },
      }),
      this.prisma.usuario.groupBy({ by: ['idColegio', 'idRol'], _count: true }),
    ]);
    return filas.map((f) => {
      const suyos = conteos.filter((c) => c.idColegio === f.idColegio);
      const deRol = (rol: Rol) => suyos.find((c) => c.idRol === rol)?._count ?? 0;
      return {
        ...this.presentar(f),
        estudiantes: deRol(Rol.ESTUDIANTE),
        profesores: deRol(Rol.PROFESOR),
        usuarios: suyos.reduce((total, c) => total + c._count, 0),
      };
    });
  }

  async crear(actor: UsuarioToken, dto: ColegioDto, ip?: string) {
    await this.exigirNombreLibre(dto.nombre);
    return this.prisma.$transaction(async (tx) => {
      const fila = await tx.colegio.create({ data: this.datos(dto), select: SELECT_COLEGIO });
      await registrarAuditoria(tx, {
        idActor: actor.idUsuario,
        accion: 'crear_colegio',
        detalle: { idColegio: fila.idColegio, nombre: fila.nomColegio },
        ip,
      });
      return this.presentar(fila);
    });
  }

  async editar(actor: UsuarioToken, idColegio: number, dto: ColegioDto, ip?: string) {
    const antes = await this.buscar(idColegio);
    await this.exigirNombreLibre(dto.nombre, idColegio);
    return this.prisma.$transaction(async (tx) => {
      const fila = await tx.colegio.update({
        where: { idColegio }, data: this.datos(dto), select: SELECT_COLEGIO,
      });
      await registrarAuditoria(tx, {
        idActor: actor.idUsuario,
        accion: 'editar_colegio',
        detalle: { idColegio, nombreAntes: antes.nomColegio, nombre: fila.nomColegio },
        ip,
      });
      return this.presentar(fila);
    });
  }

  /** Solo un colegio sin usuarios: es para corregir uno creado por error. */
  async eliminar(actor: UsuarioToken, idColegio: number, ip?: string): Promise<void> {
    const fila = await this.buscar(idColegio);
    if ((await this.prisma.usuario.count({ where: { idColegio } })) > 0) {
      throw new ConflictException('No se puede eliminar: el colegio tiene usuarios.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.colegio.delete({ where: { idColegio } });
      await registrarAuditoria(tx, {
        idActor: actor.idUsuario,
        accion: 'eliminar_colegio',
        detalle: { idColegio, nombre: fila.nomColegio },
        ip,
      });
    });
  }

  private async buscar(idColegio: number): Promise<Fila> {
    const fila = await this.prisma.colegio.findFirst({
      where: { idColegio, activo: true }, select: SELECT_COLEGIO,
    });
    if (!fila) throw new NotFoundException('El colegio no existe');
    return fila;
  }

  /** La base compara sin distinguir mayúsculas ni tildes. */
  private async exigirNombreLibre(nomColegio: string, menos?: number) {
    const repetido = await this.prisma.colegio.findFirst({
      where: { nomColegio, ...(menos ? { idColegio: { not: menos } } : {}) },
      select: { idColegio: true },
    });
    if (repetido) throw new ConflictException('Ya existe un colegio con ese nombre');
  }

  private datos(dto: ColegioDto) {
    return {
      nomColegio: dto.nombre,
      direcColegio: dto.direccion || null,
      colegioNormal: !dto.especial,
    };
  }

  private presentar(f: Fila) {
    return {
      idColegio: f.idColegio,
      nomColegio: f.nomColegio,
      direccion: f.direcColegio,
      especial: !f.colegioNormal,
    };
  }
}
