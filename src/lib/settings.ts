// Podesavanja aplikacije: podrazumevane vrednosti (config.js, promenljive okruzenja) + izmene admina iz tabele app_settings.
import { CONFIG } from '../../public/shared/config.js';
import { coordinatorCanApprove, type Env } from '../env';

export interface AppSettings {
  /** Koordinatori smeju da odobravaju i odbijaju zahteve za pristup u svojoj nadleznosti. */
  koordinatorOdobrava: boolean;
  /** Najvise mesta u jednom zahtevu (i u jednom "Dodaj mesta"). */
  maxMesta: number;
  /** Da li stranica za prijavu prima nove zahteve za pristup. */
  prijemOtvoren: boolean;
  funkcije: string[];
  glasanje: string[];
  obuka: string[];
  /** Fiksno: od prioriteta zavise sortiranje i boje. */
  prioriteti: string[];
}

export const LIST_KEYS = ['funkcije', 'glasanje', 'obuka'] as const;
export type ListKey = typeof LIST_KEYS[number];
export const RULE_KEYS = ['koordinatorOdobrava', 'maxMesta', 'prijemOtvoren'] as const;

export function defaults(env: Env): AppSettings {
  return {
    koordinatorOdobrava: coordinatorCanApprove(env),
    maxMesta: CONFIG.maxMestaPoZahtevu,
    prijemOtvoren: true,
    funkcije: [...CONFIG.funkcije],
    glasanje: [...CONFIG.glasanje],
    obuka: [...CONFIG.obuka],
    prioriteti: [...CONFIG.prioriteti],
  };
}

export async function getSettings(db: D1Database, env: Env): Promise<AppSettings> {
  const s = defaults(env);
  const { results } = await db.prepare('SELECT key, value FROM app_settings').all<{ key: string; value: string }>();
  for (const r of results) {
    try {
      const v = JSON.parse(r.value);
      if ((LIST_KEYS as readonly string[]).includes(r.key) && Array.isArray(v) && v.length) (s as unknown as Record<string, unknown>)[r.key] = v.map(String);
      if (r.key === 'koordinatorOdobrava' || r.key === 'prijemOtvoren') (s as unknown as Record<string, unknown>)[r.key] = !!v;
      if (r.key === 'maxMesta' && Number.isInteger(v) && v >= 1 && v <= 1000) s.maxMesta = v;
    } catch { /* neispravan zapis se preskace, vazi podrazumevano */ }
  }
  return s;
}

/** Deo podesavanja koji vidi svaki prijavljen korisnik (liste za forme i ogranicenje broja mesta). */
export const publicConfig = (s: AppSettings) => ({
  funkcije: s.funkcije, prioriteti: s.prioriteti, glasanje: s.glasanje, obuka: s.obuka, maxMestaPoZahtevu: s.maxMesta,
});
