"use strict";

/* ALD Air. The study operator selects a fixed list and visit order.
   Only the six practice trials and the chosen session enter the timeline. */
const $ = id => document.getElementById(id);
const T = ALD.timing;
const settings = $("settings");
const localFiles = location.protocol === "file:";
const query = new URLSearchParams(location.hash.slice(1) || location.search);
const round = n => Math.round(n * 1000) / 1000;
let jsPsych, ctx, db, customTone;
let live = false;

function selected() {
  return ALD.assignment(ALD_GROUPS, $("list").value, $("order").value, Number($("visit").value));
}

function showSummary() {
  const c = selected();
  $("summary").innerHTML = `<strong>${c.experimental_set} · ${c.session}</strong>
    <span>${c.set1} 真詞 × ${c.n_trials / 2}</span><span>${c.set2} 非詞 × ${c.n_trials / 2}</span>
    <span>練習 6 題</span><span>正式 ${c.n_trials} 題</span><span>休息 3 次</span>`;
  $("consent").checked = false;
  $("error").textContent = "";
}

function init() {
  for (const name of Object.keys(ALD_GROUPS)) $("list").add(new Option(name.replace(/^E/, "L"), name));
  for (const order of ALD.orders) $("order").add(new Option([...order].map(n => "S" + n).join(" → "), order));
  $("local").hidden = !localFiles;
  $("idnum").value = query.get("idnum") || "";
  const list = (query.get("list") || query.get("set1Is")?.replace(/^W/, "E") || "E01").replace(/^L/, "E");
  const order = query.get("order") || "123";
  const session = query.get("session");
  const visit = query.get("visit") || (session ? String(order.indexOf(session.slice(1)) + 1) : "1");
  for (const key of ["idnum", "list", "order", "visit"]) $(key).addEventListener("input", showSummary);
  try {
    const c = ALD.assignment(ALD_GROUPS, list, order, Number(visit));
    if ((session && c.session !== session) || (query.has("set1Is") && query.get("set1Is") !== c.set1)
        || (query.has("set2Is") && query.get("set2Is") !== c.set2)) throw Error("網址中的材料與分組表不一致。");
    $("list").value = list;
    $("order").value = order;
    $("visit").value = visit;
    showSummary();
  } catch (e) {
    settings.hidden = true;
    $("error").textContent = e.message + " 請更正網址或移除參數後重新載入。";
  }
}

function showError(e) { $("error").textContent = e.message || String(e); }
function loadList(c) {
  return new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = `lists/${c.experimental_set}_${c.session}.js`;
    tag.onload = () => resolve(window.ALD_SESSION);
    tag.onerror = () => reject(Error("無法載入 " + tag.src));
    document.head.append(tag);
  });
}

