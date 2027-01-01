#!/usr/bin/env node
// Usage: node tools/tla-check/check.mjs <skill folder>
// The skill folder holds checks.json, a TLA+ spec, Current.cfg and a real-code test.
import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TLC = {
  version: "1.7.4",
  url: "https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar",
  sha256: "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88",
};
const TLC_INVARIANT_BROKEN = 12;

const here = dirname(fileURLToPath(import.meta.url));
const dashboard = resolve(here, "../../apps/dashboard");

function fail(message) {
  console.error(message);
  process.exit(2);
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function tlcJar() {
  const cache = join(
    process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"),
    "tla-check",
  );
  const jar = join(cache, `tla2tools-${TLC.version}.jar`);
  if (existsSync(jar) && sha256(readFileSync(jar)) === TLC.sha256) return jar;
  const response = await fetch(TLC.url);
  if (!response.ok) fail(`TLC download failed: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256(bytes) !== TLC.sha256) fail("TLC download has the wrong sha256");
  mkdirSync(cache, { recursive: true });
  const partial = `${jar}.${process.pid}`;
  writeFileSync(partial, bytes);
  renameSync(partial, jar);
  return jar;
}

function parseConfig(path) {
  const config = { constants: {}, invariants: [] };
  let section = "";
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const text = line.trim();
    if (!text || text.startsWith("\\*")) continue;
    if (/^(CONSTANTS|INVARIANTS)$/.test(text)) section = text;
    else if (/^SPECIFICATION Spec$/.test(text)) section = "";
    else if (section === "CONSTANTS") {
      const [name, value] = text.split(/\s*=\s*/);
      config.constants[name] = value;
    } else if (section === "INVARIANTS") config.invariants.push(text);
    else fail(`${path}: cannot read "${text}"`);
  }
  return config;
}

function configText({ constants, invariants, extra = [] }) {
  return [
    "SPECIFICATION Spec",
    "CONSTANTS",
    ...Object.entries(constants).map(([name, value]) => `  ${name} = ${value}`),
    ...(invariants.length ? ["INVARIANTS", ...invariants.map((i) => `  ${i}`)] : []),
    ...extra,
    "",
  ].join("\n");
}

function withConstants(config, set) {
  for (const name of Object.keys(set)) {
    if (!(name in config.constants)) fail(`Current.cfg has no constant ${name}`);
  }
  return { ...config.constants, ...set };
}

function runTlc({ jar, scratch, module, index, config }) {
  const name = `run-${index}.cfg`;
  writeFileSync(join(scratch, name), configText(config));
  // TLC unpacks its standard modules here and deletes them on exit, so parallel
  // runs cannot share a folder.
  const temp = join(scratch, `temp-${index}`);
  mkdirSync(temp);
  const args = [
    `-Djava.io.tmpdir=${temp}`,
    "-XX:+UseParallelGC",
    "-cp",
    jar,
    "tlc2.TLC",
    "-workers",
    "1",
    "-metadir",
    join(scratch, `states-${index}`),
    "-config",
    name,
    module,
  ];
  return new Promise((done) => {
    execFile(
      "java",
      args,
      { cwd: scratch, maxBuffer: 1 << 28 },
      (error, stdout) => {
        const code = error ? error.code : 0;
        const broken = stdout.match(/Invariant (\w+) is violated/)?.[1];
        const states = stdout.match(/^\d+ states generated, (\d+) distinct states found/m)?.[1];
        const steps = [...stdout.matchAll(/^State \d+: <(\w+) line/gm)].map(([, action]) => action);
        if (code !== 0 && !(code === TLC_INVARIANT_BROKEN && broken)) {
          done({ crashed: stdout.slice(-3000) || String(error) });
          return;
        }
        done({ broken, states, steps, stdout });
      },
    );
  });
}

async function inParallel(jobs, limit) {
  const results = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < jobs.length) {
        const index = next++;
        results[index] = await jobs[index](index);
      }
    }),
  );
  return results;
}

const skill = resolve(process.argv[2] ?? fail("Pass a skill folder"));
if (spawnSync("java", ["-version"]).error) fail("TLC needs Java 11 or later on PATH");

const checks = JSON.parse(readFileSync(join(skill, "checks.json"), "utf8"));
const current = parseConfig(join(skill, "Current.cfg"));
const findings = Object.keys(checks.findings);
const holding = current.invariants.filter((name) => !findings.includes(name));
for (const name of holding) {
  if (!checks.broken.some((variant) => variant.fails === name)) {
    fail(`checks.json has no broken variant for ${name}`);
  }
}

const scratch = mkdtempSync(join(tmpdir(), "tla-check-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true }));
for (const file of readdirSync(skill)) {
  if (file.endsWith(".tla")) copyFileSync(join(skill, file), join(scratch, file));
}

const runs = [
  {
    label: "current code",
    config: { constants: current.constants, invariants: holding },
  },
  ...findings.map((name) => ({
    label: "current code, known finding",
    fails: name,
    config: { constants: current.constants, invariants: [name] },
  })),
  ...(findings.length
    ? [
        {
          label: "findings repaired",
          config: {
            constants: withConstants(current, checks.repaired),
            invariants: current.invariants,
          },
        },
      ]
    : []),
  ...checks.broken.map((variant) => ({
    label: `broken variant: ${variant.name}`,
    fails: variant.fails,
    config: {
      constants: withConstants(current, variant.set),
      invariants: [variant.fails],
    },
  })),
];

const started = Date.now();
const jar = await tlcJar();
const results = await inParallel(
  [
    ...runs.map(
      (run) => (index) => runTlc({ jar, scratch, module: checks.spec, index, config: run.config }),
    ),
    ...(checks.steps
      ? [
          (index) =>
            runTlc({
              jar,
              scratch,
              module: checks.spec,
              index,
              config: {
                constants: current.constants,
                invariants: [],
                extra: [`ACTION_CONSTRAINT ${checks.steps}`],
              },
            }),
        ]
      : []),
  ],
  4,
);

let surprises = 0;
runs.forEach((run, index) => {
  const { broken, states, steps, crashed } = results[index];
  const asExpected = !crashed && broken === run.fails;
  if (!asExpected) surprises += 1;
  const names = run.fails ? [run.fails] : run.config.invariants;
  const outcome = crashed ? "did not run" : broken ? `BREAKS ${broken}` : `holds: ${names.join(", ")}`;
  console.log(`${asExpected ? "ok  " : "FAIL"} ${run.label}\n       ${outcome}${states ? ` (${states} states)` : ""}`);
  if (run.fails && checks.findings[run.fails] && broken) console.log(`       ${checks.findings[run.fails]}`);
  if (broken && (!asExpected || findings.includes(broken))) {
    steps.forEach((step, i) => console.log(`         ${i + 1}. ${step}`));
  }
  if (crashed) console.log(crashed);
  if (!asExpected && run.fails && !broken && !crashed) {
    console.log(`       expected ${run.fails} to break`);
  }
});

const env = {
  ...process.env,
  VITE_CONVEX_URL: process.env.VITE_CONVEX_URL || "http://127.0.0.1:3210",
  TLA_CHECK_SKILL: skill,
};
if (checks.steps) {
  const { stdout = "", crashed } = results.at(-1);
  const steps = [
    ...new Set([...stdout.matchAll(/<<\s*"step",([^>]*)>>/g)].map(([, tuple]) => tuple)),
  ].map((tuple) => JSON.parse(`[${tuple.replaceAll("TRUE", "true").replaceAll("FALSE", "false")}]`));
  if (crashed || steps.length === 0) {
    surprises += 1;
    console.log(`FAIL model steps\n${crashed ?? "no steps printed"}`);
  }
  env.TLA_CHECK_STEPS = join(scratch, "steps.json");
  writeFileSync(env.TLA_CHECK_STEPS, JSON.stringify(steps));
}

const tests = spawnSync(
  join(dashboard, "node_modules/.bin/vitest"),
  ["run", "--config", join(here, "vitest.config.mjs")],
  { cwd: dashboard, env, stdio: "inherit" },
);
if (tests.status !== 0) surprises += 1;

const seconds = Math.round((Date.now() - started) / 1000);
console.log(
  surprises === 0
    ? `As recorded: properties that hold: ${holding.length}, known findings: ${findings.length} (${seconds}s)`
    : `${surprises} results differ from checks.json (${seconds}s). Read the skill before you edit the model.`,
);
process.exit(surprises === 0 ? 0 : 1);
