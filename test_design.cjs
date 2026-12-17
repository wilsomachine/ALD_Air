"use strict";

// Run with node test_design.cjs. No web server, audio downloads or npm packages needed.
const assert = require("node:assert/strict");
const test = require("node:test");
const ALD = require("./core.js");
global.window = {};
require("./lists/groups.js");
const groups = window.ALD_GROUPS;
const orders = ["123", "132", "213", "231", "312", "321"];
const sessions = ["S1", "S2", "S3"];
const seed = 20261217;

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
      require(`./lists/${list}_${session}.js`);
      const raw = window.ALD_SESSION;
      const config = ALD.assignment(groups, list, "123", index + 1);
      const run = ALD.plan(raw, config, seed, false);
      checkBalance(run.practice, 3);
      checkBalance(run.main, sizes[index] / 2);
      assert.deepEqual(run.breaks, sizes[index] === 910 ? [228, 455, 683] : [227, 454, 681]);
      assert.deepEqual(run, ALD.plan(raw, config, seed, false));
      assert.notDeepEqual(run.main, ALD.plan(raw, config, seed + 1, false).main);
      assert.ok(run.main.every(x => x.lexicality === "word" ?
        [`words_by_set_1216/W${number}/`, `Audio_file/W${number}/`].some(p => x.current_stimuli.startsWith(p))
        : x.donor_word_set === "W" + partner));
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
