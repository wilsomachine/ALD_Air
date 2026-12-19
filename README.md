# ALD Air

A Cantonese auditory lexical decision task for a desktop keyboard and headphones. The application runs in the browser with a local copy of jsPsych 7.3.4. Instructions are in Traditional Chinese.

## Run a session

1. Open [the study page](https://wilsomachine.github.io/ALD_Air/) or use the local launcher. On macOS, double-click **Start ALD.command**. On other systems with Python 3, run `python3 server.py` and open the printed loopback address. Keep that terminal open.
2. Use the assigned link or enter the participant code, list, three-visit order and visit number. L01 on the roster corresponds to E01 in the materials. Keep the list and order fixed for all three visits. For example, `#idnum=DEMO&list=L01&order=312&visit=2` selects E01/S1. The task also accepts query parameters. Use study codes only.
3. Verify the assignment and consent separately. The operator checkbox records readiness to proceed. The task does not administer the study consent form, background questionnaire or debriefing. Schedule visits no more than seven days apart.
4. Check the equipment and headphone level in the lab. A browser cannot establish 70 dB SPL. The operator can audition a 250 ms synthetic tone or select the study feedback WAV before loading. A custom clip is played for at most 250 ms. The feedback window remains 250 ms.
5. For a staff test, choose **研究員試跑**. By default this runs the six practice items and eight real experimental items with three breaks. Keep prospective participants out of preview. Preview records are labelled separately.
6. For collection, choose **載入本次材料**. All recordings for the remaining items must load and decode successfully before the participant instructions appear. Click **試聽提示音** on the third instruction page to enable practice. The thank-you page starts the CSV download automatically. Click **結束** for the operator screen and a second download option.

## Edit the task in index.html

The `CONFIG` block at the top contains all preview material settings and page timings. Save the file and reload the local page after editing.

- `preview.group` and `preview.session` default to `null` and follow the form. Set them to `"L01"` and `"S1"` to preview that session independently of the study link. The preview button shows the actual target and total.
- `preview.items` accepts written forms and quoted experiment IDs from that session’s main items, for example `["一則", "00104", "NW00273"]`. Preserve leading zeros. An empty array uses `perClass` words and the same number of nonwords. Invalid or duplicate selections disable only preview.
- For just the selected items in order, set `practice` and `shuffle` to `false` and `breaks` to `0`. The study always uses six practice items and three breaks.
- `previewTime` affects staff preview. `studyTime` affects collection. Durations are in milliseconds. A button page with `null` waits for a click. A number sets its maximum duration. The headphone page starts its countdown after the cue has played. The setup audition uses the study cue duration.
- `sound_page` defaults to `null` for no deadline. With a deadline, an unanswered trial records `response=timeout` and `correct=0` with a blank RT and no keypress timestamp. An error cue plays. Changing study timings prevents resuming records made with other settings. Restore the original timings to resume them.


The task code, styling and materials are in `index.html`. Search for `function timelineFor(run)` to edit the participant pages. Each `timeline.push(...)` adds one step in presentation order. Change `stimulus` for the text and `choices` for the button label.

| Page or block | Participant view |
| --- | --- |
| `instruction_1` | Welcome, headphones and the lexical decision |
| `instruction_2` | A/L mapping, speed, accuracy and error cue |
| `instruction_3` | Headphone check and practice start |
| `practice_block` | Six decisions |
| `instruction_4` | Practice complete and actual main trial count |
| `experiment_block` | Main decisions with three conditional `rest` pages |
| `thankyou` | End of visit and CSV download |

Each decision runs `fixation`, `blank_page`, `sound_page`, `feedback_interval` and `interval`. The shared Web Audio clock schedules the stimulus in advance and measures RT from estimated onset. `ALD.plan` shuffles each list once with a recorded seed, so both jsPsych blocks leave `randomize_order` off. Only decisions go into the response CSV.

The `materials` JSON block at the end of the file is generated. It holds the group table and 36 session tables. Leave this block intact when editing instructions. Keep the `vendor` directory beside the page for the jsPsych library, HTML button plugin and license.

## Design

The frozen 2026-12-16 balanced release contains 12 lists and three sessions per list. A participant responds to 1,363 or 1,364 items of each lexical class. Each session contains 454 or 455 words and the same number of nonwords. The `groups` table in `index.html` fixes the paired sets. No item-level pairing is used.

Every participant starts each visit with **three words and three nonwords**. The practice pool is fixed by list and material session. The 18 practice items for a list come from other lists, excluding overlap in written forms, recorded nonword hashes and tone-stripped readings across all three main sessions and practice sets. Logged alternate word readings are included. See `practice.csv`. Practice and main items are independently shuffled for each run. The seed and realized order are recorded.

| Event | Implementation |
| --- | --- |
| Central fixation | White `***` on black for 500 ms |
| Blank | 120 ms before scheduled file onset |
| Decision | Left index A for nonword, right index L for word |
| Response | First valid keydown from onset. Playback stops on response. No response deadline |
| Feedback | 250 ms of silence for correct responses or an auditory cue for errors |
| Intertrial interval | 1,000 ms of blank screen |
| Rest | Self-paced after main items 227, 454 and 681 of 908, or 228, 455 and 683 of 910 |

RT in milliseconds refers to the estimated onset of the audio file, including any leading silence, through the keyboard event timestamp. The Web Audio output clock is used when available. A scheduled-clock fallback and timing diagnostics are recorded. Validate audio and keyboard latency on the actual testing computers. Check recording quality and possible voice cues before recruitment. Nonword recordings use Polly. The source release includes review flags.

## Resume an interrupted study visit

1. Reopen the same link on the same device, browser profile and origin. Confirm the participant code, list, order, visit and consent. If the session used a custom feedback WAV, select the same file again. Choose **載入本次材料**.
2. For an unfinished visit, check the progress shown and choose **繼續實驗**. Repeat the headphone check. The task continues at the first response missing from local storage. An item heard before its response was saved can play again. Completed practice items stay complete. At a break boundary the headphone page doubles as the self-paced rest.
3. **取消** returns to setup. **重新開始** creates a separate run with a new seed. The earlier run remains available for export. If the last run is complete, use **匯出先前紀錄** to recover its CSV. A new run counts as the latest attempt once it has a saved response.

For a study visit, the browser reconstructs the latest run from its seed and verifies the saved sequence against the current assignment and materials. If verification fails, check the link and export the old records before considering a restart. Staff preview always starts fresh. Browsers supporting Web Locks prevent two copies of the same study session from running at once in the same profile and origin.

## Results

The browser writes one record per response to IndexedDB. To recover a complete or interrupted run, use the same device, browser profile and origin, select the participant ID, list and material session, and choose **匯出先前紀錄**. Leave the ID blank for preview recovery and select the original preview group and session in the configuration or form. Records remain on the device until site data is cleared. Store exports securely before clearing data. No response data is posted to GitHub. Hosting providers receive normal requests for the page and assets. Keep participant names, rosters and response files out of this repository.

The study CSV contains 914 or 916 rows including practice. Import identifiers as text. Use `mode=study` and `trial_types=experiment_trial` for main trials. The output includes visit, session order, material session, list, word/nonword sets, source list, trial position, block, experimental ID, nonword source ID, form, Jyutping, response, expected key, accuracy, raw RT, audio duration, interruptions and timing flags. Responses outside the 200–3,000 ms analysis window are retained and marked. Apply analysis exclusions separately.

A resumed session exports one CSV with the original `run_id` and `seed` and continuous `seq`, `trialnum` and `blocknum` within their respective scopes. `resume_count` is 0 for original rows and increases for each resumed segment with at least one saved response. `resume_timestamp` is blank for original rows and records the UTC time the headphone check was accepted for that segment. Earlier records without these fields export with 0 and a blank timestamp. The timestamp applies to the segment, while `response_utc` identifies each response.

## Files and checks

- Run `node test_design.cjs` to check the inline program, group and visit combinations, practice exclusions, shuffles, saved response sequences, break boundaries, scoring and CSV format without playing audio.
- The GitHub distribution stores unmodified WAV files in indexed ZIP archives under `Audio_file/E##_S#/` on the main branch. Keep the ZIPs intact. A session's `index.json` gives file offsets, sizes and SHA-256 hashes of the archives. The hosted page retrieves only the selected session. For local use, download the repository with the recordings.
- The source project reads `words_by_set_1216` and the two original synthesis batches. In that workspace only, run `python3 prepare.py --check` to verify the lists against their source tables. Add `--audio` for full file reads. Running without `--check` regenerates the embedded materials and `practice.csv` while preserving the rest of the page. Use `python3 package_task.py OUTPUT --scripts-only` to build the distribution with portable recording paths in a separate folder. Keep the existing session archives for this release.
