import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Database } from '../src/database.js';
import { creatorFor } from '../src/members.js';

beforeEach(() => Database.getInstance().reset());

test('creates a student and stores it with its country', () => {
  const student = creatorFor('student').register({
    name: ' Sofía ', email: 'SOFIA@ues.edu', country: 'Brasil',
  });
  assert.equal(student.role, 'student');
  assert.equal(student.name, 'Sofía');
  assert.equal(student.email, 'sofia@ues.edu');
  assert.ok(Database.getInstance().students.has(student.id));
});

test('creates a professor in its own table', () => {
  const professor = creatorFor('professor').register({
    name: 'Luis', email: 'luis@ues.edu', country: 'Perú', specialty: 'Software',
  });
  assert.equal(professor.role, 'professor');
  assert.ok(Database.getInstance().professors.has(professor.id));
  assert.equal(Database.getInstance().students.size, 0);
});

test('rejects a member without country', () => {
  assert.throws(
    () => creatorFor('student').register({ name: 'X', email: 'x@ues.edu', country: '' }),
    /country is required/,
  );
});

test('rejects an unknown role', () => {
  assert.throws(() => creatorFor('admin'), /role must be one of/);
});
