"use strict";

// Run with node test_design.cjs. No web server, audio downloads or npm packages needed.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs));
const design = inline.filter(([, attrs]) => /\bid\s*=\s*["']design["']/i.test(attrs));
assert.equal(design.length, 1, 'Expected one inline <script id="design">');
// Evaluate only the pure design block. Keep its values in the test realm for strict comparisons.
const ALD = vm.compileFunction(design[0][2] + "\nreturn ALD;", [], {filename: "index.html#design"})();
const materials = inline.filter(([, attrs]) => /\bid\s*=\s*["']materials["']/i.test(attrs));
assert.equal(materials.length, 1, 'Expected one inline <script id="materials">');
assert.match(materials[0][1], /\btype\s*=\s*["']application\/json["']/i);
const {groups, sessions: datasets} = JSON.parse(materials[0][2]);
const orders = ["123", "132", "213", "231", "312", "321"];
const sessions = ["S1", "S2", "S3"];
const seed = 20261217;

test("index.html contains the instructions, timeline and styling", () => {
  assert.doesNotMatch(html, /<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["'][^"']*\b(?:core\.js|ald\.js|style\.css)(?:[?#][^"']*)?["']/i);
  assert.match(html, /<style\b[^>]*>\s*\S/i);
  const code = inline.filter(match => match !== materials[0]).map(match => match[2]).join("\n");
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=\s*["'][^"']*\blists\//i);
  assert.doesNotMatch(code, /["'`]([^"'`]*\/)?lists\//);
  new vm.Script(code, {filename: "index.html"}); // Parse the browser code without running it.
  for (const name of ["instruction_1", "instruction_2", "instruction_3", "instruction_4",
                      "practice_block", "experiment_block", "rest_if", "thankyou"]) {
    assert.match(code, new RegExp(`\\b${name}\\b`), `Missing inline component: ${name}`);
  }
  assert.match(code, /\bjsPsych\.run\s*\(/);
});

function checkAudioPath(x) {
  const group = groups[x.source_list];
  const word = x.lexicality === "word";
  const folder = word ? group.word_set : group.nonword_set;
  const name = word ? `${x.experiment_id}_${x.form}.wav` : `${x.experiment_id.slice(2)}-${x.form}.wav`;
  const batch = x.status === "retained" ? "2026-11-07_cleaned_XH" : "2026-12-16_CLP_balanced_5566";
  const local = word ? `words_by_set_1216/${folder}` : `Analysis/polly_audio/runs/${batch}/wav`;
  assert.ok([`${local}/${name}`, `Audio_file/${folder}/${name}`].includes(x.current_stimuli), x.current_stimuli);
}

function checkBalance(items, perClass) {
  for (const label of ["word", "nonword"]) {
    assert.equal(items.filter(x => x.lexicality === label).length, perClass);
  }
  assert.equal(items.length, perClass * 2);
}

function checkPractice(main, practice) {
  const signatures = x => [x.experiment_id, x.form, x.current_stimuli, x.sha256,
    ...[x.jyutping, x.log_variant].map(p => p.replace(/[0-9\s]/g, ""))].filter(Boolean);
  const seen = new Set(main.flatMap(signatures));
  for (const item of practice) {
    for (const sig of new Set(signatures(item))) {
      assert.ok(!seen.has(sig), `Practice overlap at ${item.experiment_id}: ${sig}`);
      seen.add(sig);
    }
  }
}

test("frozen assignments, all six visit orders, full and preview schedules", () => {
  assert.deepEqual(ALD.timing, {fixation: 500, blank: 120, feedback: 250, iti: 1000});
  assert.deepEqual(ALD.orders, orders);
  assert.equal(Object.keys(groups).length, 12);
  assert.equal(Object.keys(datasets).length, 36);
  const all = [];
  const pairings = ["02", "01", "09", "10", "12", "05", "04", "03", "11", "07", "08", "06"];
  for (const [i, partner] of pairings.entries()) {
    const number = String(i + 1).padStart(2, "0");
    const list = "E" + number;
    const large = ["01", "02", "04", "07", "10"].includes(number);
    const sizes = [910, large ? 910 : 908, 908];
    for (const order of orders) {
      for (const visit of [1, 2, 3]) {
        const index = Number(order[visit - 1]) - 1;
        assert.deepEqual(ALD.assignment(groups, list, order, visit), {
          experimental_set: list, set1: "W" + number, set2: "N" + partner, visit,
          session_order: order, session: sessions[index], n_trials: sizes[index]
        });
      }
    }
    const main = [], practice = [];
    for (const [index, session] of sessions.entries()) {
      const raw = datasets[`${list}_${session}`];
      assert.ok(raw, `Missing material for ${list} ${session}`);
      const config = ALD.assignment(groups, list, "123", index + 1);
      const run = ALD.plan(raw, config, seed, false);
      checkBalance(run.practice, 3);
      checkBalance(run.main, sizes[index] / 2);
      assert.deepEqual(run.breaks, sizes[index] === 910 ? [228, 455, 683] : [227, 454, 681]);
      assert.deepEqual(run, ALD.plan(raw, config, seed, false));
      const shuffled = ALD.plan(raw, config, seed + 1, false);
      for (const phase of ["practice", "main"]) {
        const ids = run[phase].map(x => x.experiment_id);
        const other = shuffled[phase].map(x => x.experiment_id);
        assert.notDeepEqual(ids, other);
        assert.deepEqual(ids.sort(), other.sort());
      }
      assert.ok(run.main.every(x => x.source_list === list && x.source_session === session));
      assert.ok(run.practice.every(x => x.source_list !== list));
      for (const item of [...run.practice, ...run.main]) checkAudioPath(item);
      assert.ok(run.main.every(x => x.lexicality === "word" || x.donor_word_set === "W" + partner));
      const demo = ALD.plan(raw, config, seed, true);
      checkBalance(demo.practice, 3);
      checkBalance(demo.main, 4);
      assert.deepEqual(demo.breaks, [2, 4, 6]);
      main.push(...run.main);
      practice.push(...run.practice);
    }
    checkBalance(main, large ? 1364 : 1363);
    checkPractice(main, practice);
    all.push(...main);
  }
  checkBalance(all, 16361);
  for (const key of ["experiment_id", "current_stimuli"]) {
    assert.equal(new Set(all.map(x => x[key])).size, 32722, key);
  }
  assert.throws(() => ALD.assignment(groups, "E01", "112", 1));
  assert.throws(() => ALD.assignment(groups, "E01", "123", 4));
  assert.throws(() => ALD.assignment(groups, "E13", "123", 1));
});

test("A/L scoring preserves early, late and incorrect responses", () => {
  for (const [lexicality, expected] of [["word", "l"], ["nonword", "a"]]) {
    for (const response of ["a", "l"]) {
      for (const rt of [0, 199.99, 200, 725.321, 3000, 3000.01, 6000]) {
        assert.deepEqual(ALD.score({lexicality}, response, rt), {
          response, correct_response: expected, correct: Number(response === expected), rt,
          rt_outside_200_3000: Number(rt < 200 || rt > 3000)
        });
      }
    }
  }
  for (const [key, rt] of [["x", 500], ["a", -1], ["l", NaN]]) {
    assert.throws(() => ALD.score({lexicality: "word"}, key, rt));
  }
});

test("CSV retains text IDs, Chinese, embedded punctuation, zero and missing values", () => {
  const rows = [{id: "001", form: '詞,"語"', correct: 0}, {id: "002", correct: 1}];
  assert.equal(ALD.csv(rows), '\uFEFF"id","form","correct"\r\n"001","詞,""語""","0"\r\n"002","","1"\r\n');
});

function savedRun(raw, config, seed) {
  const plan = ALD.plan(raw, config, seed, false);
  const rows = plan.practice.concat(plan.main).map((item, i) => ({
    idnum: "001", run_id: "20261218T050000000Z-1", mode: "study", ...config,
    release: raw.release, seed, practice_trials: 6, seq: i + 1, ...item,
    trial_types: i < 6 ? "practice_trial" : "experiment_trial", trialnum: i < 6 ? i + 1 : i - 5,
    blocknum: i < 6 ? 0 : 1 + plan.breaks.filter(k => k < i - 5).length,
    response: "l", rt: 420
  }));
  return {plan, rows};
}

test("legacy checkpoints reproduce both shuffles and all break boundaries across 36 sessions", () => {
  for (const raw of Object.values(datasets)) {
    const c = ALD.assignment(groups, raw.list, "312", "312".indexOf(raw.session[1]) + 1);
    const {plan, rows} = savedRun(raw, c, raw.session === "S1" ? 0 : seed);
    const offsets = [1, 5, 6, 7, 356, rows.length - 1, ...plan.breaks.flatMap(k => [k + 5, k + 6, k + 7])];
    for (const count of offsets) {
      const point = ALD.checkpoint(raw, c, "001", rows.slice(0, count).reverse());
      assert.equal(point.status, "partial");
      assert.equal(point.rows.at(-1).seq, count);
      const done = ALD.progress(point.plan, point.rows.length);
      assert.equal(done.practice, Math.min(count, 6));
      assert.equal(done.main, Math.max(count - 6, 0));
      if (count >= 6) assert.equal(done.block, rows[count].blocknum);
      const pending = point.plan.practice.slice(done.practice).concat(point.plan.main.slice(done.main));
      assert.deepEqual(pending.map(x => x.experiment_id), rows.slice(count).map(x => x.experiment_id));
    }
    assert.equal(ALD.checkpoint(raw, c, "001", rows).status, "complete");
  }
});

test("resume isolates attempts, rejects inconsistent prefixes and never reopens a superseded run", () => {
  const raw = datasets.E01_S1;
  const c = ALD.assignment(groups, raw.list, "123", 1);
  const {rows} = savedRun(raw, c, seed);
  const check = history => ALD.checkpoint(raw, c, "001", history);
  const first = rows[0], second = rows[1];
  for (const change of [{idnum: "002"}, {mode: "preview"}, {session: "S2"}, {experimental_set: "E02"}]) {
    assert.equal(check([{...first, ...change}]), null);
  }
  for (const change of [{seq: 4}, {seed: seed + 1}, {visit: 2}, {session_order: "132"},
                        {release: "older"}, {experiment_id: "wrong"}, {blocknum: 1}, {rt: null}]) {
    assert.equal(check([first, {...second, ...change}]).status, "incompatible");
  }
  const abandoned = {...first, run_id: "20261217T010000000Z-3"};
  assert.equal(check([abandoned, ...rows]).status, "complete");
  const restart = {...first, run_id: "20261219T010000000Z-5"};
  assert.deepEqual(check([restart, ...rows]).rows, [restart]);
});
