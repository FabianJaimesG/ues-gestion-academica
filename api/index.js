// Función de Vercel: sirve la API compilada (dist/) con los datos de ejemplo ya cargados.
// En local se sigue usando src/server.ts (npm run dev).
import { createApp } from '../dist/app.js';
import { seedDemoData } from '../dist/seed.js';

seedDemoData();

export default createApp();
