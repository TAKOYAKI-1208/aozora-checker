(async function () {
  const results = [];
  const core = window.__aozoraCore;
  const app = window.__aozora;
  const FIX = window.__TEST_FIXTURES__;

  function test(name, fn) {
    try {
      const r = fn();
      if (r === true) results.push({ name: name, ok: true });
      else results.push({ name: name, ok: false, detail: typeof r === 'string' ? r : JSON.stringify(r) });
    } catch (e) {
      results.push({ name: name, ok: false, detail: 'EXCEPTION: ' + (e && e.stack ? e.stack : String(e)) });
    }
  }

  async function testAsync(name, fn) {
    try {
      const r = await fn();
      if (r === true) results.push({ name: name, ok: true });
      else results.push({ name: name, ok: false, detail: typeof r === 'string' ? r : JSON.stringify(r) });
    } catch (e) {
      results.push({ name: name, ok: false, detail: 'EXCEPTION: ' + (e && e.stack ? e.stack : String(e)) });
    }
  }

  function analyze(text) {
    return core.analyzeText(text);
  }
  function ruleIds(text) {
    return analyze(text).issues.map(function (i) { return i.ruleId; });
  }
  function byRule(text, ruleId) {
    return analyze(text).issues.filter(function (i) { return i.ruleId === ruleId; });
  }
  function sameArray(a, b) {
    return a.length === b.length && a.every(function (v, i) { return v === b[i]; });
  }
  function hasRule(text, ruleId) {
    return ruleIds(text).indexOf(ruleId) !== -1;
  }

  /* ---------- structural: ruby & notes ---------- */

  test('valid Aozora sample has zero issues', function () {
    const t = '吾輩は猫である。\r\n｜吾輩《わがはい》は猫である。\r\n漢字《かんじ》と東京《とうきょう》\r\n［＃改ページ］\r\n［＃「吾輩」に傍点］\r\n';
    const r = ruleIds(t);
    return r.length === 0 ? true : r;
  });

  test('ruby unclosed', function () {
    const r = analyze('漢字《かんじ');
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'ruby.unclosed' && it.category === 'ruby' && it.severity === 'error' &&
      it.start === 2 && it.end === 3 && it.line === 1 && it.col === 3;
  });

  test('ruby stray close', function () {
    const r = analyze('漢字》です');
    return r.issues.length === 1 && r.issues[0].ruleId === 'ruby.stray-close' && r.issues[0].start === 2;
  });

  test('bar without ruby', function () {
    const r = analyze('｜漢字です');
    return r.issues.length === 1 && r.issues[0].ruleId === 'ruby.bar-unmatched' && r.issues[0].start === 0;
  });

  test('explicit bar with empty base', function () {
    const r = ruleIds('｜《かな》');
    return sameArray(r, ['ruby.empty-base']);
  });

  test('empty ruby', function () {
    const r = analyze('漢字《》');
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'ruby.empty' && it.start === 2 && it.end === 4;
  });

  test('bare ruby without kanji base is a warning', function () {
    const r = analyze('お《や》');
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'ruby.missing-base' && it.severity === 'warning' && it.start === 1;
  });

  test('kanji repetition mark accepted as implicit base', function () {
    const r = ruleIds('人々《ひとびと》');
    return r.length === 0 ? true : r;
  });

  test('nested ruby reports nested and stray close', function () {
    const r = ruleIds('漢字《かん《じ》》');
    return r.indexOf('ruby.nested') !== -1 && r.indexOf('ruby.stray-close') !== -1 ? true : r;
  });

  test('valid note has zero issues', function () {
    const r = ruleIds('あ［＃改ページ］い');
    return r.length === 0 ? true : r;
  });

  test('note unclosed at line end', function () {
    const r = analyze('あ［＃改ページ\nい');
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'note.unclosed' && it.severity === 'error' && it.start === 1 && it.end === 3 && it.line === 1 && it.col === 2;
  });

  test('note unclosed with half-width close mention', function () {
    const r = analyze('あ［＃改ページ]い');
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'note.unclosed' && it.message.indexOf('半角') !== -1;
  });

  test('note stray close', function () {
    const r = analyze('あ］い');
    return r.issues.length === 1 && r.issues[0].ruleId === 'note.stray-close' && r.issues[0].start === 1;
  });

  test('malformed half-width note openers are info only', function () {
    const cases = ['[＃改ページ］', '［#改ページ］', '[#改ページ]'];
    for (let i = 0; i < cases.length; i++) {
      const r = analyze(cases[i]);
      if (r.issues.length !== 1) return cases[i] + ' -> ' + JSON.stringify(r.issues);
      if (r.issues[0].ruleId !== 'note.malformed-open' || r.issues[0].severity !== 'info') return cases[i] + ' -> ' + JSON.stringify(r.issues);
    }
    return true;
  });

  test('markers inside valid note are not parsed', function () {
    const r = ruleIds('［＃「｜あ《い》」］');
    return r.length === 0 ? true : r;
  });

  test('ruby followed by another ruby', function () {
    const r = ruleIds('漢字《かんじ》東京《とうきょう》');
    return r.length === 0 ? true : r;
  });

  /* ---------- lookalike kana ---------- */

  test('particle へ after katakana is not flagged', function () {
    const r = analyze('彼はコンピュータへ行く。');
    const kana = r.issues.filter(function (i) { return i.category === 'kana'; });
    if (kana.length !== 0) return kana;
    const mark = r.kanaMarks.filter(function (m) { return '彼はコンピュータへ行く。'[m.start] === 'へ'; });
    return mark.length === 1 && mark[0].cls === 'kana-h';
  });

  test('katakana ヘ at particle position is flagged', function () {
    const t = '彼はコンピュータヘ行く。';
    const r = analyze(t);
    const kana = r.issues.filter(function (i) { return i.category === 'kana'; });
    if (kana.length !== 1) return r.issues;
    const idx = t.indexOf('ヘ');
    return kana[0].ruleId === 'kana.particle' && kana[0].start === idx && kana[0].severity === 'warning';
  });

  test('hiragana へ inside katakana word is flagged', function () {
    const t = '彼はへリコプターに乗る。';
    const k = byRule(t, 'kana.mixed');
    return k.length === 1 && t[k[0].start] === 'へ' && k[0].message.indexOf('カタカナ「ヘ」') !== -1;
  });

  test('hiragana べ in katakana word is flagged', function () {
    const t = '彼はべッドで寝る。';
    const k = byRule(t, 'kana.mixed');
    return k.length === 1 && t[k[0].start] === 'べ' && k[0].message.indexOf('カタカナ「ベ」') !== -1;
  });

  test('katakana ベッド is not flagged', function () {
    const t = '彼はベッドで寝る。';
    const kana = analyze(t).issues.filter(function (i) { return i.category === 'kana'; });
    if (kana.length !== 0) return kana;
    const marks = analyze(t).kanaMarks;
    return marks.length === 1 && marks[0].cls === 'kana-k' && t[marks[0].start] === 'ベ';
  });

  test('mixed ペこペこ flags both katakana ペ', function () {
    const t = 'ペこペこ';
    const k = byRule(t, 'kana.mixed');
    return k.length === 2 && k.every(function (i) { return t[i.start] === 'ペ'; });
  });

  test('ペこぺこ flags only the leading katakana ペ', function () {
    const t = 'ペこぺこ';
    const k = byRule(t, 'kana.mixed');
    return k.length === 1 && k[0].start === 0 && t[k[0].start] === 'ペ';
  });

  test('食べる and アヘン are not flagged', function () {
    const a = analyze('食べる').issues;
    const b = analyze('アヘン').issues;
    const c = analyze('アヘンのことを考える。').issues;
    return a.length === 0 && b.length === 0 && c.length === 0 ? true : { a: a, b: b, c: c };
  });

  test('trailing katakana ヘ before punctuation is flagged as particle-like', function () {
    const kana = analyze('コンピュータヘ。').issues.filter(function (i) { return i.category === 'kana'; });
    return kana.length === 1 && kana[0].ruleId === 'kana.particle' && kana[0].start === 6 ? true : kana;
  });

  test('kana identification marks cover all six lookalikes', function () {
    const t = 'へべぺヘベペ';
    const marks = analyze(t).kanaMarks;
    if (marks.length !== 6) return marks;
    const hira = marks.filter(function (m) { return m.cls === 'kana-h'; }).length;
    const kata = marks.filter(function (m) { return m.cls === 'kana-k'; }).length;
    return hira === 3 && kata === 3;
  });

  /* ---------- half-width ---------- */

  test('half-width alnum and spaces', function () {
    const t = 'ABC abc 123';
    const list = analyze(t).issues;
    const alnum = list.filter(function (i) { return i.ruleId === 'half.alnum'; });
    const space = list.filter(function (i) { return i.ruleId === 'half.space'; });
    return alnum.length === 3 && space.length === 2 && list.length === 5 && list.every(function (i) { return i.severity === 'warning'; });
  });

  test('consecutive half-width spaces are grouped', function () {
    const t = 'a  b';
    const spaces = byRule(t, 'half.space');
    return spaces.length === 1 && spaces[0].start === 1 && spaces[0].end === 3 && spaces[0].message.indexOf('2個') !== -1;
  });

  test('half-width katakana run including voiced mark', function () {
    const t = 'ｱｲｳﾞｪ';
    const k = byRule(t, 'half.kana');
    return k.length === 1 && k[0].start === 0 && k[0].end === t.length && k[0].message.indexOf('半角カタカナ') !== -1;
  });

  test('half-width kana punctuation', function () {
    const t = '｡｢｣､･';
    const k = byRule(t, 'half.kana');
    return k.length === 1 && k[0].message.indexOf('句読点') !== -1;
  });

  test('full-width space is not flagged', function () {
    const r = ruleIds('全角　スペース');
    return r.length === 0 ? true : r;
  });

  test('half-width words separated by space', function () {
    const r = ruleIds('hello, world!');
    return sameArray(r, ['half.alnum', 'half.space', 'half.alnum']) ? true : r;
  });

  /* ---------- JIS X 0208 ---------- */

  test('circled digit is CP932-only', function () {
    const r = analyze('①');
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'jis.outside' && it.severity === 'warning' && it.message.indexOf('CP932') !== -1 && it.message.indexOf('U+2460') !== -1;
  });

  test('CP932-only kanji 髙 is detected', function () {
    const r = analyze('髙');
    return r.issues.length === 1 && r.issues[0].message.indexOf('CP932') !== -1 && r.issues[0].message.indexOf('U+9AD9') !== -1;
  });

  test('emoji is outside JIS X 0208', function () {
    const t = 'あ😀い';
    const r = analyze(t);
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'jis.outside' && it.start === 1 && it.end === 3 && it.message.indexOf('U+1F600') !== -1 && it.message.indexOf('CP932拡張') === -1;
  });

  test('vendor mapping variants are accepted', function () {
    const r = ruleIds('〜～‖∥−－¢￠£￡¬￢');
    return r.length === 0 ? true : r;
  });

  test('em dash U+2014 is outside JIS X 0208', function () {
    const r = ruleIds('あ—い');
    return sameArray(r, ['jis.outside']) ? true : r;
  });

  test('decomposed voiced mark U+3099 is detected', function () {
    const t = 'か\u3099';
    const r = analyze(t);
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.ruleId === 'jis.outside' && it.start === 1 && it.end === 2 && it.message.indexOf('U+3099') !== -1;
  });

  test('consecutive outside chars group into one issue', function () {
    const t = '😀①';
    const r = analyze(t);
    if (r.issues.length !== 1) return r.issues;
    const it = r.issues[0];
    return it.start === 0 && it.end === 3 && it.message.indexOf('U+1F600') !== -1 && it.message.indexOf('U+2460') !== -1 && it.message.indexOf('CP932拡張') !== -1;
  });

  test('outside runs split by allowed ASCII', function () {
    const r = ruleIds('😀a①');
    return sameArray(r, ['jis.outside', 'half.alnum', 'jis.outside']) ? true : r;
  });

  /* ---------- line/column ---------- */

  test('CRLF/CR/LF line numbers and surrogate columns', function () {
    const t = 'あ\r\nいう😀え\r\nお《か》';
    const r = analyze(t);
    const jis = r.issues.filter(function (i) { return i.ruleId === 'jis.outside'; });
    const rb = r.issues.filter(function (i) { return i.ruleId === 'ruby.missing-base'; });
    if (jis.length !== 1 || rb.length !== 1) return r.issues;
    return jis[0].start === 5 && jis[0].end === 7 && jis[0].line === 2 && jis[0].col === 3 &&
      rb[0].line === 3 && rb[0].col === 2;
  });

  test('CR-only line break and stats', function () {
    const s = core.textStats('あ\r\nい\rう\nえ');
    const t = 'あ\rいう《か》';
    const r = analyze(t);
    if (s.lines !== 4 || s.chars !== 7) return s;
    if (r.issues.length !== 1) return r.issues;
    return r.issues[0].ruleId === 'ruby.missing-base' && r.issues[0].line === 2 && r.issues[0].col === 3;
  });

  test('trailing newline creates an empty final line', function () {
    const t = 'あ\n';
    const starts = core.buildLineStarts(t);
    return starts.length === 2 && starts[1] === 2;
  });

  /* ---------- decoding ---------- */

  test('UTF-8 auto detection', function () {
    const r = core.decodeBytes(new Uint8Array(FIX.utf8_ja), 'auto');
    return r.encoding === 'utf-8' && r.text === FIX.sample_text && r.replacements === 0 && r.label.indexOf('自動判別') !== -1;
  });

  test('UTF-8 BOM detection strips BOM', function () {
    const r = core.decodeBytes(new Uint8Array(FIX.utf8_bom), 'auto');
    return r.encoding === 'utf-8' && r.text === FIX.sample_text && r.text.charCodeAt(0) !== 0xfeff && r.label.indexOf('BOM') !== -1;
  });

  test('Shift_JIS auto detection', function () {
    const r = core.decodeBytes(new Uint8Array(FIX.sjis_ja), 'auto');
    return r.encoding === 'shift_jis' && r.text === FIX.sample_text && r.replacements === 0 && r.label.indexOf('Shift_JIS') !== -1;
  });

  test('ASCII auto detection', function () {
    const r = core.decodeBytes(new Uint8Array(FIX.ascii), 'auto');
    return r.encoding === 'utf-8' && r.label.indexOf('ASCII') !== -1 && r.text === 'Hello, world!\r\n';
  });

  test('manual UTF-8 on Shift_JIS produces replacement warning', function () {
    const r = core.decodeBytes(new Uint8Array(FIX.sjis_ja), 'utf-8');
    return r.encoding === 'utf-8' && r.error === true && r.replacements > 0 && r.label.indexOf('不正') !== -1;
  });

  test('manual Shift_JIS on UTF-8 cannot round-trip cleanly', function () {
    const r = core.decodeBytes(new Uint8Array(FIX.utf8_ja), 'shift_jis');
    return r.encoding === 'shift_jis' && r.text !== FIX.sample_text;
  });

  test('broken bytes fall back without throwing', function () {
    const r = core.decodeBytes(new Uint8Array(FIX.broken), 'auto');
    return typeof r.text === 'string' && r.error === true && r.text.indexOf('A') !== -1;
  });

  /* ---------- DOM integration ---------- */

  const input = document.getElementById('inputText');
  const checkBtn = document.getElementById('checkBtn');
  const clearBtn = document.getElementById('clearBtn');
  const resultsEl = document.getElementById('results');
  const highlight = document.getElementById('highlightView');
  const issueList = document.getElementById('issuesList');

  function setInput(text) {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const SAMPLE =
    '吾輩は猫である。\n' +
    '｜吾輩《わがはい》は猫である。\n' +
    '吾輩は猫である《》。\n' +
    '彼はコンピュータヘ行く。べッドで寝る。\n' +
    '半角 ABC とｶﾀｶﾅ、①や😀も混じる。\n' +
    '［＃改ページ\n' +
    '終わり］\n';

  test('typing enables check and updates counts', function () {
    setInput(SAMPLE);
    return checkBtn.disabled === false && clearBtn.disabled === false && document.getElementById('counts').textContent.indexOf('文字') !== -1;
  });

  test('runCheck renders summary, highlight and issues', function () {
    checkBtn.click();
    const expected = analyze(SAMPLE);
    const st = app.getState();
    if (resultsEl.hidden) return 'results still hidden';
    if (st.issues.length !== expected.issues.length) return 'issue count mismatch ' + st.issues.length + ' vs ' + expected.issues.length;
    const lines = highlight.querySelectorAll('.hl-line').length;
    if (lines !== expected.lineStarts.length) return 'line count ' + lines + ' vs ' + expected.lineStarts.length;
    const issueBtns = issueList.querySelectorAll('.issue').length;
    if (issueBtns !== expected.issues.length) return 'issue buttons ' + issueBtns + ' vs ' + expected.issues.length;
    if (document.getElementById('statAll').textContent !== String(expected.issues.length)) return 'statAll mismatch';
    if (document.getElementById('statError').textContent !== String(expected.issues.filter(function (i) { return i.severity === 'error'; }).length)) return 'statError mismatch';
    if (highlight.querySelectorAll('.hl-seg.m-ruby').length === 0) return 'no ruby highlight segments';
    if (highlight.querySelectorAll('.hl-seg.m-kana').length === 0) return 'no kana mix highlight segments';
    if (highlight.querySelectorAll('.hl-seg.m-half').length === 0) return 'no half-width highlight segments';
    if (highlight.querySelectorAll('.hl-seg.m-jis').length === 0) return 'no JIS highlight segments';
    if (highlight.querySelectorAll('.hl-seg.kana-h').length === 0) return 'no hiragana identification spans';
    if (highlight.querySelectorAll('.hl-seg.kana-k').length === 0) return 'no katakana identification spans';
    if (document.getElementById('categoryFilter').options.length < 2) return 'category filter not populated';
    if (document.getElementById('navPos').textContent.indexOf('/') === -1) return 'navPos not set';
    return true;
  });

  test('prev/next navigation selects and flashes issue', function () {
    const before = app.getState().selectedId;
    document.getElementById('nextIssue').click();
    const after = app.getState().selectedId;
    if (after === before) return 'selectedId did not change';
    const flash = highlight.querySelectorAll('.hl-seg.is-flash');
    if (flash.length === 0) return 'no flashing spans';
    const selected = issueList.querySelectorAll('.issue.is-selected').length;
    if (selected !== 1) return 'selected issue buttons: ' + selected;
    return true;
  });

  test('severity filter filters issue list', function () {
    const errorStat = document.querySelector('.stat[data-sev="error"]');
    errorStat.click();
    const st = app.getState();
    const count = issueList.querySelectorAll('.issue').length;
    const expected = st.issues.filter(function (i) { return i.severity === 'error'; }).length;
    if (count !== expected) return 'filtered count ' + count + ' vs ' + expected;
    if (document.getElementById('statAll').textContent !== String(st.issues.length)) return 'global stat changed by filter';
    document.querySelector('.stat[data-sev="all"]').click();
    return issueList.querySelectorAll('.issue').length === st.issues.length ? true : 'all filter did not restore';
  });

  test('category filter filters issue list', function () {
    const sel = document.getElementById('categoryFilter');
    sel.value = 'half';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const st = app.getState();
    const count = issueList.querySelectorAll('.issue').length;
    const expected = st.issues.filter(function (i) { return i.category === 'half'; }).length;
    if (count !== expected) return 'category count ' + count + ' vs ' + expected;
    sel.value = 'all';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  });

  test('editing marks results stale and recheck refreshes', function () {
    input.value = input.value + '追記';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const st = app.getState();
    if (document.getElementById('results').classList.contains('is-stale') === false) return 'not marked stale';
    if (document.getElementById('staleBanner').hidden !== false) return 'stale banner hidden';
    checkBtn.click();
    if (document.getElementById('results').classList.contains('is-stale')) return 'still stale after recheck';
    if (st.stale !== false) return 'state.stale not cleared';
    return true;
  });

  test('clear resets everything', function () {
    clearBtn.click();
    if (input.value !== '') return 'textarea not cleared';
    if (!document.getElementById('results').hidden) return 'results not hidden';
    if (app.getState().issues.length !== 0) return 'issues not cleared';
    if (!checkBtn.disabled) return 'check button not disabled';
    if (document.getElementById('counts').textContent !== '0 文字 · 0 行') return 'counts not reset: ' + document.getElementById('counts').textContent;
    return true;
  });

  await testAsync('loadFile decodes Shift_JIS txt and enables encoding select', async function () {
    const file = new File([new Uint8Array(FIX.sjis_ja)], 'sample.txt', { type: 'text/plain' });
    await app.loadFile(file);
    const st = app.getState();
    const sel = document.getElementById('encodingSelect');
    if (input.value !== FIX.sample_text) return 'decoded text mismatch';
    if (st.fileName !== 'sample.txt') return 'fileName mismatch';
    if (st.encodingLabel.indexOf('Shift_JIS') === -1) return 'encoding label: ' + st.encodingLabel;
    if (sel.disabled) return 'encoding select should be enabled';
    if (document.getElementById('fileNotice').hidden !== true) return 'unexpected file notice';
    if (checkBtn.disabled) return 'check button should be enabled';
    return true;
  });

  await testAsync('editing loaded file disables encoding select and marks edited', async function () {
    input.value = input.value + '。';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const sel = document.getElementById('encodingSelect');
    if (!sel.disabled) return 'encoding select should be disabled after edit';
    if (app.getState().edited !== true) return 'edited flag not set';
    if (document.getElementById('fileInfo').textContent.indexOf('編集済み') === -1) return 'edited badge missing';
    return true;
  });

  await testAsync('manual encoding change shows warning for wrong encoding', async function () {
    await app.loadFile(new File([new Uint8Array(FIX.sjis_ja)], 'sample2.txt', { type: 'text/plain' }));
    const sel = document.getElementById('encodingSelect');
    sel.value = 'utf-8';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const notice = document.getElementById('fileNotice');
    if (notice.hidden !== false) return 'file notice should be visible';
    if (notice.textContent.indexOf('置換文字') === -1) return 'notice text: ' + notice.textContent;
    if (app.getState().encodingLabel.indexOf('不正') === -1) return 'label: ' + app.getState().encodingLabel;
    // Switch back to auto and verify clean decode
    sel.value = 'auto';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const st = app.getState();
    if (st.encodingLabel.indexOf('Shift_JIS') === -1) return 'auto label: ' + st.encodingLabel;
    if (notice.hidden !== true) return 'notice should be cleared after clean decode';
    return input.value === FIX.sample_text;
  });

  await testAsync('non-txt file is rejected with message', async function () {
    await app.loadFile(new File(['hello'], 'memo.csv', { type: 'text/csv' }));
    const err = document.getElementById('inputError');
    if (err.hidden !== false) return 'error should be visible';
    if (err.textContent.indexOf('.txt') === -1) return 'error text: ' + err.textContent;
    // existing text should remain
    if (input.value !== FIX.sample_text) return 'existing input was overwritten';
    return true;
  });

  await testAsync('file with broken bytes shows warning and loads', async function () {
    await app.loadFile(new File([new Uint8Array(FIX.broken)], 'broken.txt', { type: 'text/plain' }));
    const notice = document.getElementById('fileNotice');
    if (notice.hidden !== false) return 'notice hidden';
    if (app.getState().fileName !== 'broken.txt') return 'file not loaded';
    return true;
  });

  await testAsync('drag and drop .txt loads the file and clears dragging state', async function () {
    app.clearAll();
    const card = document.getElementById('inputCard');
    const zone = document.getElementById('dropzone');
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(FIX.sjis_ja)], 'dropped.txt', { type: 'text/plain' }));

    const enter = new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt });
    card.dispatchEvent(enter);
    if (!zone.classList.contains('is-dragging')) return 'drag overlay not shown';

    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt });
    const overNotCancelled = card.dispatchEvent(over);
    if (overNotCancelled) return 'dragover was not prevented';

    const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    card.dispatchEvent(drop);
    if (zone.classList.contains('is-dragging')) return 'dragging state not cleared on drop';

    await new Promise(function (resolve) { setTimeout(resolve, 250); });
    const st = app.getState();
    if (st.fileName !== 'dropped.txt') return 'file not loaded: ' + st.fileName;
    if (input.value !== FIX.sample_text) return 'text mismatch: ' + input.value;
    if (st.encodingLabel.indexOf('Shift_JIS') === -1) return 'encoding label: ' + st.encodingLabel;
    if (document.getElementById('fileNotice').hidden !== true) return 'unexpected notice';
    return true;
  });

  test('Ctrl+Enter runs the check', function () {
    app.clearAll();
    setInput('漢字《');
    const ev = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true });
    input.dispatchEvent(ev);
    if (resultsEl.hidden) return 'results hidden after Ctrl+Enter';
    if (app.getState().issues.length !== 1) return 'unexpected issue count ' + app.getState().issues.length;
    app.clearAll();
    return true;
  });

  test('theme toggle switches theme and labels', function () {
    const toggle = document.getElementById('themeToggle');
    const before = document.documentElement.dataset.theme;
    toggle.click();
    const after = document.documentElement.dataset.theme;
    if (before === after) return 'theme did not change';
    const label = toggle.getAttribute('aria-label');
    toggle.click();
    if (document.documentElement.dataset.theme !== before) return 'theme did not revert';
    return label.indexOf('切り替える') !== -1;
  });

  test('embedded tables classify representative code points', function () {
    return core.isJisAllowed(0x6f22) && core.isJisAllowed(0x301c) && core.isJisAllowed(0xff5e) &&
      core.isJisAllowed(0x3000) && !core.isJisAllowed(0x2460) && !core.isJisAllowed(0x9ad9) && !core.isJisAllowed(0x1f600);
  });

  const failed = results.filter(function (r) { return !r.ok; }).length;
  const pre = document.createElement('pre');
  pre.id = 'test-output';
  pre.textContent = JSON.stringify({ passed: results.length - failed, failed: failed, results: results }, null, 2);
  document.body.appendChild(pre);
})();
