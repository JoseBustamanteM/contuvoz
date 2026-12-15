// pdf.js interpreta los PDF en un worker, para no congelar la pantalla. Se
// compila junto con la app (y no como .mjs suelto) para que Nginx lo entregue
// como JavaScript.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs';
