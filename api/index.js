// Función de Vercel: sirve la API compilada (dist/) con los datos de ejemplo ya cargados
// y el reinicio de la demo (POST /demo/reset). El panel web (public/app) lo sirve Vercel
// como archivo estático en /app. En local se sigue usando src/server.ts (npm run dev).
import { createApp } from '../dist/app.js';
import { seedDemoData } from '../dist/seed.js';

seedDemoData();

export default createApp(undefined, { demo: true });
