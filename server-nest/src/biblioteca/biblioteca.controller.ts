import {
  Body, Controller, Delete, Get, HttpCode, Ip, NotFoundException, Param, ParseIntPipe, Patch, Post,
  Res, UploadedFiles, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import * as path from 'node:path';
import { JwtAuthGuard } from '../auth/guards/jwt-aut-guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UsuarioActual, type UsuarioToken } from '../auth/decorators/usuario-actual.decorator';
import { Rol } from '../enums/rol.enum';
import { type ArchivoSubido, MAX_PDF, TIPO_POR_EXTENSION } from './archivos';
import { BibliotecaService } from './biblioteca.service';
import { EditarRecursoDto, RecursoDto } from './dto/recurso.dto';

/** Como máximo una `imagen` y un `pdf`, en memoria. Los guards corren antes:
 *  a quien no puede subir se le rechaza sin recibir el archivo. */
const Archivos = () =>
  UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'imagen', maxCount: 1 },
        { name: 'pdf', maxCount: 1 },
      ],
      { limits: { fileSize: MAX_PDF, files: 2, fields: 10, fieldSize: 10_000 } },
    ),
  );

interface Subidos {
  imagen?: ArchivoSubido[];
  pdf?: ArchivoSubido[];
}

const primeros = (a?: Subidos) => ({ imagen: a?.imagen?.[0], pdf: a?.pdf?.[0] });

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('biblioteca')
export class BibliotecaController {
  constructor(private biblioteca: BibliotecaService) {}

  @Get()
  async listar(@UsuarioActual() actor: UsuarioToken) {
    return this.biblioteca.listar(actor);
  }

  @Get(':id/imagen')
  async imagen(
    @UsuarioActual() actor: UsuarioToken, @Param('id', ParseIntPipe) id: number, @Res() res: Response,
  ) {
    await this.enviar(res, await this.biblioteca.nombreArchivo(actor, id, 'imagen'));
  }

  @Get(':id/pdf')
  async pdf(
    @UsuarioActual() actor: UsuarioToken, @Param('id', ParseIntPipe) id: number, @Res() res: Response,
  ) {
    await this.enviar(res, await this.biblioteca.nombreArchivo(actor, id, 'pdf'));
  }

  @Roles(Rol.ADMINISTRADOR, Rol.ADMIN_COLEGIO, Rol.PROFESOR)
  @Post()
  @Archivos()
  async crear(
    @UsuarioActual() actor: UsuarioToken,
    @Body() dto: RecursoDto,
    @UploadedFiles() archivos: Subidos | undefined,
    @Ip() ip: string,
  ) {
    return this.biblioteca.crear(actor, dto, primeros(archivos), ip);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.ADMIN_COLEGIO, Rol.PROFESOR)
  @Patch(':id')
  @Archivos()
  async editar(
    @UsuarioActual() actor: UsuarioToken,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditarRecursoDto,
    @UploadedFiles() archivos: Subidos | undefined,
    @Ip() ip: string,
  ) {
    return this.biblioteca.editar(actor, id, dto, primeros(archivos), ip);
  }

  @Roles(Rol.ADMINISTRADOR, Rol.ADMIN_COLEGIO, Rol.PROFESOR)
  @Delete(':id')
  @HttpCode(204)
  async eliminar(
    @UsuarioActual() actor: UsuarioToken, @Param('id', ParseIntPipe) id: number, @Ip() ip: string,
  ) {
    await this.biblioteca.eliminar(actor, id, ip);
  }

  /** no-cache: el navegador guarda el archivo, pero pregunta cada vez si puede
   *  usarlo, y así siempre se revisa el permiso. */
  private enviar(res: Response, nombre: string): Promise<void> {
    return new Promise((listo, fallo) => {
      res.sendFile(
        nombre,
        {
          root: this.biblioteca.carpeta,
          cacheControl: false,
          headers: {
            'Cache-Control': 'private, no-cache',
            'Content-Type': TIPO_POR_EXTENSION[path.extname(nombre)] ?? 'application/octet-stream',
          },
        },
        (error) => {
          if (!error || res.headersSent) listo();
          else fallo(new NotFoundException('El archivo no está disponible'));
        },
      );
    });
  }
}
