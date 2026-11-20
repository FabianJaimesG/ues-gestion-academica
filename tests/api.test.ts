import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { Database } from '../src/database.js';

let base = '';
const server = createApp().listen(0);

before(() => {
  Database.getInstance().reset();
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

async function post(path: string, body: unknown, userId?: number) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...as(userId) },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

function as(userId?: number): Record<string, string> {
  return userId === undefined ? {} : { 'X-User-Id': String(userId) };
}

test('full flow: faculty, members, course, project and closing', async () => {
  const faculty = (await post('/faculties', { name: 'Salud' })).data;
  const professor = (await post('/members', {
    role: 'professor', name: 'Ana', email: 'ana@ues.edu', country: 'Colombia', specialty: 'Biología',
  })).data;
  const student = (await post('/members', {
    role: 'student', name: 'Sofía', email: 'sofia@ues.edu', country: 'Brasil',
  })).data;
  const course = (await post('/courses', {
    name: 'Botánica', facultyId: faculty.id, professorId: professor.id,
  })).data;
  await post(`/courses/${course.id}/students`, { studentId: student.id });

  const project = await post('/projects', {
    title: 'Plantas', courseId: course.id, studentIds: [student.id],
  }, professor.id);
  assert.equal(project.status, 201);

  const second = await post('/projects', { title: 'Otro', courseId: course.id }, professor.id);
  assert.equal(second.status, 409);

  const score = await post(`/projects/${project.data.id}/evaluations`, {
    studentId: student.id, score: 55,
  }, professor.id);
  assert.equal(score.data.status, 'closed');

  const missing = await fetch(`${base}/projects/999`, { headers: as(professor.id) });
  assert.equal(missing.status, 404);
});

test('projects: identity, ICCIS import, risk warning and audit', async () => {
  Database.getInstance().reset();
  const faculty = (await post('/faculties', { name: 'Salud' })).data;
  const professor = (await post('/members', {
    role: 'professor', name: 'Ana', email: 'ana@ues.edu', country: 'Colombia', specialty: 'Biología',
  })).data;
  const course = (await post('/courses', {
    name: 'Botánica', facultyId: faculty.id, professorId: professor.id,
  })).data;
  const students = [];
  for (const name of ['Sofía', 'Mateo', 'Valentina']) {
    const student = (await post('/members', {
      role: 'student', name, email: `${name}@ues.edu`, country: 'Brasil',
    })).data;
    await post(`/courses/${course.id}/students`, { studentId: student.id });
    students.push(student);
  }
  const studentIds = students.map((s) => s.id);
  const order = { code: 'ICCIS-001', courseId: course.id, studentIds };

  assert.equal((await post('/projects/import', order)).status, 401);
  assert.equal((await post('/projects/import', order, studentIds[0])).status, 403);
  assert.equal((await post('/projects/import', { ...order, code: 'NOPE' }, professor.id)).status, 404);

  const project = await post('/projects/import', order, professor.id);
  assert.equal(project.status, 201);
  assert.equal(project.data.title, 'Plantas medicinales de la triple frontera');
  assert.equal(project.data.startDate, '2026-11-02');

  const path = `/projects/${project.data.id}/evaluations`;
  await post(path, { studentId: studentIds[0], score: 95 }, professor.id);
  await post(path, { studentId: studentIds[1], score: 88 }, professor.id);
  const risky = await post(path, { studentId: studentIds[2], score: 40 }, professor.id);
  assert.match(risky.data.warning, /at risk: 33 %/);

  const audit = await (await fetch(`${base}/audit`)).json();
  assert.deepEqual(
    audit.map((e: { action: string }) => e.action),
    ['createProject', 'addEvaluation', 'addEvaluation', 'addEvaluation'],
  );
});