// Store one response at a time. The experiment does not require a data server.
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("ALD-Air-20261216", 2);
    req.onupgradeneeded = () => {
      const rows = req.result.objectStoreNames.contains("responses")
        ? req.transaction.objectStore("responses")
        : req.result.createObjectStore("responses", {keyPath: ["run_id", "seq"]});
      if (!rows.indexNames.contains("lookup")) {
        rows.createIndex("lookup", ["idnum", "experimental_set", "session", "mode"]);
      }
      rows.createIndex("participant", ["idnum", "mode"]);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function save(row) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("responses", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || Error("儲存失敗"));
    tx.objectStore("responses").add(row);
  });
}
async function previous(c, idnum, mode, allVisits = false) {
  db ||= await openDB();
  return new Promise((resolve, reject) => {
    const table = db.transaction("responses").objectStore("responses");
    const req = allVisits
      ? table.index("participant").getAll([idnum, mode])
      : table.index("lookup").getAll([idnum, c.experimental_set, c.session, mode]);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function download(rows, partial = false) {
  const first = rows[0];
  const file = ["ALD", first.mode, first.idnum, first.experimental_set, first.session, first.run_id];
  if (partial) file.push("partial");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ALD.csv(rows)], {type: "text/csv;charset=utf-8"}));
  a.download = file.join("_") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

$("recover").onclick = async () => {
  try {
    if ($("idnum").value && !$("idnum").reportValidity()) return;
    const id = $("idnum").value || "PREVIEW";
    const rows = await previous(selected(), id, id === "PREVIEW" ? "preview" : "study");
    if (!rows.length) throw Error("本機找不到這個編號、組別和材料的紀錄。");
    const ids = [...new Set(rows.map(x => x.run_id))];
    const choices = ids.map((id, i) => (i + 1) + ". " + id + "   " + rows.filter(x => x.run_id === id).length + " 題");
    const idx = ids.length === 1 ? 0 : Number(prompt("請輸入要匯出的紀錄序號\n" + choices.join("\n"), ids.length)) - 1;
    if (!ids[idx]) return;
    const matching = rows.filter(x => x.run_id === ids[idx]);
    download(matching, matching.length !== matching[0].n_trials + 6);
  } catch (e) { showError(e); }
};

async function soundSystem() {
  if (!jsPsych) {
    jsPsych = initJsPsych({display_element: "task", override_safe_mode: true, use_webaudio: true});
    ctx = jsPsych.pluginAPI.audioContext();
  }
  if (!ctx) throw Error("請使用支援 Web Audio 的瀏覽器。");
  await ctx.resume();
  if (ctx.state !== "running") throw Error("請確認音訊輸出已啟用。");
}

function tone() {
  if (customTone) return customTone.buffer;
  const b = ctx.createBuffer(1, Math.round(ctx.sampleRate * T.feedback / 1000), ctx.sampleRate);
  const y = b.getChannelData(0);
  for (let i = 0; i < y.length; ++i) {
    const envelope = Math.min(1, i / (ctx.sampleRate * .008), (y.length - 1 - i) / (ctx.sampleRate * .012));
    y[i] = .12 * envelope * Math.sin(2 * Math.PI * 440 * i / ctx.sampleRate);
  }
  return b;
}

function play(buffer, at = ctx.currentTime, seconds = buffer.duration) {
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.connect(ctx.destination);
  node.start(at, 0, Math.min(buffer.duration, seconds));
  return node;
}
$("choose").onclick = () => $("toneFile").click();
$("toneFile").onchange = async () => {
  const file = $("toneFile").files[0];
  if (!file) return;
  try {
    await soundSystem();
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    customTone = {name: file.name, buffer};
    $("toneName").textContent = file.name + " · 250 ms";
    $("error").textContent = "";
  } catch (e) { showError(Error("無法讀取提示音。請選擇有效的 WAV 檔。")); }
};
$("hear").onclick = async () => {
  try { await soundSystem(); play(tone(), ctx.currentTime, T.feedback / 1000); }
  catch (e) { showError(e); }
};

async function rootPicker() {
  if (!localFiles) return null;
  if (!window.showDirectoryPicker) throw Error("請改用 Start ALD.command 開啟實驗。");
  const root = await window.showDirectoryPicker({mode: "read", id: "aldair"});
  return root;
}
async function readBytes(root, path, packed = false) {
  if (root) {
    const segments = path.split("/");
    const name = segments.pop();
    let dir = root;
    for (const folder of segments) dir = await dir.getDirectoryHandle(folder);
    const handle = await dir.getFileHandle(name);
    return (await handle.getFile()).arrayBuffer();
  }
  const base = packed ? (location.hostname === "wilsomachine.github.io" ?
    "https://raw.githubusercontent.com/wilsomachine/ALD_Air/main/" : "./") : "../";
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(base + path, {signal: AbortSignal.timeout(90000), referrerPolicy: "no-referrer"});
      if (!response.ok) throw Error("HTTP " + response.status + " · " + path);
      return await response.arrayBuffer();
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}
async function digest(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
}

// The portable distribution stores intact WAVs in uncompressed, indexed ZIPs.
// Each clip is sliced out of its archive in memory before the first trial.
async function clipReader(root, items, config) {
  if (!items[0].current_stimuli.startsWith("Audio_file/")) {
    return path => readBytes(root, path);
  }
  const folder = "Audio_file/" + config.experimental_set + "_" + config.session + "/";
  const index = JSON.parse(new TextDecoder().decode(await readBytes(root, folder + "index.json", true)));
  const archives = new Map();
  async function archive(name) {
    const bytes = await readBytes(root, folder + name, true);
    if (await digest(bytes) !== index.hashes[name]) throw Error("ZIP 核對失敗 · " + name);
    return bytes;
  }
  return async path => {
    const [name, offset, length] = index.files[path];
    if (!archives.has(name)) archives.set(name, archive(name));
    return (await archives.get(name)).slice(offset, offset + length);
  };
}
async function preload(root, items, config) {
  const decoded = new Map();
  const bar = $("loading").querySelector("progress");
  const message = $("loading").querySelector("p");
  bar.max = items.length;
  bar.value = 0;
  message.textContent = "正在核對及載入錄音…";
  const readClip = await clipReader(root, items, config);
  let cursor = 0, failure;
  async function worker() {
    while (!failure && cursor < items.length) {
      const x = items[cursor++];
      try {
        const bytes = await readClip(x.current_stimuli);
        if (x.sha256 && await digest(bytes) !== x.sha256) throw Error("錄音與製作清單的 SHA-256 不符");
        const buffer = await ctx.decodeAudioData(bytes);
        if (!buffer.length) throw Error("空白檔案");
        decoded.set(x.experiment_id, buffer);
        bar.value = decoded.size;
        message.textContent = `已載入 ${decoded.size} / ${items.length} 段錄音`;
      } catch (e) {
        failure ||= Error(`無法載入 ${x.current_stimuli}\n${e.message}。請檢查網絡或本機檔案，然後重試。`);
      }
    }
  }
  await Promise.all(Array.from({length: 6}, worker));
  if (failure) throw failure;
  return decoded;
}

// Estimate the performance-clock time associated with the scheduled audio frame.
// Keep the clock source and timing fields in the record for equipment checks.
function schedule(buffer) {
  const stamp = ctx.getOutputTimestamp?.();
  const now = performance.now();
  const audioNow = ctx.currentTime;
  const lag = stamp && stamp.contextTime > 0
    ? stamp.performanceTime + 1000 * (audioNow - stamp.contextTime) - now : NaN;
  const valid = Number.isFinite(lag) && lag >= 0 && lag <= 250;
  const lead = valid ? lag : 0;
  const wait = Math.max(20, T.blank - lead);
  const when = audioNow + wait / 1000;
  const node = play(buffer, when);
  return {node, onset: now + wait + lead, when, lag: round(lead),
    clock: valid ? "output_timestamp" : "scheduled_context"};
}

const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
const until = time => new Promise(resolve => {
  function check() {
    const delay = time - performance.now();
    if (delay > .5) setTimeout(check, delay);
    else resolve();
  }
  check();
});

function panel(el, heading, content, label, action, extra = "") {
  $("task").classList.remove("playing");
  el.innerHTML = `<section class="panel"><h2>${heading}</h2>${content}
    <button id="next">${label}</button>${extra}</section>`;
  $("next").onclick = action;
}

function finishScreen(run, error) {
  live = false;
  const rows = run.saved;
  const end = run.info.visit === 3 ? "三次實驗均已結束，請通知研究員為您講解研究內容。" :
    "本次實驗已結束，請通知研究員。";
  const heading = error ? "實驗已暫停" : run.demo ? "試跑完成" : "感謝您的參與";
  const message = error ? "請匯出已記錄的反應並通知研究員。" : run.demo ? "試跑紀錄已標示為 preview。" : end;
  const label = rows.length ? "下載 CSV" : "返回設定";
  panel($("task"), heading, `<p>${message}</p><p id="reason"></p>
    <p><small>已記錄 ${rows.length} 題（包括練習）</small></p>`, label, () => {
    if (rows.length) download(rows, Boolean(error));
    else location.reload();
  });
  if (error) $("reason").textContent = error.message;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (!error && rows.length) download(rows);
}

function instructions(el, run, step, done) {
  const next = async () => {
    await soundSystem();
    done();
  };
  const demo = run.demo ? "研究員試跑 · " : "";
  if (step.kind === "instructions") {
    panel(el, demo + "聽音判斷", `
      <p>請戴上耳機。每次見到三個星號後，您會聽到一段粵語錄音。<br>
      請判斷聽到的兩個音節合起來是否一個真正的中文詞語。</p>
      <div class="keys"><div><kbd>A</kbd>非詞 · 左手食指</div><div><kbd>L</kbd>真詞 · 右手食指</div></div>
      <p>請盡快並準確地按鍵。不確定時，請按您的第一個判斷作答。<br>
      答錯時會聽到短促的提示音，答對時沒有提示音。</p>
      <p>先做 6 題練習。請確認聽到提示音後再開始。</p>`,
      "開始練習", async () => {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
        await next();
      }, '<button class="secondary" id="testTone">試聽提示音</button>');
    $("next").disabled = true;
    $("testTone").onclick = async () => {
      await soundSystem();
      const node = play(run.feedback, ctx.currentTime, T.feedback / 1000);
      $("testTone").disabled = true;
      $("next").disabled = true;
      node.onended = () => { $("testTone").disabled = $("next").disabled = false; };
    };
  } else if (step.kind === "main") {
    panel(el, demo + "練習完成", `<p>接下來有 ${run.plan.main.length} 題，期間有三次休息。<br>
      請繼續用左手食指按 A 表示非詞，右手食指按 L 表示真詞。</p>`, "開始正式部分", next);
  } else {
    panel(el, `休息 ${step.number} / 3`, `<p>已完成 ${step.after} / ${run.plan.main.length} 題。</p>
      <p>請休息片刻，準備好後按「繼續」。</p>`, "繼續", next);
  }
}

async function trial(el, run, step) {
  if (document.hidden || !document.hasFocus() || ctx.state !== "running") {
    await new Promise(resolve => panel(el, "實驗已暫停", "<p>請返回實驗視窗，戴好耳機。</p>",
      "繼續", async () => { await soundSystem(); resolve(); }));
  }
  const item = step.item;
  const buffer = run.decoded.get(item.experiment_id);
  const listeners = new AbortController();
  const options = {signal: listeners.signal};
  let interrupted = 0, early = 0, target, responseReceived = false;
  const mark = () => { interrupted = 1; };
  window.addEventListener("blur", mark, options);
  document.addEventListener("visibilitychange", mark, options);
  ctx.addEventListener("statechange", mark, options);
  const response = new Promise(resolve => {
    window.addEventListener("keydown", e => {
      if (responseReceived || e.repeat || e.altKey || e.metaKey || e.ctrlKey || document.hidden) return;
      const key = e.code === "KeyA" ? "a" : e.code === "KeyL" ? "l" : "";
      if (!key) return;
      e.preventDefault();
      const stamp = e.timeStamp;
      if (!target || stamp < target.onset || ctx.currentTime < target.when || ctx.state !== "running") {
        early++;
        return;
      }
      responseReceived = true;
      resolve({key, stamp});
    }, options);
  });
  try {
    $("task").classList.add("playing");
    const fixationFrame = await frame();
    el.innerHTML = '<span class="fixation">***</span>';
    // Quantize visual duration to refresh frames. Allow for sub-ms timestamp rounding.
    let blankFrame;
    do { blankFrame = await frame(); } while (blankFrame - fixationFrame < T.fixation - .5);
    el.replaceChildren();
    const blank = performance.now();
    target = schedule(buffer);
    const {key, stamp} = await response;
    const result = ALD.score(item, key, stamp - target.onset);
    const feedbackStart = performance.now();
    target.node.stop();
    if (!result.correct) play(run.feedback, ctx.currentTime, T.feedback / 1000);
    const row = {
      ...run.info, seq: run.saved.length + 1, trial_types: step.kind, blocknum: step.block,
      trialnum: step.number, ...item, ...result, audio_duration_ms: round(buffer.duration * 1000),
      response_before_offset: Number(result.rt < buffer.duration * 1000),
      fixation_ms: round(blankFrame - fixationFrame), isi_ms: round(target.onset - blank),
      audio_onset_ms: round(target.onset), response_ms: round(stamp), rt_clock: target.clock,
      estimated_lag_ms: target.lag, premature_keys: early, interrupted,
      feedback: result.correct ? "blank" : "sound", feedback_ms: T.feedback, iti_ms: T.iti,
      response_utc: new Date(performance.timeOrigin + stamp).toISOString()
    };
    run.saved.push(row);
    // Start persistence while the screen is blank, without adding a disk wait to RT.
    const written = save(row).catch(error => error);
    await until(feedbackStart + T.feedback + T.iti);
    const failure = await written;
    if (failure) throw failure;
    return row;
  } finally {
    listeners.abort();
  }
}

function timelineFor(run) {
  // jsPsych operates on lightweight indices. AudioBuffers stay out of timeline copies.
  const steps = [{kind: "instructions"}];
  run.plan.practice.forEach((item, i) => steps.push({kind: "practice_trial", block: 0, number: i + 1, item}));
  steps.push({kind: "main"});
  let block = 1;
  run.plan.main.forEach((item, i) => {
    steps.push({kind: "experiment_trial", block, number: i + 1, item});
    if (run.plan.breaks.includes(i + 1)) steps.push({kind: "rest", number: block++, after: i + 1});
  });
  class DecisionPlugin {
    static info = {name: "ald-decision", parameters: {step: {type: jsPsychModule.ParameterType.INT}}};
    constructor(engine) { this.engine = engine; }
    trial(el, params) {
      const step = steps[params.step];
      const done = (data = {}) => this.engine.finishTrial(data);
      if (step.item) {
        trial(el, run, step).then(done).catch(e => finishScreen(run, e));
      } else {
        instructions(el, run, step, done);
      }
    }
  }
  return steps.map((_, i) => ({type: DecisionPlugin, step: i}));
}

async function begin(demo) {
  const c = selected();
  const idnum = demo ? "PREVIEW" : $("idnum").value;
  const mode = demo ? "preview" : "study";
  $("error").textContent = "";
  if (!demo && idnum === "PREVIEW") return showError(Error("請使用其他參加者編號。"));
  settings.hidden = true;
  $("loading").hidden = false;
  try {
    const picker = rootPicker();
    const [root] = await Promise.all([picker, soundSystem()]);
    const old = await previous(c, idnum, mode, true);
    const conflict = old.find(x => x.experimental_set !== c.experimental_set || x.session_order !== c.session_order);
    if (!demo && conflict && !confirm(`本機先前的紀錄為 ${conflict.experimental_set}、順序 ${conflict.session_order}。目前設定不同，仍要繼續嗎？`)) {
      settings.hidden = false;
      return;
    }
    if (!demo && old.some(x => x.session === c.session && x.experimental_set === c.experimental_set)
        && !confirm("這個編號已有本次材料的紀錄。新增一次實驗會重新呈現全部題目，是否確定繼續？")) {
      settings.hidden = false;
      return;
    }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const raw = await loadList(c);
    const plan = ALD.plan(raw, c, seed, demo);
    const decoded = await preload(root, [...plan.practice, ...plan.main], c);
    const run_id = new Date().toISOString().replace(/[-:.]/g, "") + "-" + seed;
    const info = {
      idnum, run_id, mode, release: raw.release, list: c.experimental_set.replace(/^E/, "L"), ...c, n_trials: plan.main.length,
      practice_trials: plan.practice.length, seed, feedback_source: customTone ? "WAV " + customTone.name : "sine_440Hz_250ms",
      sample_rate: ctx.sampleRate, jspsych_version: jsPsych.version()
    };
    const run = {info, demo, plan, decoded, feedback: tone(), saved: []};
    const timeline = timelineFor(run);
    live = true;
    $("setup").hidden = true;
    $("task").hidden = false;
    document.body.className = "running";
    jsPsych.run(timeline).then(() => finishScreen(run)).catch(e => finishScreen(run, e));
  } catch (e) {
    settings.hidden = false;
    if (e.name !== "AbortError") showError(e);
  } finally {
    $("loading").hidden = true;
  }
}
settings.onsubmit = e => { e.preventDefault(); begin(false); };
$("preview").onclick = () => begin(true);
window.addEventListener("beforeunload", e => {
  if (live) { e.preventDefault(); e.returnValue = ""; }
});
init();
