import { createApp } from './app.js';
import { seedDemoData } from './seed.js';

const port = Number(process.env.PORT ?? 3000);

if (process.argv.includes('--seed')) seedDemoData();

createApp().listen(port, () => {
  console.log(`UES API listening on http://localhost:${port}`);
});
