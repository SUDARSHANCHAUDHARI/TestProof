import { execFile, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SKILL = join(ROOT, 'skills', 'testproof');
export const TEMPLATES = join(SKILL, 'templates');

export const tempDir = (label) => mkdtempSync(join(tmpdir(), `testproof-${label}-`));

export function run(script, args = [], options = {}) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', ...options });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

const runAsync = (script, args) =>
  new Promise((resolve) => {
    execFile(process.execPath, [script, ...args], (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, out: `${stdout}${stderr}` });
    });
  });

const RENDER = join(SKILL, 'scripts', 'render.mjs');
const renderArgs = (command, dir, flags) => [command, '--dir', dir, '--name', 'sample', ...flags];
export const render = (command, dir, flags) => run(RENDER, renderArgs(command, dir, flags));

function copyPlanned(plan, dir) {
  for (const [, file] of plan.out.matchAll(/^ {2}(\S+)$/gm)) {
    const target = join(dir, '.qa-scaffold', file);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(TEMPLATES, file), target);
  }
}

/** Plans a project and copies the templates it asks for, as the skill does. */
export function stage(dir, flags) {
  const plan = render('plan', dir, flags);
  if (plan.code === 0) copyPlanned(plan, dir);
  return plan;
}

export function scaffold(dir, flags) {
  const plan = stage(dir, flags);
  return plan.code === 0 ? render('build', dir, flags) : plan;
}

export async function scaffoldAsync(dir, flags) {
  const plan = await runAsync(RENDER, renderArgs('plan', dir, flags));
  if (plan.code !== 0) return plan;
  copyPlanned(plan, dir);
  return runAsync(RENDER, renderArgs('build', dir, flags));
}

/** Runs `task` for every item, using at most half of the processor cores. */
export async function forEachParallel(items, task) {
  const queue = [...items];
  const worker = async () => {
    while (queue.length > 0) await task(queue.shift());
  };
  await Promise.all(Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 2)) }, worker));
}
