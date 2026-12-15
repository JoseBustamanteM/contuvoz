// src/biblioteca/archivos.ts
//
// Reconocer, guardar y borrar los archivos de la biblioteca.
import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import * as path from 'node:path';

/** Lo que se usa del archivo que entrega multer (en memoria). */
export interface ArchivoSubido {
  buffer: Buffer;
  size: number;
}

const MB = 1024 * 1024;
export const MAX_PDF = 20 * MB;
/** El navegador achica la imagen antes de subirla; esto es el tope. Con el PDF
 *  deben caber en el client_max_body_size de Nginx (25 MB). */
export const MAX_IMAGEN = 4 * MB;

export const TIPO_POR_EXTENSION: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

/**
 * Extensión según los primeros bytes. No se mira el nombre ni el tipo que
 * declara el navegador: cualquiera puede llamar "lamina.jpg" a otra cosa.
 */
export function extensionReal(b: Buffer): string | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return '.pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return '.jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') {
    return '.webp';
  }
  return null;
}

/** Extensión del PDF, o 400 si el archivo no es un PDF o pesa demasiado. */
export function validarPdf(archivo: ArchivoSubido): string {
  if (archivo.size > MAX_PDF) throw new BadRequestException('El PDF pesa más de 20 MB');
  if (extensionReal(archivo.buffer) !== '.pdf') throw new BadRequestException('El archivo no es un PDF');
  return '.pdf';
}

export function validarImagen(archivo: ArchivoSubido): string {
  if (archivo.size > MAX_IMAGEN) throw new BadRequestException('La imagen pesa más de 4 MB');
  const ext = extensionReal(archivo.buffer);
  if (!ext || ext === '.pdf') throw new BadRequestException('La imagen debe ser JPG, PNG o WEBP');
  return ext;
}

/** Guarda con un nombre al azar y devuelve ese nombre. Nunca se usa el nombre
 *  original: podría traer rutas ("../") o datos de alguien. */
export async function guardar(carpeta: string, archivo: ArchivoSubido, ext: string): Promise<string> {
  await mkdir(carpeta, { recursive: true });
  const nombre = randomUUID() + ext;
  await writeFile(path.join(carpeta, nombre), archivo.buffer, { flag: 'wx' });
  return nombre;
}

export async function borrar(carpeta: string, nombre: string | null | undefined): Promise<void> {
  if (nombre) await rm(path.join(carpeta, path.basename(nombre)), { force: true });
}
