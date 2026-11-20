import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, afterEach, test } from 'node:test';
import { addStudentToProject, createProject } from '../src/academic-service.js';
import { createApp } from '../src/app.js';
import { closingRule, FailingRatioPolicy, LowAveragePolicy } from '../src/closing-policies.js';
import { Database } from '../src/database.js';
import {
  ClosingAlertObserver,
  EvaluationLogObserver,
  EvaluationSubject,
  NotifyingProjects,
  type EvaluationObserver,
  type EvaluationRecorded,
} from '../src/evaluation-events.js';
import { creatorFor } from '../src/members.js';
import { coreProjects } from '../src/project-service.js';
import { ProjectRoster, type CollectionIterator, type RosterEntry } from '../src/project-roster.js';
import { projectsFor } from '../src/projects.js';
import { setupCourse } from './helpers.js';

const db = Database.getInstance();

// The closing rule is app-wide: each test starts from the CP1 rule.
afterEach(() => {
  closingRule.useDefault();
});

function projectWith(studentCount: number) {
  const { course, professor, students } = setupCourse(studentCount);
  const ids = students.map((s) => s.id);
  const project = coreProjects.createProject({ title: 'ICCIS', courseId: course.id, studentIds: ids });
  return { course, professor, students, ids, project };
}

// A subject with the two business observers, like the app has.
function observedService(actorId: number) {
  const subject = new EvaluationSubject();
  subject.subscribe(new EvaluationLogObserver());
  subject.subscribe(new ClosingAlertObserver());
  return { subject, service: new NotifyingProjects(coreProjects, subject, actorId) };
}

function walk(iterator: CollectionIterator<RosterEntry>): RosterEntry[] {
  const entries: RosterEntry[] = [];
  while (iterator.hasNext()) entries.push(iterator.next());
  return entries;
}

// ---------- Observer ----------

test('observer: the log records every saved score with the project state after it', () => {
  const { project, ids, professor } = projectWith(3);
  const { service } = observedService(professor.id);

  service.addEvaluation(project.id, ids[0]!, 90);
  service.addEvaluation(project.id, ids[1]!, 75);
  assert.throws(() => service.addEvaluation(project.id, ids[1]!, 80), /already has a score/);
  assert.throws(() => service.addEvaluation(project.id, ids[2]!, 140), /between 0 and 100/);

  assert.deepEqual(
    db.evaluationLog.map(({ at: _at, ...entry }) => entry),
    [
      { actorId: professor.id, projectId: project.id, studentId: ids[0], score: 90, average: 90, status: 'open' },
      { actorId: professor.id, projectId: project.id, studentId: ids[1], score: 75, average: 82.5, status: 'open' },
    ],
  );
  assert.equal(db.alerts.length, 0);
});

test('observer: the alert fires once, on the score that crosses the closing rule', () => {
  const { project, ids, professor } = projectWith(5);
  const { service } = observedService(professor.id);

  service.addEvaluation(project.id, ids[0]!, 90);
  service.addEvaluation(project.id, ids[1]!, 80);
  service.addEvaluation(project.id, ids[2]!, 60); // 33 % below 70: still open
  assert.equal(db.alerts.length, 0);

  const closed = service.addEvaluation(project.id, ids[3]!, 50); // 50 %: closes
  assert.equal(closed.status, 'closed');
  assert.throws(() => service.addEvaluation(project.id, ids[4]!, 30), /project is closed/);

  assert.equal(db.alerts.length, 1);
  const alert = db.alerts[0]!;
  assert.equal(alert.projectId, project.id);
  assert.equal(alert.professorId, professor.id);
  assert.deepEqual(alert.studentIds, ids);
  assert.equal(alert.policy, 'failing-ratio');
  assert.match(alert.message, /^project "ICCIS" was closed .*average 70, 50 % of the scores below 70$/);
  assert.equal(db.evaluationLog.at(-1)!.status, 'closed');
});

test('observer: the alert follows whatever policy closed the project, it does not recompute it', () => {
  const { project, ids, professor } = projectWith(3);
  const { service } = observedService(professor.id);
  closingRule.use('low-average');

  service.addEvaluation(project.id, ids[0]!, 72);
  service.addEvaluation(project.id, ids[1]!, 72);
  // Only 33 % below 70 (the CP1 rule would keep it open), but the average is 61.3.
  const summary = service.addEvaluation(project.id, ids[2]!, 40);

  assert.equal(summary.status, 'closed');
  assert.equal(db.alerts.length, 1);
  assert.equal(db.alerts[0]!.policy, 'low-average');
  assert.match(db.alerts[0]!.message, /average score is below 70.*average 61\.3, 33 %/);
});

