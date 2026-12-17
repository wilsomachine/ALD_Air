"use strict";

// Pure design and scoring functions, also used in the offline tests.
const ALD = (() => {
  const release = "clp_joint_20261216_balanced";
  const timing = {fixation: 500, blank: 120, feedback: 250, iti: 1000};
  const orders = ["123", "132", "213", "231", "312", "321"];
  const keyFor = {word: "l", nonword: "a"};

  function assignment(groups, list, order, visit) {
    if (!Object.hasOwn(groups, list) || !orders.includes(order) || ![1, 2, 3].includes(visit)) {
      throw Error("請核對組別、到訪次數及材料順序。");
    }
    const group = groups[list];
    const session = "S" + order[visit - 1];
    return {experimental_set: list, set1: group.word_set, set2: group.nonword_set,
      visit, session_order: order, session, n_trials: group.counts[session]};
  }

  // Mulberry32 and Fisher–Yates. A recorded seed reproduces both shuffles.
  function plan(raw, config, seed, demo) {
    if (raw.release !== release || raw.list !== config.experimental_set ||
        raw.session !== config.session || raw.practice !== 6 || raw.rows.length !== raw.practice + config.n_trials) {
      throw Error("材料版本、組別或題數不符。");
    }
    const items = raw.rows.map(row => Object.fromEntries(raw.keys.map((key, i) => [key, row[i]])));
    if (new Set(items.map(x => x.experiment_id)).size !== items.length ||
        new Set(items.map(x => x.current_stimuli)).size !== items.length ||
        items.some((x, i) => !Object.hasOwn(keyFor, x.lexicality) || (i < raw.practice ?
          x.source_list === raw.list : x.source_list !== raw.list || x.source_session !== raw.session))) {
      throw Error("材料重複或分組不符。");
    }
    function random() {
      let t = seed = (seed + 0x6D2B79F5) | 0;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function mixed(pool, previewCount) {
      const words = pool.filter(x => x.lexicality === "word");
      const nonwords = pool.filter(x => x.lexicality === "nonword");
      if (words.length !== nonwords.length) throw Error("真詞和非詞數量不相等。");
      const mix = demo ? words.slice(0, previewCount).concat(nonwords.slice(0, previewCount)) : pool;
      for (let i = mix.length - 1; i > 0; --i) {
        const j = Math.floor(random() * (i + 1));
        [mix[i], mix[j]] = [mix[j], mix[i]];
      }
      return mix;
    }
    const practice = mixed(items.slice(0, raw.practice), 3);
    const main = mixed(items.slice(raw.practice), 4);
    const breaks = [1, 2, 3].map(k => Math.round(k * main.length / 4));
    return {practice, main, breaks};
  }

  function score(item, response, rt) {
    const expected = keyFor[item.lexicality];
    if (!["l", "a"].includes(response) || !Number.isFinite(rt) || rt < 0) throw Error("無效反應。");
    return {response, correct_response: expected, correct: Number(response === expected),
      rt: +rt.toFixed(3), rt_outside_200_3000: Number(rt < 200 || rt > 3000)};
  }

  function csv(rows) {
    const fields = Object.keys(rows[0]);
    const quote = x => '"' + String(x ?? "").replaceAll('"', '""') + '"';
    return "\uFEFF" + [fields, ...rows.map(r => fields.map(k => r[k]))]
      .map(row => row.map(quote).join(",")).join("\r\n") + "\r\n";
  }
  return {release, timing, orders, assignment, plan, score, csv};
})();
if (typeof module !== "undefined") module.exports = ALD;
