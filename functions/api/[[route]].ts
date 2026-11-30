// Svi /api/* zahtevi idu u Hono aplikaciju (src/app.ts).
import { handle } from 'hono/cloudflare-pages';
import app from '../../src/app';

export const onRequest = handle(app);
