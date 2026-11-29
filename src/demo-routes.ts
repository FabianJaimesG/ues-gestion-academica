import { Router, type NextFunction, type Request, type Response } from 'express';
import { closingRule } from './closing-policies.js';
import { Database, type DatabaseSnapshot } from './database.js';
import { seedDemoData } from './seed.js';

// Demo mode only (npm run dev and the Vercel deployment). It is not part of the
// domain, so createApp() mounts it only when asked to ({ demo: true }).

export function resetDemoData(): void {
  Database.getInstance().reset();
  seedDemoData();
  closingRule.useDefault();
}

export function demoRoutes(): Router {
  const router = Router();
  // Puts the sample data back so the guided tests start from a known state.
  router.post('/demo/reset', (_req, res) => {
    resetDemoData();
    const db = Database.getInstance();
    res.json({ ok: true, projects: db.projects.size, policy: closingRule.current });
  });
  return router;
}

// On Vercel each request may land on a different serverless instance, and each
// one has its own in-memory Database. So the web panel carries its own copy of
// the demo data: the response brings it in the X-Demo-State header (base64 JSON)
// and the panel sends it back on the next request, which loads it before the
// route runs. Every visitor gets an isolated sandbox that works on any instance.
// Requests without the header (curl, npm run demo) keep using the shared memory.
export const DEMO_STATE_HEADER = 'X-Demo-State';

interface DemoState {
  db: DatabaseSnapshot;
  policy: string;
}

export function demoState() {
  return (req: Request, res: Response, next: NextFunction) => {
    const raw = req.header(DEMO_STATE_HEADER);
    if (!raw && req.path !== '/demo/reset') return next();
    if (raw) {
      const state = parse(raw);
      if (!state) {
        res.status(400).json({ error: `invalid ${DEMO_STATE_HEADER} header` });
        return;
      }
      Database.getInstance().restore(state.db);
      closingRule.use(state.policy);
    }
    // The state travels in a header, so a cached (304) response would hand back
    // an old copy of the data: demo responses are never cached.
    res.setHeader('Cache-Control', 'no-store');
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      const state: DemoState = { db: Database.getInstance().snapshot(), policy: closingRule.current.name };
      res.setHeader(DEMO_STATE_HEADER, Buffer.from(JSON.stringify(state)).toString('base64'));
      return json(body);
    };
    next();
  };
}

const TABLES = ['faculties', 'students', 'professors', 'courses', 'projects', 'evaluations',
  'audit', 'evaluationLog', 'alerts'] as const;

function parse(raw: string): DemoState | undefined {
  try {
    const state = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as DemoState;
    const db = state?.db;
    if (!db || typeof db.lastId !== 'number' || typeof state.policy !== 'string') return undefined;
    if (!TABLES.every((t) => Array.isArray(db[t]))) return undefined;
    if (!closingRule.available().some((p) => p.name === state.policy)) return undefined;
    return state;
  } catch {
    return undefined;
  }
}
