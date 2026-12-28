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

  /* ---------- boilerplate exclusion (legend / colophon) ---------- */

  const BOILERPLATE_SAMPLE = [
    '-------------------------------------------------------',
    '【テキスト中に現れる記号について】',
    '',
    '《》：ルビ　（例）半角 ABC',
    '｜：ルビの付く文字列の始まり 漢字《かんじ',
    '-------------------------------------------------------',
    '本文です。べッドへ行く。',
    '',
    '吾輩は猫である。',
    '',
    '',
    '底本：「吾輩は猫である」',
    '入力：テスト 2020年1月1日',
    '青空文庫'
  ].join('\n');

  function analyzeEx(text) {
    return core.analyzeText(text, { excludeBoilerplate: true });
  }

  test('legend and colophon blocks are excluded from analysis', function () {
    const r = analyzeEx(BOILERPLATE_SAMPLE);
    if (r.issues.length !== 1) return 'issue count: ' + r.issues.length + ' ' + JSON.stringify(r.issues.map(function (i) { return i.line + ':' + i.ruleId; }));
    if (r.issues[0].line !== 7) return 'line: ' + r.issues[0].line;
    if (r.issues[0].ruleId !== 'kana.mixed') return 'rule: ' + r.issues[0].ruleId;
    if (r.kanaMarks.length !== 2) return 'kanaMarks: ' + r.kanaMarks.length;
    for (let i = 0; i < r.kanaMarks.length; i++) {
      const line = core.locateOffset(r.lineStarts, BOILERPLATE_SAMPLE, r.kanaMarks[i].start).line;
      if (line !== 7) return 'kana mark on line ' + line;
    }
    return r.excludedLines.join(',') === '1,2,3,4,5,6,12,13,14' ? true : 'excludedLines: ' + r.excludedLines.join(',');
  });

  test('exclusion is off by default and when option is disabled', function () {
    const off = analyze(BOILERPLATE_SAMPLE);
    const offExplicit = core.analyzeText(BOILERPLATE_SAMPLE, { excludeBoilerplate: false });
    const dfltExplicit = core.analyzeText(BOILERPLATE_SAMPLE);
    if (off.excludedLines.length !== 0) return 'default excludedLines: ' + off.excludedLines.join(',');
    if (off.issues.length !== offExplicit.issues.length || off.issues.length !== dfltExplicit.issues.length) return 'option false mismatch';
    if (!off.issues.some(function (it) { return it.line === 4; })) return 'legend issue missing on line 4';
    if (!off.issues.some(function (it) { return it.line === 5 && it.ruleId === 'ruby.unclosed'; })) return 'legend ruby issue missing on line 5';
    if (!off.issues.some(function (it) { return it.line === 13 && it.category === 'half'; })) return 'colophon issue missing on line 13';
    return true;
  });

  test('legend block requires two 20+ hyphen delimiter lines with heading', function () {
    const noHeading = '-------------------------------------------------------\nABC\n-------------------------------------------------------\n本文\n';
    const r1 = analyzeEx(noHeading);
    if (!r1.issues.some(function (it) { return it.line === 2 && it.category === 'half'; })) return 'two delimiters without heading should not exclude';
    const oneDelim = '-------------------------------------------------------\n【テキスト中に現れる記号について】\nABC\n';
    const r2 = analyzeEx(oneDelim);
    if (!r2.issues.some(function (it) { return it.line === 3 && it.category === 'half'; })) return 'single delimiter should not exclude';
    const shortDelim = '-------------------\n【テキスト中に現れる記号について】\n-------------------\nABC\n';
    const r3 = analyzeEx(shortDelim);
    if (!r3.issues.some(function (it) { return it.line === 4 && it.category === 'half'; })) return '19-hyphen delimiter should not exclude';
    return true;
  });

  test('colophon block starts only in the latter half and skips to EOF', function () {
    const early = '底本：ABC\n' + new Array(21).join('本文\n');
    const rEarly = analyzeEx(early);
    if (!rEarly.issues.some(function (it) { return it.line === 1 && it.category === 'half'; })) return 'early 底本 should not be excluded';

    const body = new Array(9).join('吾輩は猫である。\n'); // 8 lines
    const tail = body + '\n\n底本：「吾輩は猫である」\n入力：テスト 2020年1月1日\n青空文庫\n';
    const rTail = analyzeEx(tail);
    if (rTail.issues.length !== 0) return 'colophon issues leaked: ' + JSON.stringify(rTail.issues.map(function (i) { return i.line + ':' + i.ruleId; }));
    if (rTail.excludedLines.join(',') !== '11,12,13,14') return 'tail excludedLines: ' + rTail.excludedLines.join(',');

    // Fallback: no blank lines before 底本：, still detected in the latter half.
    const tailNoBlanks = body + '本文\n底本：「吾輩は猫である」\n入力：2020年\n';
    const rFallback = analyzeEx(tailNoBlanks);
    if (rFallback.issues.length !== 0) return 'fallback colophon issues leaked: ' + JSON.stringify(rFallback.issues.map(function (i) { return i.line + ':' + i.ruleId; }));
    if (rFallback.excludedLines.length !== 3) return 'fallback excludedLines: ' + rFallback.excludedLines.join(',');

    // Body issue before the colophon keeps its global line number.
    const withIssue = 'ABC\n' + new Array(9).join('吾輩は猫である。\n') + '\n底本：「テスト」\n2020年\n';
    const rIssue = analyzeEx(withIssue);
    if (rIssue.issues.length !== 1 || rIssue.issues[0].line !== 1) return 'body issue mismatch: ' + JSON.stringify(rIssue.issues.map(function (i) { return i.line + ':' + i.ruleId; }));
    return true;
  });

  /* ---------- problem type / severity filters ---------- */

  const FILTER_SAMPLE = [
    '漢字《かんじ',          // line 1: ruby.unclosed (error)
    '［＃改ページ',          // line 2: note.unclosed (error)
    '彼はコンピュータヘ行く。', // line 3: kana.particle (warning)
    '半角 ABC',             // line 4: half.space / half.alnum (warning)
    '😀',                   // line 5: jis.outside (warning)
    '[#メモ]'                // line 6: note.malformed-open (info)
  ].join('\n');

  test('problem type filter excludes only disabled categories', function () {
    const all = core.analyzeText(FILTER_SAMPLE);
    const cats = {};
    for (let i = 0; i < all.issues.length; i++) cats[all.issues[i].category] = true;
    if (Object.keys(cats).sort().join(',') !== 'half,jis,kana,note,ruby') return 'sample categories: ' + Object.keys(cats).join(',');

    const noHalf = core.analyzeText(FILTER_SAMPLE, { categories: { half: false } });
    if (noHalf.issues.some(function (it) { return it.category === 'half'; })) return 'half issues remain';
    if (noHalf.issues.length !== all.issues.length - all.issues.filter(function (it) { return it.category === 'half'; }).length) return 'unexpected count change';

    const onlyRuby = core.analyzeText(FILTER_SAMPLE, { categories: { ruby: true, note: false, kana: false, half: false, jis: false } });
    if (!onlyRuby.issues.length || onlyRuby.issues.some(function (it) { return it.category !== 'ruby'; })) return 'only ruby failed';
    if (onlyRuby.kanaMarks.length !== 0) return 'kana marks remain when kana disabled';
    return true;
  });

  test('severity level filter excludes only disabled levels', function () {
    const all = core.analyzeText(FILTER_SAMPLE);
    const noWarn = core.analyzeText(FILTER_SAMPLE, { severities: { warning: false } });
    if (noWarn.issues.some(function (it) { return it.severity === 'warning'; })) return 'warning issues remain';
    if (!noWarn.issues.some(function (it) { return it.severity === 'error'; })) return 'error issues missing';
    if (!noWarn.issues.some(function (it) { return it.severity === 'info'; })) return 'info issues missing';

    const errorOnly = core.analyzeText(FILTER_SAMPLE, { severities: { error: true, warning: false, info: false } });
    if (!errorOnly.issues.length || errorOnly.issues.some(function (it) { return it.severity !== 'error'; })) return 'error only failed';
    if (errorOnly.issues.length !== all.issues.filter(function (it) { return it.severity === 'error'; }).length) return 'error count mismatch';

    const none = core.analyzeText(FILTER_SAMPLE, { severities: { error: false, warning: false, info: false } });
    if (none.issues.length !== 0) return 'all severities disabled still returned issues';
    return true;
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
    const errChip = document.querySelector('[data-count-severity="error"]');
    if (!errChip || errChip.textContent !== String(expected.issues.filter(function (i) { return i.severity === 'error'; }).length)) return 'error count chip mismatch';
    if (highlight.querySelectorAll('.hl-seg.m-ruby').length === 0) return 'no ruby highlight segments';
    if (highlight.querySelectorAll('.hl-seg.m-kana').length === 0) return 'no kana mix highlight segments';
    if (highlight.querySelectorAll('.hl-seg.m-half').length === 0) return 'no half-width highlight segments';
    if (highlight.querySelectorAll('.hl-seg.m-jis').length === 0) return 'no JIS highlight segments';
    if (highlight.querySelectorAll('.hl-seg.kana-h').length === 0) return 'no hiragana identification spans';
    if (highlight.querySelectorAll('.hl-seg.kana-k').length === 0) return 'no katakana identification spans';
    if (document.querySelectorAll('.detect-filters .filter-chip').length !== 8) return 'filter chips missing';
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

  test('level chips filter issue list and highlight', function () {
    const warn = document.querySelector('#detectSeverities input[value="warning"]');
    const info = document.querySelector('#detectSeverities input[value="info"]');
    warn.checked = false;
    info.checked = false;
    warn.dispatchEvent(new Event('change', { bubbles: true }));
    const st = app.getState();
    const count = issueList.querySelectorAll('.issue').length;
    const expected = st.issues.filter(function (i) { return i.severity === 'error'; }).length;
    if (count !== expected) return 'filtered count ' + count + ' vs ' + expected;
    if (issueList.querySelectorAll('.issue.sev-warning, .issue.sev-info').length !== 0) return 'non-error issue rendered';
    if (highlight.querySelector('.hl-seg.m-half')) return 'warning highlight remains';
    warn.checked = true;
    info.checked = true;
    warn.dispatchEvent(new Event('change', { bubbles: true }));
    return issueList.querySelectorAll('.issue').length === st.issues.length ? true : 'level filter did not restore';
  });

  test('type filter chips filter issue list and highlight after output', function () {
    const half = document.querySelector('#detectCategories input[value="half"]');
    half.checked = false;
    half.dispatchEvent(new Event('change', { bubbles: true }));
    const st = app.getState();
    const count = issueList.querySelectorAll('.issue').length;
    const expected = st.issues.filter(function (i) { return i.category !== 'half'; }).length;
    if (count !== expected) return 'filtered count ' + count + ' vs ' + expected;
    if (highlight.querySelectorAll('.hl-seg.m-half').length !== 0) return 'half highlight remains after filtering';
    if (resultsEl.classList.contains('is-stale')) return 'filter toggle should not mark results stale';
    half.checked = true;
    half.dispatchEvent(new Event('change', { bubbles: true }));
    return issueList.querySelectorAll('.issue').length === st.issues.length ? true : 'restore failed';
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

  test('boilerplate exclusion checkbox exists and is checked by default', function () {
    const cb = document.getElementById('excludeBoilerplate');
    if (!cb) return 'checkbox missing';
    if (cb.type !== 'checkbox') return 'not a checkbox';
    if (!cb.checked) return 'not checked by default';
    const label = document.querySelector('label[for="excludeBoilerplate"]');
    if (!label || label.textContent.indexOf('凡例・奥付を除外する') === -1) return 'label missing';
    return true;
  });

  test('runCheck excludes legend/colophon with global line numbers and plain excluded lines', function () {
    app.clearAll();
    const cb = document.getElementById('excludeBoilerplate');
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    setInput(BOILERPLATE_SAMPLE);
    checkBtn.click();
    const st = app.getState();
    if (st.issues.length !== 1) return 'issue count ' + st.issues.length;
    if (st.issues[0].line !== 7) return 'issue line ' + st.issues[0].line;
    if (document.getElementById('issuesShown').textContent !== '1件') return 'issuesShown ' + document.getElementById('issuesShown').textContent;
    const lines = highlight.querySelectorAll('.hl-line');
    if (lines.length !== 14) return 'line count ' + lines.length;
    const excluded = [1, 2, 3, 4, 5, 6, 12, 13, 14];
    for (let i = 0; i < excluded.length; i++) {
      const el = highlight.querySelector('.hl-line[data-line="' + excluded[i] + '"]');
      if (!el) return 'missing line ' + excluded[i];
      if (el.querySelector('.hl-seg')) return 'excluded line ' + excluded[i] + ' is highlighted';
    }
    const first = highlight.querySelector('.hl-line[data-line="1"] .hl-code');
    if (!first || first.textContent !== '-------------------------------------------------------') return 'excluded line text changed';
    if (!highlight.querySelector('.hl-line[data-line="7"] .hl-seg')) return 'body line is not highlighted';
    if (document.getElementById('navPos').textContent !== '1 / 1') return 'navPos ' + document.getElementById('navPos').textContent;
    return true;
  });

  test('toggling boilerplate option marks results stale and recheck follows option', function () {
    const cb = document.getElementById('excludeBoilerplate');
    cb.checked = false;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    if (!document.getElementById('results').classList.contains('is-stale')) return 'not marked stale';
    if (document.getElementById('staleBanner').hidden !== false) return 'stale banner hidden';
    checkBtn.click();
    const st = app.getState();
    const expectedOff = core.analyzeText(BOILERPLATE_SAMPLE, { excludeBoilerplate: false });
    if (st.issues.length !== expectedOff.issues.length) return 'off count ' + st.issues.length + ' vs ' + expectedOff.issues.length;
    if (!st.issues.some(function (it) { return it.line === 4; })) return 'legend issue missing when option off';
    if (!st.issues.some(function (it) { return it.line === 13; })) return 'colophon issue missing when option off';
    if (!highlight.querySelector('.hl-line[data-line="4"] .hl-seg')) return 'legend line not highlighted when off';
    if (highlight.querySelectorAll('.hl-line').length !== 14) return 'line count shifted when off';
    if (document.getElementById('navPos').textContent.indexOf('1 / ' + expectedOff.issues.length) !== 0) return 'navPos off ' + document.getElementById('navPos').textContent;

    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    if (!document.getElementById('results').classList.contains('is-stale')) return 'toggle back not stale';
    checkBtn.click();
    if (app.getState().issues.length !== 1) return 'on count after recheck ' + app.getState().issues.length;
    if (highlight.querySelector('.hl-line[data-line="4"] .hl-seg')) return 'legend line still highlighted after re-enabling';
    app.clearAll();
    cb.checked = true;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  });

  test('detection filter controls exist with all types and levels enabled by default', function () {
    const cats = document.querySelectorAll('#detectCategories input[type="checkbox"]');
    const sevs = document.querySelectorAll('#detectSeverities input[type="checkbox"]');
    if (cats.length !== 5) return 'category filter count: ' + cats.length;
    if (sevs.length !== 3) return 'severity filter count: ' + sevs.length;
    for (let i = 0; i < cats.length; i++) if (!cats[i].checked) return 'category not checked by default: ' + cats[i].value;
    for (let i = 0; i < sevs.length; i++) if (!sevs[i].checked) return 'severity not checked by default: ' + sevs[i].value;
    const text = document.querySelector('.detect-filters').textContent;
    const labels = ['ルビ', '注記', 'かな混在', '半角文字', 'JIS X 0208外', 'エラー', '注意', '情報'];
    for (let i = 0; i < labels.length; i++) if (text.indexOf(labels[i]) === -1) return 'missing label: ' + labels[i];
    return true;
  });

  test('post-output chip filters narrow results immediately without re-detection', function () {
    app.clearAll();
    const allInputs = document.querySelectorAll('.detect-filters input[type="checkbox"]');
    for (let i = 0; i < allInputs.length; i++) allInputs[i].checked = true;
    document.getElementById('detectCategories').dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('detectSeverities').dispatchEvent(new Event('change', { bubbles: true }));

    setInput(FILTER_SAMPLE);
    checkBtn.click();
    const st = app.getState();
    const baseline = st.issues.length;
    if (baseline < 5) return 'expected all issues detected: ' + baseline;
    const errorChipBefore = document.querySelector('[data-count-severity="error"]').textContent;
    const allKana = st.kanaMarks.length;
    if (allKana === 0) return 'expected kana marks';

    const half = document.querySelector('#detectCategories input[value="half"]');
    half.checked = false;
    half.dispatchEvent(new Event('change', { bubbles: true }));
    if (resultsEl.classList.contains('is-stale')) return 'filter toggle marked results stale';
    if (st.issues.length !== baseline) return 'detected issues changed by filter: ' + st.issues.length + ' vs ' + baseline;
    if (document.querySelector('[data-count-severity="error"]').textContent !== errorChipBefore) return 'level totals changed by filter';
    if (!st.issues.some(function (it) { return it.category === 'half'; })) return 'full detection result lost half issues';
    if (app.getFilteredIssues().some(function (it) { return it.category === 'half'; })) return 'filtered issues still include half';
    const expectedHalfOff = baseline - st.issues.filter(function (it) { return it.category === 'half'; }).length;
    if (issueList.querySelectorAll('.issue').length !== expectedHalfOff) return 'displayed count mismatch';
    if (highlight.querySelector('.hl-seg.m-half')) return 'half highlight still displayed';
    if (document.getElementById('issuesShown').textContent.indexOf('/') === -1) return 'issuesShown not filtered/total: ' + document.getElementById('issuesShown').textContent;
    half.checked = true;
    half.dispatchEvent(new Event('change', { bubbles: true }));
    if (issueList.querySelectorAll('.issue').length !== baseline) return 'restore half failed';

    const warn = document.querySelector('#detectSeverities input[value="warning"]');
    warn.checked = false;
    warn.dispatchEvent(new Event('change', { bubbles: true }));
    if (resultsEl.classList.contains('is-stale')) return 'severity toggle marked results stale';
    const filteredWarn = app.getFilteredIssues();
    if (filteredWarn.some(function (it) { return it.severity === 'warning'; })) return 'warning issues still displayed';
    if (issueList.querySelectorAll('.issue').length !== filteredWarn.length) return 'warning filter count mismatch';
    if (!highlight.querySelector('.hl-seg.m-ruby')) return 'error highlight should remain';
    if (highlight.querySelector('.hl-seg.m-half')) return 'warning highlight should be filtered out';

    const kana = document.querySelector('#detectCategories input[value="kana"]');
    kana.checked = false;
    kana.dispatchEvent(new Event('change', { bubbles: true }));
    if (st.kanaMarks.length !== allKana) return 'raw kana marks should remain stored';
    if (app.getFilteredIssues().some(function (it) { return it.category === 'kana'; })) return 'kana issues still displayed';
    if (highlight.querySelector('.hl-seg.kana-k, .hl-seg.kana-h')) return 'kana highlight remains when kana chip off';

    // All off: full detection is kept, displayed result is empty (NO MATCH).
    const all = document.querySelectorAll('.detect-filters input[type="checkbox"]');
    for (let i = 0; i < all.length; i++) all[i].checked = false;
    document.getElementById('detectCategories').dispatchEvent(new Event('change', { bubbles: true }));
    if (st.issues.length !== baseline) return 'detection result lost when all filters off';
    if (issueList.querySelectorAll('.issue').length !== 0) return 'issues displayed with all filters off';
    if (issueList.textContent.indexOf('NO MATCH') === -1) return 'NO MATCH state missing';
    if (document.querySelector('[data-count-severity="error"]').textContent !== errorChipBefore) return 'level totals changed with all filters off';
    if (highlight.querySelectorAll('.hl-seg').length !== 0) return 'highlights remain with all filters off';

    for (let i = 0; i < all.length; i++) all[i].checked = true;
    document.getElementById('detectCategories').dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('detectSeverities').dispatchEvent(new Event('change', { bubbles: true }));
    if (app.getFilteredIssues().length !== baseline) return 'restore all filters failed';
    app.clearAll();
    return true;
  });

  test('filter chips show total counts for every problem type and severity level', function () {
    app.clearAll();
    const all = document.querySelectorAll('.detect-filters input[type="checkbox"]');
    for (let i = 0; i < all.length; i++) all[i].checked = true;
    document.getElementById('detectCategories').dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('detectSeverities').dispatchEvent(new Event('change', { bubbles: true }));
    setInput(FILTER_SAMPLE);
    checkBtn.click();

    const st = app.getState();
    const catExpected = { ruby: 0, note: 0, kana: 0, half: 0, jis: 0 };
    const sevExpected = { error: 0, warning: 0, info: 0 };
    for (let i = 0; i < st.issues.length; i++) {
      const it = st.issues[i];
      if (it.category in catExpected) catExpected[it.category]++;
      if (it.severity in sevExpected) sevExpected[it.severity]++;
    }
    const catKeys = ['ruby', 'note', 'kana', 'half', 'jis'];
    for (let i = 0; i < catKeys.length; i++) {
      const node = document.querySelector('[data-count-category="' + catKeys[i] + '"]');
      if (!node || node.textContent !== String(catExpected[catKeys[i]])) {
        return 'category count ' + catKeys[i] + ': ' + (node && node.textContent) + ' vs ' + catExpected[catKeys[i]];
      }
    }
    const sevKeys = ['error', 'warning', 'info'];
    for (let i = 0; i < sevKeys.length; i++) {
      const node = document.querySelector('[data-count-severity="' + sevKeys[i] + '"]');
      if (!node || node.textContent !== String(sevExpected[sevKeys[i]])) {
        return 'severity count ' + sevKeys[i] + ': ' + (node && node.textContent) + ' vs ' + sevExpected[sevKeys[i]];
      }
    }
    const half = document.querySelector('#detectCategories input[value="half"]');
    half.checked = false;
    half.dispatchEvent(new Event('change', { bubbles: true }));
    if (document.querySelector('[data-count-category="half"]').textContent !== String(catExpected.half)) return 'counts changed by filtering';
    if (document.querySelector('[data-count-severity="warning"]').textContent !== String(sevExpected.warning)) return 'severity counts changed by filtering';
    half.checked = true;
    half.dispatchEvent(new Event('change', { bubbles: true }));

    app.clearAll();
    const nodes = document.querySelectorAll('.chip-count');
    for (let i = 0; i < nodes.length; i++) if (nodes[i].textContent !== '0') return 'counts not reset after clear: ' + nodes[i].textContent;
    return true;
  });

  test('top-right actions are fixed outside the page like the solar-system tool', function () {
    const bar = document.querySelector('body > .top-actions');
    if (!bar) return 'top-actions is not a direct child of body';
    const cs = getComputedStyle(bar);
    if (cs.position !== 'fixed') return 'position: ' + cs.position;
    if (cs.top === 'auto' || cs.right === 'auto') return 'not anchored top-right';
    const link = bar.querySelector('a.back-link');
    if (!link) return 'back link is not inside top-actions';
    if (link.getAttribute('href') !== 'tools.html') return 'href: ' + link.getAttribute('href');
    if (link.textContent.indexOf('ツール一覧へ戻る') === -1) return 'label: ' + link.textContent;
    if (document.querySelector('.site-footer .back-link')) return 'old footer back link remains';
    return true;
  });

  test('usage guide link opens in a new tab next to the back link', function () {
    const bar = document.querySelector('body > .top-actions');
    if (!bar) return 'top-actions missing';
    const guide = bar.querySelector('a.guide-link');
    if (!guide) return 'guide link missing';
    if (guide.getAttribute('href') !== 'aozora-guide.html') return 'href: ' + guide.getAttribute('href');
    if (guide.getAttribute('target') !== '_blank') return 'target: ' + guide.getAttribute('target');
    const rel = (guide.getAttribute('rel') || '').split(/\s+/);
    if (rel.indexOf('noopener') === -1) return 'rel: ' + guide.getAttribute('rel');
    if (guide.textContent.indexOf('使い方') === -1) return 'label: ' + guide.textContent;
    const back = bar.querySelector('a.back-link');
    if (!back) return 'back link missing';
    if (!(guide.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'guide link is not before the back link';
    const gr = guide.getBoundingClientRect();
    const br = back.getBoundingClientRect();
    if (Math.abs(gr.top - br.top) > 2) return 'links are not on the same row';
    if (gr.right > br.left + 0.5) return 'guide link overlaps the back link';
    return true;
  });

  test('feedback link sits between the guide link and the back link in the top-right actions', function () {
    const bar = document.querySelector('body > .top-actions');
    if (!bar) return 'top-actions missing';
    const guide = bar.querySelector('a.guide-link');
    const feedback = bar.querySelector('a.feedback-link');
    const back = bar.querySelector('a.back-link');
    if (!guide || !feedback || !back) return 'top-right links missing';
    if (feedback.getAttribute('href') !== 'aozora-feedback.html') return 'href: ' + feedback.getAttribute('href');
    if (feedback.getAttribute('target') !== '_blank') return 'target: ' + feedback.getAttribute('target');
    const rel = (feedback.getAttribute('rel') || '').split(/\s+/);
    if (rel.indexOf('noopener') === -1) return 'rel: ' + feedback.getAttribute('rel');
    if (feedback.textContent.indexOf('フィードバック') === -1) return 'label: ' + feedback.textContent;
    if (!(guide.compareDocumentPosition(feedback) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'feedback link is not after the guide link';
    if (!(feedback.compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'feedback link is not before the back link';
    const gr = guide.getBoundingClientRect();
    const fr = feedback.getBoundingClientRect();
    const br = back.getBoundingClientRect();
    if (Math.abs(gr.top - fr.top) > 2 || Math.abs(fr.top - br.top) > 2) return 'links are not on the same row';
    if (guide.right > feedback.left + 0.5) return 'feedback link overlaps the guide link';
    if (feedback.right > back.left + 0.5) return 'feedback link overlaps the back link';
    return true;
  });

  test('guide and feedback top actions are high-contrast filled buttons with an icon', function () {
    const bar = document.querySelector('body > .top-actions');
    const guide = bar.querySelector('a.guide-link');
    const feedback = bar.querySelector('a.feedback-link');
    const back = bar.querySelector('a.back-link');
    const cs = (el) => getComputedStyle(el);
    const colors = [guide, feedback].map((el) => [cs(el).backgroundColor, cs(el).color, cs(el).fontWeight]);
    const backMuted = cs(back).backgroundColor !== colors[0][0];
    const iconsHidden = window.innerWidth <= 600;
    const icons = [guide, feedback].map((el) => {
      const svg = el.querySelector('svg.top-action-icon');
      if (!svg) return false;
      return iconsHidden ? cs(svg).display === 'none' : cs(svg).display !== 'none';
    });
    const filled = colors.every((c) => c[0] === colors[0][0] && c[1] === colors[0][1] && Number(c[2]) >= 600);
    const diffFromBg = colors[0][0] !== cs(document.body).backgroundColor;
    if (!filled) return 'not filled/contrast: ' + JSON.stringify(colors);
    if (!diffFromBg) return 'button background matches page background';
    if (!backMuted) return 'back link is as loud as the key buttons';
    if (!icons.every(Boolean)) return 'icons missing: ' + JSON.stringify(icons);
    if (!(parseFloat(cs(guide).borderTopWidth) >= 1 && parseFloat(cs(feedback).borderTopWidth) >= 1)) return 'border missing';
    return true;
  });

  test('tool footer keeps a text link to the feedback page', function () {
    const link = document.querySelector('.site-footer a.footer-feedback');
    if (!link) return 'footer feedback link missing';
    if (link.getAttribute('href') !== 'aozora-feedback.html') return 'href: ' + link.getAttribute('href');
    if (link.getAttribute('target') !== '_blank') return 'target: ' + link.getAttribute('target');
    const cs = getComputedStyle(link);
    if (cs.borderTopWidth !== '0px' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)') return 'footer feedback link is styled as a button: ' + cs.borderTopWidth + ' / ' + cs.backgroundColor;
    return true;
  });

  test('theme toggle follows darkModeEnabled changes from other tabs', function () {
    const root = document.documentElement;
    const toggle = document.getElementById('themeToggle');
    window.dispatchEvent(new StorageEvent('storage', { key: 'darkModeEnabled', newValue: 'true' }));
    const darkOk = root.dataset.theme === 'dark' && toggle.getAttribute('aria-pressed') === 'true';
    window.dispatchEvent(new StorageEvent('storage', { key: 'darkModeEnabled', newValue: 'false' }));
    const lightOk = root.dataset.theme === 'light' && toggle.getAttribute('aria-pressed') === 'false';
    window.dispatchEvent(new StorageEvent('storage', { key: 'otherKey', newValue: 'true' }));
    const ignoreOk = root.dataset.theme === 'light';
    return darkOk && lightOk && ignoreOk ? true : JSON.stringify({ darkOk, lightOk, ignoreOk, theme: root.dataset.theme });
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
