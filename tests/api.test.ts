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

async function post(path: string, body: unknown) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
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
  });
  assert.equal(project.status, 201);

  const second = await post('/projects', { title: 'Otro', courseId: course.id });
  assert.equal(second.status, 409);

  const score = await post(`/projects/${project.data.id}/evaluations`, {
    studentId: student.id, score: 55,
  });
  assert.equal(score.data.status, 'closed');

  const missing = await fetch(`${base}/projects/999`);
  assert.equal(missing.status, 404);
});
