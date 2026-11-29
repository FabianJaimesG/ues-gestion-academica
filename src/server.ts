import express from 'express';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { seedDemoData } from './seed.js';

const port = Number(process.env.PORT ?? 3000);
const demo = process.argv.includes('--seed');

if (demo) seedDemoData();

const app = createApp(undefined, { demo });
// Web panel for the guided tests: http://localhost:3000/app
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

app.listen(port, () => {
  console.log(`UES API listening on http://localhost:${port}` + (demo ? ` · panel: http://localhost:${port}/app` : ''));
});
