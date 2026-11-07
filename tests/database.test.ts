import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Database } from '../src/database.js';

test('getInstance always returns the same store', () => {
  assert.equal(Database.getInstance(), Database.getInstance());
});

test('data saved through one reference is visible through another', () => {
  const a = Database.getInstance();
  a.reset();
  a.faculties.set(1, { id: 1, name: 'Ingeniería' });
  assert.equal(Database.getInstance().faculties.get(1)?.name, 'Ingeniería');
});
