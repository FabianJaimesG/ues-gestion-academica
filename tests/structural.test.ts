import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Database } from '../src/database.js';
import { IccisCatalog, IccisCatalogAdapter } from '../src/iccis-adapter.js';
import { creatorFor } from '../src/members.js';
import { AuditedProjects, RiskWarningProjects } from '../src/project-decorators.js';
import { coreProjects } from '../src/project-service.js';
import { projectsFor } from '../src/projects.js';
import { setupCourse } from './helpers.js';

const db = Database.getInstance();

function projectWith(studentCount: number) {
  const { course, professor, students } = setupCourse(studentCount);
  const ids = students.map((s) => s.id);
  const project = coreProjects.createProject({ title: 'ICCIS', courseId: course.id, studentIds: ids });
  return { course, professor, students, ids, project };
}

test('adapter: translates an ICCIS record into a UES project draft', () => {
  const draft = new IccisCatalogAdapter().find(' iccis-001 ');
  assert.equal(draft.title, 'Plantas medicinales de la triple frontera');
  assert.equal(draft.startDate, '2026-11-02');
  assert.match(draft.description, /\(Etnobotánica\)$/);
});

test('adapter: works with any catalog and reports unknown codes', () => {
  class OtherCatalog extends IccisCatalog {
    override consultarProyecto(codigo: string) {
      return { codigo, nombre: 'Dengue', resumen: 'Vectores', lineaInvestigacion: 'Salud', fechaInicio: '05/01/2027' };
    }
  }
  assert.equal(new IccisCatalogAdapter(new OtherCatalog()).find('X-1').startDate, '2027-01-05');
  assert.throws(() => new IccisCatalogAdapter().find('ICCIS-999'), /ICCIS project ICCIS-999 not found/);
});

test('decorator: audit records only the changes that succeed', () => {
  const { project, ids, professor } = projectWith(2);
  const audited = new AuditedProjects(coreProjects, professor.id);
  audited.addEvaluation(project.id, ids[0]!, 90);
  assert.throws(() => audited.addEvaluation(project.id, ids[0]!, 95), /already has a score/);
  audited.getProject(project.id);

  assert.equal(db.audit.length, 1);
  assert.deepEqual(
    { ...db.audit[0], at: '' },
    { at: '', actorId: professor.id, action: 'addEvaluation', projectId: project.id },
  );
});

test('decorator: warns when an open project gets close to closing', () => {
  const { project, ids } = projectWith(3);
  const warned = new RiskWarningProjects(coreProjects);
  assert.equal(warned.addEvaluation(project.id, ids[0]!, 90).warning, undefined);
  warned.addEvaluation(project.id, ids[1]!, 85);
  const risky = warned.addEvaluation(project.id, ids[2]!, 60);
  assert.equal(risky.status, 'open');
  assert.equal(risky.warning, 'at risk: 33 % of the scores are below 70');
  assert.equal(coreProjects.getProject(project.id).warning, undefined);
});

test('decorator: decorators stack in any order', () => {
  const { project, ids, professor } = projectWith(3);
  const stacked = new RiskWarningProjects(new AuditedProjects(coreProjects, professor.id));
  stacked.addEvaluation(project.id, ids[0]!, 90);
  stacked.addEvaluation(project.id, ids[1]!, 90);
  assert.ok(stacked.addEvaluation(project.id, ids[2]!, 10).warning);
  assert.equal(db.audit.length, 3);
});

test('proxy: only the professor in charge changes the project', () => {
  const { project, students, ids, professor, course } = projectWith(2);
  const other = creatorFor('professor').register({
    name: 'Luis', email: 'luis@ues.edu', country: 'Perú', specialty: 'Software',
  });

  assert.throws(() => projectsFor(students[0]!).addEvaluation(project.id, ids[0]!, 100), /do not have access/);
  assert.throws(() => projectsFor(other).addEvaluation(project.id, ids[0]!, 100), /do not have access/);
  assert.throws(() => projectsFor(other).createProject({ title: 'X', courseId: course.id }), /do not have access/);
  assert.equal(db.evaluations.size, 0);
  assert.equal(db.audit.length, 0);

  const summary = projectsFor(professor).addEvaluation(project.id, ids[0]!, 100);
  assert.equal(summary.average, 100);
  assert.equal(db.audit.length, 1);
});

test('proxy: a student reads only their own projects', () => {
  const { project, students, professor } = projectWith(1);
  const outsider = creatorFor('student').register({ name: 'Eva', email: 'eva@ues.edu', country: 'Chile' });

  assert.equal(projectsFor(students[0]!).getProject(project.id).id, project.id);
  assert.equal(projectsFor(students[0]!).listProjects().length, 1);
  assert.throws(() => projectsFor(outsider).getProject(project.id), /do not have access/);
  assert.equal(projectsFor(outsider).listProjects().length, 0);
  assert.equal(projectsFor(professor).listProjects().length, 1);
  assert.throws(() => projectsFor(professor).getProject(999), /project 999 not found/);
});
