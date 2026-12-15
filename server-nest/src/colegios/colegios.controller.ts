import {
  Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseIntPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-aut-guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UsuarioActual, type UsuarioToken } from '../auth/decorators/usuario-actual.decorator';
import { Rol } from '../enums/rol.enum';
import { ColegiosService } from './colegios.service';
import { ColegioDto } from './dto/colegio.dto';

/** Los colegios los maneja solo el Administrador de la app. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.ADMINISTRADOR)
@Controller('colegios')
export class ColegiosController {
  constructor(private colegiosService: ColegiosService) {}

  @Get()
  async listar() {
    return this.colegiosService.listar();
  }

  @Post()
  async crear(@UsuarioActual() actor: UsuarioToken, @Body() dto: ColegioDto, @Ip() ip: string) {
    return this.colegiosService.crear(actor, dto, ip);
  }

  @Patch(':id')
  async editar(
    @UsuarioActual() actor: UsuarioToken,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ColegioDto,
    @Ip() ip: string,
  ) {
    return this.colegiosService.editar(actor, id, dto, ip);
  }

  @Delete(':id')
  @HttpCode(204)
  async eliminar(
    @UsuarioActual() actor: UsuarioToken,
    @Param('id', ParseIntPipe) id: number,
    @Ip() ip: string,
  ): Promise<void> {
    await this.colegiosService.eliminar(actor, id, ip);
  }
}
