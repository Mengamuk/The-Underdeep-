// The single-file build strips `export` keywords line by line, so a bare export list would survive into the
// page and stop the whole game from starting. This keeps one from slipping in.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith('.ts') ? [join(dir, f)] : []));

test('no source file uses a bare export list or a re-export', () => {
  const bad = files('src').filter((f) => /^export\s*(type\s*)?\{|^export\s+\*/m.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bad, []);
});
