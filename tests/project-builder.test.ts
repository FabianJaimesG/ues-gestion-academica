import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProject } from '../src/academic-service.js';
import { Database } from '../src/database.js';
import { ProjectBuilder } from '../src/project-builder.js';
import { setupCourse } from './helpers.js';

test('builds an open project led by the course professor', () => {
  const { course, professor, students } = setupCourse(2);
  const project = new ProjectBuilder()
    .titled('Plantas medicinales')
    .forCourse(course.id)
    .withStudents(students.map((s) => s.id))
    .startingOn('2026-11-02')
    .build();

  assert.equal(project.professorId, professor.id);
  assert.equal(project.status, 'open');
  assert.deepEqual(project.studentIds, students.map((s) => s.id));
});

test('requires title and course', () => {
  setupCourse();
  assert.throws(() => new ProjectBuilder().forCourse(1).build(), /title is required/);
  assert.throws(() => new ProjectBuilder().titled('X').build(), /courseId is required/);
});

test('a professor can lead only one project', () => {
  const { course } = setupCourse();
  createProject({ title: 'First', courseId: course.id });
  assert.throws(
    () => createProject({ title: 'Second', courseId: course.id }),
    (err: { status?: number }) => err.status === 409,
  );
});

test('rejects students not enrolled in the course', () => {
  const { course } = setupCourse(0);
  assert.throws(
    () => new ProjectBuilder().titled('X').forCourse(course.id).withStudents([999]).build(),
    /not enrolled/,
  );
});

test('creating a project links it to its students', () => {
  const { course, students } = setupCourse(1);
  const project = createProject({ title: 'X', courseId: course.id, studentIds: [students[0]!.id] });
  assert.deepEqual(Database.getInstance().students.get(students[0]!.id)?.projectIds, [project.id]);
});
