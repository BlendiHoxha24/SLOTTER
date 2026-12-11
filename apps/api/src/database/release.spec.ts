import { describe, expect, it } from 'vitest';
import { pendingMigrations } from './release.js';

const done = (name: string) => ({ migration_name: name, finished_at: new Date(), rolled_back_at: null });

describe('pendingMigrations', () => {
  it('finds nothing when every folder is applied', () => {
    expect(pendingMigrations(['a', 'b'], [done('a'), done('b')])).toEqual({ missing: [], unfinished: false });
  });
  it('lists folders that have no finished row', () => {
    expect(pendingMigrations(['a', 'b', 'c'], [done('a')])).toEqual({ missing: ['b', 'c'], unfinished: false });
  });
  it('treats a rolled-back migration as pending', () => {
    expect(pendingMigrations(['a'], [{ migration_name: 'a', finished_at: new Date(), rolled_back_at: new Date() }]).missing).toEqual(['a']);
  });
  it('flags an unfinished (failed) migration so deploy reports it', () => {
    expect(pendingMigrations(['a'], [done('a'), { migration_name: 'b', finished_at: null, rolled_back_at: null }]).unfinished).toBe(true);
  });
});
