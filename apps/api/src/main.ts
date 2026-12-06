import { createApp } from './bootstrap.js';
import { config } from './config.js';

const app = await createApp();
const c = config();
await app.listen(c.PORT, '0.0.0.0');
console.log(`SLOTTER API listening on :${c.PORT} (${c.NODE_ENV})`);
