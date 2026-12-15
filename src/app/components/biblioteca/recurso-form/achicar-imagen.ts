/** Lado más largo con que se guarda una imagen. */
const LADO_MAXIMO = 1400;

/**
 * Achica una foto antes de subirla: las de celular pesan varios MB y el niño
 * las vería aparecer de a poco. Al redibujarla también se pierden los datos
 * ocultos de la foto, como el lugar donde se tomó.
 *
 * Falla si el navegador no puede leer el archivo como imagen.
 */
export async function achicarImagen(archivo: Blob): Promise<Blob> {
  const foto = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAXIMO / Math.max(foto.width, foto.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.max(1, Math.round(foto.width * escala));
  lienzo.height = Math.max(1, Math.round(foto.height * escala));

  const ctx = lienzo.getContext('2d')!;
  // JPG no tiene transparencia: sin esto, el fondo de un PNG saldría negro.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(foto, 0, 0, lienzo.width, lienzo.height);
  foto.close();

  return new Promise((listo, fallo) =>
    lienzo.toBlob((b) => (b ? listo(b) : fallo(new Error('toBlob'))), 'image/jpeg', 0.85),
  );
}
