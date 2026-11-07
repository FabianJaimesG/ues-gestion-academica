import express, { type NextFunction, type Request, type Response } from 'express';
import {
  addEvaluation,
  addStudentToProject,
  createCourse,
  createFaculty,
  createProject,
  enrollStudent,
  getProject,
  listStudents,
  studentsWithoutProject,
} from './academic-service.js';
import { Database } from './database.js';
import { DomainError } from './errors.js';
import { creatorFor } from './members.js';

export function createApp() {
  const app = express();
  const db = Database.getInstance();
  app.use(express.json());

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

  app.get('/projects', (_req, res) => {
    res.json([...db.projects.values()].map((p) => getProject(p.id)));
  });
  app.post('/projects', (req, res) => {
    res.status(201).json(createProject(body(req)));
  });
  app.get('/projects/:id', (req, res) => {
    res.json(getProject(id(req)));
  });
  app.post('/projects/:id/students', (req, res) => {
    res.json(addStudentToProject(id(req), body(req).studentId));
  });
  app.post('/projects/:id/evaluations', (req, res) => {
    res.status(201).json(addEvaluation(id(req), body(req).studentId, body(req).score));
  });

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

function id(req: Request): number {
  return Number(req.params.id);
}

function body(req: Request) {
  return req.body ?? {};
}
