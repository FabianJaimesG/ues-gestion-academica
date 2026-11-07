import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addEvaluation, createProject, studentsWithoutProject } from '../src/academic-service.js';
import { setupCourse } from './helpers.js';

function projectWith(studentCount: number) {
  const { course, students } = setupCourse(studentCount);
  const ids = students.map((s) => s.id);
  const project = createProject({ title: 'ICCIS', courseId: course.id, studentIds: ids });
  return { project, ids };
}

test('stays open while less than half of the scores are below 70', () => {
  const { project, ids } = projectWith(4);
  addEvaluation(project.id, ids[0]!, 90);
  addEvaluation(project.id, ids[1]!, 80);
  const summary = addEvaluation(project.id, ids[2]!, 50);
  assert.equal(summary.status, 'open');
  assert.equal(summary.average, 73.3);
});

test('closes when half of the scores are below 70', () => {
  const { project, ids } = projectWith(4);
  addEvaluation(project.id, ids[0]!, 90);
  addEvaluation(project.id, ids[1]!, 80);
  addEvaluation(project.id, ids[2]!, 50);
  const summary = addEvaluation(project.id, ids[3]!, 69);
  assert.equal(summary.status, 'closed');
  assert.equal(summary.failingRatio, 0.5);
});

test('a closed project rejects new scores', () => {
  const { project, ids } = projectWith(2);
  addEvaluation(project.id, ids[0]!, 40);
  assert.throws(() => addEvaluation(project.id, ids[1]!, 100), /project is closed/);
});

test('validates the score and the student', () => {
  const { project, ids } = projectWith(1);
  assert.throws(() => addEvaluation(project.id, ids[0]!, 101), /between 0 and 100/);
  assert.throws(() => addEvaluation(project.id, 999, 80), /not part of project/);
  addEvaluation(project.id, ids[0]!, 80);
  assert.throws(() => addEvaluation(project.id, ids[0]!, 90), /already has a score/);
});

test('reports students without a project', () => {
  setupCourse(2);
  assert.equal(studentsWithoutProject().length, 2);
});
