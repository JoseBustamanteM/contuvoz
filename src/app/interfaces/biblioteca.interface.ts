/** Un recurso de la biblioteca, como lo entrega GET /api/biblioteca. */
export interface Recurso {
  idArchivo: number;
  titulo: string;
  descripcion: string | null;
  tema: ClaveTema | null;
  /** Qué se ve en la imagen. Si no hay imagen, se muestra en su lugar. */
  descripcionImagen: string;
  fechaSubido: string;
  tieneImagen: boolean;
  tienePdf: boolean;
  /** Si el usuario actual puede editarlo o eliminarlo (lo decide el servidor). */
  puedeCambiar: boolean;
  /** Solo le llega al Administrador, que ve los de todos: de qué colegio es.
   *  null = lo subió un Administrador y lo ven todos los colegios. */
  colegio?: string | null;
}

/** Lo que se envía al subir o editar. */
export interface DatosRecurso {
  titulo: string;
  descripcion: string;
  descripcionImagen: string;
  tema: ClaveTema | '';
  imagen: Blob | null;
  pdf: File | null;
  quitarImagen: boolean;
  quitarPdf: boolean;
}

/** Temas, espejo de TEMAS en el backend (src/biblioteca/dto/recurso.dto.ts). */
export const TEMAS = [
  { clave: 'senas', nombre: 'Señas', img: 'images/gecko-comunicate.webp' },
  { clave: 'modulacion', nombre: 'Modulación', img: 'images/gecko-habla.webp' },
  { clave: 'letras', nombre: 'Letras', img: 'images/gecko-dibujando.webp' },
  { clave: 'palabras', nombre: 'Palabras', img: 'images/une-palabras.webp' },
  { clave: 'cuentos', nombre: 'Cuentos', img: 'images/gecko-hablemos.webp' },
] as const;

export type ClaveTema = (typeof TEMAS)[number]['clave'];

export const MAX_MB_PDF = 20;
