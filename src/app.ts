import express, { type NextFunction, type Request, type Response } from 'express';
import {
  createCourse,
  createFaculty,
  enrollStudent,
  listStudents,
  studentsWithoutProject,
} from './academic-service.js';
import { closingRule } from './closing-policies.js';
import { Database } from './database.js';
import { demoRoutes, demoState } from './demo-routes.js';
import { DomainError } from './errors.js';
import { IccisCatalogAdapter, type ProjectCatalog } from './iccis-adapter.js';
import { creatorFor } from './members.js';
import { ProjectRoster, type RosterEntry } from './project-roster.js';
import { projectsFor } from './projects.js';
import type { Member } from './types.js';

export interface AppOptions {
  // Mounts POST /demo/reset for the web panel (dev server and Vercel only).
  demo?: boolean;
}

export function createApp(catalog: ProjectCatalog = new IccisCatalogAdapter(), options: AppOptions = {}) {
  const app = express();
  const db = Database.getInstance();
  const projects = (req: Request) => projectsFor(currentUser(req));
  app.use(express.json());
  if (options.demo) app.use(demoState());

  // Portada: qué es la API y por dónde empezar (útil al abrir la URL desplegada).
  app.get('/', (_req, res) => {
    res.json({
      api: 'UES · Gestión académica',
      descripcion: 'Backend de la Universidad Élite Suramericana y el ICCIS con 9 patrones GoF integrados',
      repositorio: 'https://github.com/FabianJaimesG/ues-gestion-academica',
      panel: '/app',
      patrones: ['Singleton', 'Factory Method', 'Builder', 'Adapter', 'Decorator', 'Proxy', 'Observer', 'Iterator', 'Strategy'],
      pruebe: ['Panel web de pruebas: /app', 'GET /faculties', 'GET /courses', 'GET /projects (con X-User-Id: 3)', 'GET /closing-policy', 'GET /alerts'],
      nota: 'Datos de ejemplo en memoria: se reinician cuando el servidor arranca de nuevo.',
    });
  });

  app.get('/faculties', (_req, res) => {
    res.json([...db.faculties.values()]);
  });
  app.post('/faculties', (req, res) => {
    res.status(201).json(createFaculty(body(req).name));
  });

  app.post('/members', (req, res) => {
    const { role, ...input } = body(req);
    res.status(201).json(creatorFor(role).register(input));
  });
  app.get('/students', (req, res) => {
    res.json(listStudents(req.query.country as string | undefined));
  });
  app.get('/students/without-project', (_req, res) => {
    res.json(studentsWithoutProject());
  });
  app.get('/professors', (_req, res) => {
    res.json([...db.professors.values()]);
  });

  app.get('/courses', (_req, res) => {
    res.json([...db.courses.values()]);
  });
  app.post('/courses', (req, res) => {
    res.status(201).json(createCourse(body(req)));
  });
  app.post('/courses/:id/students', (req, res) => {
    res.json(enrollStudent(id(req), body(req).studentId));
  });

  // Project routes need the X-User-Id header: the proxy decides by role.
  app.get('/projects', (req, res) => {
    res.json(projects(req).listProjects());
  });
  app.post('/projects', (req, res) => {
    res.status(201).json(projects(req).createProject(body(req)));
  });
  app.post('/projects/import', (req, res) => {
    const { code, courseId, studentIds } = body(req);
    const draft = catalog.find(String(code ?? ''));
    res.status(201).json(projects(req).createProject({ ...draft, courseId, studentIds }));
  });
  app.get('/projects/:id', (req, res) => {
    res.json(projects(req).getProject(id(req)));
  });
  // Goes through the proxy (getProject) and then walks the roster with its iterator.
  app.get('/projects/:id/students', (req, res) => {
    const roster = new ProjectRoster(projects(req).getProject(id(req)));
    const iterator = req.query.pending === 'true' ? roster.pendingIterator() : roster.createIterator();
    const entries: RosterEntry[] = [];
    while (iterator.hasNext()) entries.push(iterator.next());
    res.json(entries);
  });
  app.post('/projects/:id/students', (req, res) => {
    res.json(projects(req).addStudent(id(req), body(req).studentId));
  });
  app.post('/projects/:id/evaluations', (req, res) => {
    const { studentId, score } = body(req);
    res.status(201).json(projects(req).addEvaluation(id(req), studentId, score));
  });

  app.get('/audit', (_req, res) => {
    res.json(db.audit);
  });
  app.get('/evaluation-log', (_req, res) => {
    res.json(db.evaluationLog);
  });
  app.get('/alerts', (_req, res) => {
    res.json(db.alerts);
  });

  app.get('/closing-policy', (_req, res) => {
    res.json({ current: closingRule.current, available: closingRule.available() });
  });
  app.put('/closing-policy', (req, res) => {
    if (currentUser(req).role !== 'professor') {
      throw new DomainError('only professors can change the closing policy', 403);
    }
    closingRule.use(String(body(req).policy ?? ''));
    res.json({ current: closingRule.current, available: closingRule.available() });
  });

  if (options.demo) app.use(demoRoutes());

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DomainError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'invalid JSON body' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}

function currentUser(req: Request): Member {
  const db = Database.getInstance();
  const userId = Number(req.header('X-User-Id'));
  const user = db.professors.get(userId) ?? db.students.get(userId);
  if (!user) throw new DomainError('X-User-Id must be a registered member', 401);
  return user;
}

function id(req: Request): number {
  return Number(req.params.id);
}

function body(req: Request) {
  return req.body ?? {};
}