test('observer: observers can unsubscribe, and one failing observer does not block the rest', () => {
  const { project, ids, professor } = projectWith(3);
  const { subject, service } = observedService(professor.id);
  const seen: EvaluationRecorded[] = [];
  const stop = subject.subscribe({ update: (event) => seen.push(event) });
  const broken: EvaluationObserver = {
    update() {
      throw new Error('mail server down');
    },
  };
  subject.subscribe(broken);

  const originalError = console.error;
  console.error = () => {};
  try {
    const summary = service.addEvaluation(project.id, ids[0]!, 88);
    assert.equal(summary.average, 88); // the caller still gets its result
  } finally {
    console.error = originalError;
  }
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.project.evaluations.length, 1);
  assert.equal(db.evaluationLog.length, 1);

  stop();
  subject.unsubscribe(broken);
  service.addEvaluation(project.id, ids[1]!, 91);
  assert.equal(seen.length, 1);
  assert.equal(db.evaluationLog.length, 2);
});

test('observer: the app chain publishes only calls the proxy lets through', () => {
  const { project, ids, professor, students } = projectWith(2);

  assert.throws(() => projectsFor(students[0]!).addEvaluation(project.id, ids[0]!, 100), /do not have access/);
  assert.equal(db.evaluationLog.length, 0);

  projectsFor(professor).addEvaluation(project.id, ids[0]!, 100);
  assert.equal(db.evaluationLog.length, 1);
  assert.equal(db.evaluationLog[0]!.actorId, professor.id);
  assert.equal(db.audit.length, 1);
});

// ---------- Iterator ----------

test('iterator: walks the roster in joining order, with each score or null', () => {
  const { course, students } = setupCourse(3);
  const ids = students.map((s) => s.id);
  const project = createProject({ title: 'ICCIS', courseId: course.id, studentIds: [ids[2]!, ids[0]!] });
  addStudentToProject(project.id, ids[1]!);
  coreProjects.addEvaluation(project.id, ids[0]!, 85);

  const roster = new ProjectRoster(coreProjects.getProject(project.id));
  const iterator = roster.createIterator();
  const first = iterator.next();
  assert.deepEqual(first, {
    studentId: ids[2], name: students[2]!.name, email: 's2@ues.edu', country: 'Perú', score: null,
  });
  assert.deepEqual(walk(iterator).map((e) => [e.studentId, e.score]), [[ids[0], 85], [ids[1], null]]);
  assert.equal(iterator.hasNext(), false);
  assert.throws(() => iterator.next(), /no more students in the roster/);
});

test('iterator: the pending iterator skips students that already have a score', () => {
  const { project, ids } = projectWith(4);
  coreProjects.addEvaluation(project.id, ids[0]!, 90);
  coreProjects.addEvaluation(project.id, ids[2]!, 80);

  const roster = new ProjectRoster(coreProjects.getProject(project.id));
  assert.deepEqual(walk(roster.pendingIterator()).map((e) => e.studentId), [ids[1], ids[3]]);

  // hasNext() can be asked many times without moving the position.
  const pending = roster.pendingIterator();
  assert.equal(pending.hasNext(), true);
  assert.equal(pending.hasNext(), true);
  assert.equal(pending.next().studentId, ids[1]);
});

test('iterator: walks are independent and the roster is a snapshot of the project', () => {
  const { course, students } = setupCourse(3);
  const ids = students.map((s) => s.id);
  const project = createProject({ title: 'ICCIS', courseId: course.id, studentIds: [ids[0]!, ids[1]!] });
  const roster = new ProjectRoster(coreProjects.getProject(project.id));

  const a = roster.createIterator();
  const b = roster.createIterator();
  a.next();
  a.next();
  assert.equal(a.hasNext(), false);
  assert.equal(b.next().studentId, ids[0]);

  addStudentToProject(project.id, ids[2]!);
  assert.equal(walk(roster.createIterator()).length, 2);
  assert.equal(walk(new ProjectRoster(coreProjects.getProject(project.id)).createIterator()).length, 3);
});

// ---------- Strategy ----------

