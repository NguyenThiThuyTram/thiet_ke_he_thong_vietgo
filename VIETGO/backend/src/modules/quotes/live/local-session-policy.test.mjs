import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { localSessionUserId } from './local-session-policy.mts';

test('session requires explicit development mode, opt-in and designated bigint USER ID', () => {
  for (const mode of [undefined, 'test', 'production']) assert.throws(() => localSessionUserId(mode, ['--local-user-session'], '12'));
  assert.throws(() => localSessionUserId('development', [], '12'));
  for (const id of [undefined, '', '0', 'first', '1.5', '9223372036854775808']) assert.throws(() => localSessionUserId('development', ['--local-user-session'], id));
  assert.equal(localSessionUserId('development', ['--local-user-session'], '-12'), -12n);
});
test('production compiler inputs cannot emit the local session broker or policy', () => {
  const configPath = new URL('../../../../tsconfig.json', import.meta.url);
  const config = ts.parseConfigFileTextToJson(configPath.pathname, readFileSync(configPath, 'utf8'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd());
  assert.ok(parsed.fileNames.some(p => p.endsWith('main.ts')));
  assert.ok(!parsed.fileNames.some(p => /local-(user-session|session-policy)\.mts$/.test(p)));
});
