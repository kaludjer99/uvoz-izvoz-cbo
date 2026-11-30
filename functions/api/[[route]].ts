// Svi /api/* zahtevi idu u API ruter (src/app.ts).
import { handle } from '../../src/lib/router';
import app from '../../src/app';

export const onRequest = handle(app);