test('strategy: the two policies disagree on real score sets', () => {
  const ratio = new FailingRatioPolicy();
  const average = new LowAveragePolicy();

  // Half the group failed, but the average is 75.
  assert.equal(ratio.shouldClose([90, 60]), true);
  assert.equal(average.shouldClose([90, 60]), false);
  // Only one student in three failed, but badly: average 61.3.
  assert.equal(ratio.shouldClose([72, 72, 40]), false);
  assert.equal(average.shouldClose([72, 72, 40]), true);
  // Edges: exactly 70 passes; nothing to judge without scores.
  assert.equal(ratio.shouldClose([70, 70]), false);
  assert.equal(average.shouldClose([70]), false);
  assert.equal(ratio.shouldClose([]), false);
  assert.equal(average.shouldClose([]), false);
});

test('strategy: switching the policy at runtime changes how the service closes projects', () => {
  assert.equal(closingRule.current.name, 'failing-ratio');
  const first = projectWith(2);
  coreProjects.addEvaluation(first.project.id, first.ids[0]!, 90);
  assert.equal(coreProjects.addEvaluation(first.project.id, first.ids[1]!, 60).status, 'closed');

  closingRule.use('low-average');
  const second = projectWith(2);
  coreProjects.addEvaluation(second.project.id, second.ids[0]!, 90);
  const summary = coreProjects.addEvaluation(second.project.id, second.ids[1]!, 60);
  assert.equal(summary.status, 'open'); // same scores, other policy
  assert.equal(summary.failingRatio, 0.5);
});

test('strategy: unknown policies are rejected and a closed project stays closed', () => {
  const { project, ids } = projectWith(2);
  coreProjects.addEvaluation(project.id, ids[0]!, 60);
  assert.equal(coreProjects.getProject(project.id).status, 'closed');

  assert.throws(() => closingRule.use('coin-flip'), /policy must be one of: failing-ratio, low-average/);
  assert.equal(closingRule.current.name, 'failing-ratio');

  closingRule.use('low-average');
  assert.throws(() => coreProjects.addEvaluation(project.id, ids[1]!, 100), /project is closed/);
  assert.deepEqual(closingRule.available().map((p) => p.name), ['failing-ratio', 'low-average']);
});

// ---------- API ----------

const server = createApp().listen(0);
after(() => server.close());

async function call(method: string, path: string, body?: unknown, userId?: number) {
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(userId === undefined ? {} : { 'X-User-Id': String(userId) }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

test('api: roster, closing policy, evaluation log and alerts', async () => {
  const { project, ids, professor, students } = projectWith(3);
  const outsider = creatorFor('student').register({ name: 'Eva', email: 'eva@ues.edu', country: 'Chile' });
  const scores = `/projects/${project.id}/evaluations`;

  // Strategy: anyone reads it, only a professor changes it.
  const policy = await call('GET', '/closing-policy');
  assert.equal(policy.data.current.name, 'failing-ratio');
  assert.equal(policy.data.available.length, 2);
  assert.equal((await call('PUT', '/closing-policy', { policy: 'low-average' })).status, 401);
  assert.equal((await call('PUT', '/closing-policy', { policy: 'low-average' }, ids[0])).status, 403);
  assert.equal((await call('PUT', '/closing-policy', { policy: 'nope' }, professor.id)).status, 400);
  const changed = await call('PUT', '/closing-policy', { policy: 'low-average' }, professor.id);
  assert.equal(changed.data.current.name, 'low-average');

  await call('POST', scores, { studentId: ids[0], score: 95 }, professor.id);

  // Iterator through the API, behind the access proxy.
  const roster = await call('GET', `/projects/${project.id}/students`, undefined, ids[1]);
  assert.deepEqual(roster.data.map((e: RosterEntry) => e.score), [95, null, null]);
  const pending = await call('GET', `/projects/${project.id}/students?pending=true`, undefined, professor.id);
  assert.deepEqual(pending.data.map((e: RosterEntry) => e.studentId), [ids[1], ids[2]]);
  assert.equal((await call('GET', `/projects/${project.id}/students`, undefined, outsider.id)).status, 403);

  // Observer: 95, 65 -> average 80 keeps it open under low-average; 20 closes it.
  await call('POST', scores, { studentId: ids[1], score: 65 }, professor.id);
  const last = await call('POST', scores, { studentId: ids[2], score: 20 }, professor.id);
  assert.equal(last.data.status, 'closed');

  const log = await call('GET', '/evaluation-log');
  assert.deepEqual(log.data.map((e: { status: string }) => e.status), ['open', 'open', 'closed']);
  const alerts = await call('GET', '/alerts');
  assert.equal(alerts.data.length, 1);
  assert.equal(alerts.data[0].policy, 'low-average');
  assert.deepEqual(alerts.data[0].studentIds, students.map((s) => s.id));
});
