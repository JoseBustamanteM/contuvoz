import { IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

/** Temas de la biblioteca, espejo de TEMAS en el frontend
 *  (src/app/interfaces/biblioteca.interface.ts). */
export const TEMAS = ['senas', 'modulacion', 'letras', 'palabras', 'cuentos'] as const;

const Recortar = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Recorta y convierte "" en null: en un formulario, vacío es "sin dato". */
const VacioANull = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));

/**
 * Campos de texto de un recurso. Llegan como multipart/form-data junto a los
 * archivos `imagen` y `pdf`, por eso todo es texto.
 */
export class RecursoDto {
  @Recortar()
  @IsString()
  @Length(1, 200, { message: 'El título es obligatorio (máximo 200 letras)' })
  titulo!: string;

  @VacioANull()
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'La descripción no puede superar 1000 letras' })
  descripcion?: string | null;

  /** Qué se ve en la imagen. Obligatorio: es lo que se muestra en la tarjeta
   *  cuando no hay imagen y lo que lee un lector de pantalla. */
  @Recortar()
  @IsString()
  @Length(1, 500, { message: 'Falta contar qué se ve en la imagen (máximo 500 letras)' })
  descripcionImagen!: string;

  @VacioANull()
  @IsOptional()
  @IsIn(TEMAS, { message: 'El tema no existe' })
  tema?: string | null;
}

/** Al editar, además se puede quitar un archivo sin reemplazarlo. */
export class EditarRecursoDto extends RecursoDto {
  @IsOptional()
  @IsIn(['1'])
  quitarImagen?: string;

  @IsOptional()
  @IsIn(['1'])
  quitarPdf?: string;
}
