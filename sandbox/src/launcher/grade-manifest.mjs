#!/usr/bin/env node
// Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
/**
 * AuxGrade suite -> chunk manifest.
 * Maps every case of both suites to a chunk definition with a recommended
 * sandbox posture and its correctness gate.
 *
 * Usage: node grade-manifest.mjs --suite-root <AuxGrade/suites> [--out manifest.json]
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const root = args[args.indexOf('--suite-root') + 1];
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1] : null;
if (!root || !fs.existsSync(root)) { console.error('--suite-root <dir> required'); process.exit(2); }

const POSTURE = {
  'agent-profile-compatibility': 'standard',
  'agent-fault-calibration': 'air-gapped',
};

const entries = [];
for (const suite of fs.readdirSync(root).sort()) {
  const suiteDir = path.join(root, suite);
  if (!fs.statSync(suiteDir).isDirectory()) continue;
  const cases = [];
  (function walk(dir, depth) {
    if (depth > 3) return;
    for (const name of fs.readdirSync(dir).sort()) {
      if (name === '_flue-native' || name.startsWith('.')) continue;
      const full = path.join(dir, name);
      if (!fs.statSync(full).isDirectory()) continue;
      if (fs.existsSync(path.join(full, 'environment')) || fs.existsSync(path.join(full, 'task'))) {
        cases.push({ name: path.relative(suiteDir, full), dir: full });
      } else {
        walk(full, depth + 1);
      }
    }
  })(suiteDir, 0);
  for (const c of cases) {
    const taskDir = path.join(c.dir, 'task');
    let gate = null;
    if (fs.existsSync(taskDir)) {
      const v = fs.readdirSync(taskDir).find((f) => /verify/i.test(f));
      if (v) gate = path.join(taskDir, v);
    }
    entries.push({
      chunk_id: suite + '/' + c.name,
      suite, case: c.name, dir: c.dir, gate,
      posture: POSTURE[suite] ?? 'standard',
      languages: ['typescript', 'javascript', 'python', 'shell'],
    });
  }
}
const json = JSON.stringify({ generatedAt: new Date().toISOString(), suiteRoot: root, chunks: entries }, null, 2);
if (out) fs.writeFileSync(out, json);
console.log(out ? 'wrote ' + out + ' (' + entries.length + ' chunks)' : json);
