import { IsBoolean, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

/** Sin espacios de más: "  San  José " y "San José" son el mismo colegio. */
const Limpio = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  );

export class ColegioDto {
  @Limpio()
  @IsString()
  @Length(1, 200, { message: 'El nombre es obligatorio (máximo 200 letras)' })
  nombre!: string;

  @Limpio()
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'La dirección no puede superar 255 letras' })
  direccion?: string;

  /** false = colegio regular. */
  @IsBoolean()
  especial!: boolean;
}
