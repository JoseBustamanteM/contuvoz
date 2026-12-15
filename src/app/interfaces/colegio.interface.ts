export interface Colegio {
  idColegio: number;
  nomColegio: string;
  direccion: string | null;
  /** Escuela especial; si no, es un colegio regular. */
  especial: boolean;
  estudiantes: number;
  profesores: number;
  /** Todos los usuarios, de cualquier rol. Con usuarios no se puede eliminar. */
  usuarios: number;
}

export interface DatosColegio {
  nombre: string;
  direccion: string;
  especial: boolean;
}
