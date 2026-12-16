#!/usr/bin/env node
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
  for (const caseName of fs.readdirSync(suiteDir).sort()) {
    if (caseName === '_flue-native') continue;
    const caseDir = path.join(suiteDir, caseName);
    if (!fs.statSync(caseDir).isDirectory()) continue;
    const hasEnv = fs.existsSync(path.join(caseDir, 'environment'));
    const taskDir = path.join(caseDir, 'task');
    if (!hasEnv && !fs.existsSync(taskDir)) continue;
    let gate = null;
    if (fs.existsSync(taskDir)) {
      const v = fs.readdirSync(taskDir).find((f) => /verify/i.test(f));
      if (v) gate = path.join(taskDir, v);
    }
    entries.push({
      chunk_id: suite + '/' + caseName,
      suite, case: caseName, dir: caseDir, gate,
      posture: POSTURE[suite] ?? 'standard',
      languages: ['typescript', 'javascript', 'python', 'shell'],
    });
  }
}
const json = JSON.stringify({ generatedAt: new Date().toISOString(), suiteRoot: root, chunks: entries }, null, 2);
if (out) fs.writeFileSync(out, json);
console.log(out ? 'wrote ' + out + ' (' + entries.length + ' chunks)' : json);
