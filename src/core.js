(function () {
  'use strict';

  /* ============================================================
   *  Embedded tables (generated offline from Python codecs:
   *  shift_jis = JIS X 0208, cp932 = Windows-31J)
   * ============================================================ */

  const JIS_B64 = '__JIS_B64__';
  const CP932_B64 = '__CP932_B64__';

  function decodeBitset(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function bitIsSet(bits, cp) {
    return cp >= 0 && cp < 0x10000 && (bits[cp >> 3] & (1 << (cp & 7))) !== 0;
  }

  const JIS_BITS = decodeBitset(JIS_B64);
  const CP932_BITS = decodeBitset(CP932_B64);

  // Vendor-mapping variants of characters that occupy JIS X 0208 code positions.
  const JIS_ALIASES = new Set([0xff5e, 0x2225, 0xff0d, 0xffe0, 0xffe1, 0xffe2]);

  const SEV_LABEL = { error: 'エラー', warning: '注意', info: '情報' };
  const SEV_RANK = { error: 0, warning: 1, info: 2 };
  const CATEGORY_LABEL = { ruby: 'ルビ', note: '注記', kana: 'かな混在', half: '半角文字', jis: 'JIS X 0208外' };
  const CATEGORY_ORDER = ['ruby', 'note', 'kana', 'half', 'jis'];
  const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
  }

  /* ============================================================
   *  Basic text helpers
   * ============================================================ */

  function isNewlineChar(ch) {
    return ch === '\n' || ch === '\r';
  }

  function readCodePointAt(text, index) {
    if (index < 0 || index >= text.length) return { cp: -1, len: 0 };
    const first = text.charCodeAt(index);
    if (first >= 0xd800 && first <= 0xdbff && index + 1 < text.length) {
      const second = text.charCodeAt(index + 1);
      if (second >= 0xdc00 && second <= 0xdfff) {
        return { cp: ((first - 0xd800) << 10) + (second - 0xdc00) + 0x10000, len: 2 };
      }
    }
    return { cp: first, len: 1 };
  }

  function codePointBefore(text, index) {
    if (index <= 0) return -1;
    const low = text.charCodeAt(index - 1);
    if (low >= 0xdc00 && low <= 0xdfff && index >= 2) {
      const high = text.charCodeAt(index - 2);
      if (high >= 0xd800 && high <= 0xdbff) {
        return ((high - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
      }
    }
    return low;
  }

  function buildLineStarts(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c === 13) {
        if (text.charCodeAt(i + 1) === 10) i++;
        starts.push(i + 1);
      } else if (c === 10) {
        starts.push(i + 1);
      }
    }
    return starts;
  }

  function getLineContentEnd(text, lineStarts, lineIndex) {
    const start = lineStarts[lineIndex];
    let end = lineIndex + 1 < lineStarts.length ? lineStarts[lineIndex + 1] : text.length;
    if (end > start && text.charCodeAt(end - 1) === 10) end--;
    if (end > start && text.charCodeAt(end - 1) === 13) end--;
    return end;
  }

  function lineIndexForOffset(lineStarts, offset) {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function locateOffset(lineStarts, text, offset) {
    const li = lineIndexForOffset(lineStarts, offset);
    const lineStart = lineStarts[li];
    let col = 1;
    let p = lineStart;
    while (p < offset) {
      const c = text.charCodeAt(p);
      if (c >= 0xd800 && c <= 0xdbff && p + 1 < offset) {
        const d = text.charCodeAt(p + 1);
        if (d >= 0xdc00 && d <= 0xdfff) p++;
      }
      p++;
      col++;
    }
    return { line: li + 1, col, lineIndex: li, lineStart };
  }

  function textStats(text) {
    let chars = 0;
    let lines = 1;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c === 13) {
        lines++;
        if (text.charCodeAt(i + 1) === 10) i++;
        chars++;
      } else if (c === 10) {
        lines++;
        chars++;
      } else {
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
          const d = text.charCodeAt(i + 1);
          if (d >= 0xdc00 && d <= 0xdfff) i++;
        }
        chars++;
      }
    }
    if (text.length === 0) return { chars: 0, lines: 0 };
    return { chars, lines };
  }

  function shortenText(str, max) {
    const chars = Array.from(str);
    if (chars.length <= max) return str;
    return chars.slice(0, max).join('') + '…';
  }

  function buildSnippetHtml(text, start, end, lineStarts) {
    const loc = locateOffset(lineStarts, text, start);
    const li = loc.lineIndex;
    const lineStart = lineStarts[li];
    const lineEnd = getLineContentEnd(text, lineStarts, li);

    let beforeStart = Math.max(lineStart, start - 18);
    if (beforeStart > lineStart && beforeStart < start) {
      const c = text.charCodeAt(beforeStart);
      if (c >= 0xdc00 && c <= 0xdfff) beforeStart++;
    }
    let afterEnd = Math.min(lineEnd, end + 18);
    if (afterEnd > end && afterEnd < lineEnd) {
      const c = text.charCodeAt(afterEnd - 1);
      if (c >= 0xd800 && c <= 0xdbff) afterEnd--;
    }

    const before = text.slice(beforeStart, start);
    let target = text.slice(start, end);
    const after = text.slice(end, afterEnd);
    let truncated = false;
    if (target.length > 64) {
      target = target.slice(0, 64);
      const last = target.charCodeAt(target.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) target = target.slice(0, -1);
      truncated = true;
    }

    return (
      (beforeStart > lineStart ? '…' : '') +
      escapeHtml(before) +
      '<mark>' +
      escapeHtml(target) +
      (truncated ? '…' : '') +
      '</mark>' +
      escapeHtml(after) +
      (afterEnd < lineEnd ? '…' : '')
    );
  }

  /* ============================================================
   *  Boilerplate detection (Aozora legend / colophon)
   * ============================================================ */

  const LEGEND_DELIMITER_RE = /^-{20,}$/;
  const LEGEND_HEADING = 'テキスト中に現れる記号について';
  const COLOPHON_PREFIX = '底本：';

  function lineContentAt(text, lineStarts, lineIndex) {
    return text.slice(lineStarts[lineIndex], getLineContentEnd(text, lineStarts, lineIndex));
  }

  // Returns a boolean per line (0-based) that is true for lines to skip.
  function detectExcludedLines(text, lineStarts) {
    const lineCount = lineStarts.length;
    const excluded = new Array(lineCount).fill(false);

    // Front legend block: the first two lines made only of 20+ ASCII hyphens,
    // provided the standard heading appears between them.
    let firstDelimiter = -1;
    let secondDelimiter = -1;
    for (let li = 0; li < lineCount; li++) {
      if (!LEGEND_DELIMITER_RE.test(lineContentAt(text, lineStarts, li).trim())) continue;
      if (firstDelimiter < 0) {
        firstDelimiter = li;
      } else {
        secondDelimiter = li;
        break;
      }
    }
    if (firstDelimiter >= 0 && secondDelimiter > firstDelimiter) {
      const regionStart = lineStarts[firstDelimiter];
      const regionEnd = getLineContentEnd(text, lineStarts, secondDelimiter);
      if (text.slice(regionStart, regionEnd).includes(LEGEND_HEADING)) {
        for (let li = firstDelimiter; li <= secondDelimiter; li++) excluded[li] = true;
      }
    }

    // Tail colophon block: a line starting with "底本：" in the latter half.
    // Prefer a candidate preceded by two or more blank lines, then fall back to
    // the first candidate in the latter half.
    let fallbackStart = -1;
    let colophonStart = -1;
    for (let li = 0; li < lineCount; li++) {
      if (li * 2 < lineCount) continue;
      if (excluded[li]) continue;
      if (!lineContentAt(text, lineStarts, li).startsWith(COLOPHON_PREFIX)) continue;
      if (fallbackStart < 0) fallbackStart = li;
      if (
        li >= 2 &&
        lineContentAt(text, lineStarts, li - 1).trim() === '' &&
        lineContentAt(text, lineStarts, li - 2).trim() === ''
      ) {
        colophonStart = li;
        break;
      }
    }
    if (colophonStart < 0) colophonStart = fallbackStart;
    if (colophonStart >= 0) {
      for (let li = colophonStart; li < lineCount; li++) excluded[li] = true;
    }

    return excluded;
  }

  function excludedLineNumbers(excluded) {
    const lines = [];
    for (let li = 0; li < excluded.length; li++) {
      if (excluded[li]) lines.push(li + 1);
    }
    return lines;
  }

  /* ============================================================
   *  Analyzer: Aozora notation, kana, half-width, JIS X 0208
   * ============================================================ */

  function addIssue(issues, start, end, ruleId, category, severity, message) {
    issues.push({ start, end, ruleId, category, severity, message });
  }

  function isKanjiLike(cp) {
    return (
      (cp >= 0x4e00 && cp <= 0x9fff) ||
      (cp >= 0x3400 && cp <= 0x4dbf) ||
      (cp >= 0xf900 && cp <= 0xfaff) ||
      (cp >= 0x20000 && cp <= 0x2ebef) ||
      cp === 0x3005 || // 々
      cp === 0x3006 || // 〆
      cp === 0x3007 // 〇
    );
  }

  function consumeRubyAt(text, open, issues) {
    const n = text.length;
    let j = open + 1;
    while (j < n && text[j] !== '》' && text[j] !== '《' && text[j] !== '\n' && text[j] !== '\r') j++;

    if (j >= n || isNewlineChar(text[j])) {
      addIssue(issues, open, open + 1, 'ruby.unclosed', 'ruby', 'error', 'ルビの開始「《」に対応する「》」がありません。');
      return open + 1;
    }
    if (text[j] === '《') {
      addIssue(issues, open, open + 1, 'ruby.nested', 'ruby', 'error', '「《」が入れ子になっています。対応する「》」がありません。');
      return open + 1;
    }
    // text[j] === '》'
    if (j === open + 1) {
      addIssue(issues, open, j + 1, 'ruby.empty', 'ruby', 'error', 'ルビが空です。「《》」の中にルビを入れてください。');
    }
    return j + 1;
  }

  function scanStructure(text, issues) {
    const n = text.length;
    let i = 0;

    while (i < n) {
      const ch = text[i];

      // Note: ［＃ ... ］
      if (ch === '［' && text[i + 1] === '＃') {
        let j = i + 2;
        while (j < n && text[j] !== '］' && text[j] !== '\n' && text[j] !== '\r') j++;
        if (text[j] === '］') {
          i = j + 1;
          continue;
        }
        let hasHalfClose = false;
        for (let k = i + 2; k < j; k++) {
          if (text[k] === ']') {
            hasHalfClose = true;
            break;
          }
        }
        if (hasHalfClose) {
          addIssue(issues, i, i + 2, 'note.unclosed', 'note', 'error', '注記の開始「［＃」が全角の「］」で閉じられていません。半角の「]」が見つかりました。');
        } else {
          addIssue(issues, i, i + 2, 'note.unclosed', 'note', 'error', '注記の開始「［＃」に対応する「］」がありません。');
        }
        i += 2;
        continue;
      }

      if (ch === '］') {
        addIssue(issues, i, i + 1, 'note.stray-close', 'note', 'error', '対応する「［＃」がない注記の閉じ記号「］」です。');
        i++;
        continue;
      }

      // Explicit ruby base: ｜base《ruby》
      if (ch === '｜') {
        let k = i + 1;
        while (k < n && text[k] !== '《' && text[k] !== '\n' && text[k] !== '\r') k++;
        if (k >= n || isNewlineChar(text[k])) {
          addIssue(issues, i, i + 1, 'ruby.bar-unmatched', 'ruby', 'error', 'ルビ指定の「｜」に対応する「《…》」がありません。');
          i++;
          continue;
        }
        if (k === i + 1) {
          addIssue(issues, i, i + 1, 'ruby.empty-base', 'ruby', 'error', '「｜」の直後にルビの対象（親文字）がありません。');
        } else {
          for (let p = i + 1; p < k; p++) {
            if (text[p] === '》') {
              addIssue(issues, p, p + 1, 'ruby.stray-close', 'ruby', 'error', '対応する「《」がないルビの閉じ記号「》」です。');
            } else if (text[p] === '］') {
              addIssue(issues, p, p + 1, 'note.stray-close', 'note', 'error', '対応する「［＃」がない注記の閉じ記号「］」です。');
            }
          }
        }
        i = consumeRubyAt(text, k, issues);
        continue;
      }

      // Implicit ruby base (kanji): 漢字《ruby》
      if (ch === '《') {
        const prev = codePointBefore(text, i);
        if (!isKanjiLike(prev)) {
          addIssue(issues, i, i + 1, 'ruby.missing-base', 'ruby', 'warning', '「《」の直前にルビの対象となる漢字がありません。漢字以外にルビを振る場合は「｜」で開始してください。');
        }
        i = consumeRubyAt(text, i, issues);
        continue;
      }

      if (ch === '》') {
        addIssue(issues, i, i + 1, 'ruby.stray-close', 'ruby', 'error', '対応する「《」がないルビの閉じ記号「》」です。');
        i++;
        continue;
      }

      // Malformed note openers made with half-width characters: [# / [＃ / ［#
      if ((ch === '[' || ch === '［') && (text[i + 1] === '＃' || text[i + 1] === '#')) {
        const pair = text.slice(i, i + 2);
        let message;
        if (pair === '[#') {
          message = '注記の開始「[#」が半角になっています。全角の「［＃」に統一してください。';
        } else if (pair === '[＃') {
          message = '注記の開始括弧が半角の「[」になっています。全角の「［＃」に統一してください。';
        } else {
          message = '注記の番号記号が半角の「#」になっています。全角の「［＃」に統一してください。';
        }
        addIssue(issues, i, i + 2, 'note.malformed-open', 'note', 'info', message);

        let j = i + 2;
        while (j < n && text[j] !== '］' && text[j] !== ']' && text[j] !== '\n' && text[j] !== '\r') j++;
        if (j < n && (text[j] === '］' || text[j] === ']')) i = j + 1;
        else i += 2;
        continue;
      }

      i++;
    }
  }

  const TARGET_KANA = { 'へ': 'h', 'べ': 'h', 'ぺ': 'h', 'ヘ': 'k', 'ベ': 'k', 'ペ': 'k' };
  const KANA_LOOKALIKE = { 'へ': 'ヘ', 'べ': 'ベ', 'ぺ': 'ペ', 'ヘ': 'へ', 'ベ': 'べ', 'ペ': 'ぺ' };

  function isHiraganaKanaCode(cp) {
    return (cp >= 0x3041 && cp <= 0x3096) || (cp >= 0x309d && cp <= 0x309f);
  }

  function isKatakanaKanaCode(cp) {
    // Excludes U+30FB (・) and U+30FC (ー); the prolonged sound mark is neutral inside a run.
    return (cp >= 0x30a1 && cp <= 0x30fa) || (cp >= 0x30fd && cp <= 0x30ff);
  }

  function isKanaRunCode(cp) {
    return isHiraganaKanaCode(cp) || isKatakanaKanaCode(cp) || cp === 0x30fc;
  }

  function addKanaMixedIssue(issues, pos, ch) {
    const kind = TARGET_KANA[ch];
    const other = KANA_LOOKALIKE[ch];
    const selfKind = kind === 'h' ? 'ひらがな' : 'カタカナ';
    const otherKind = kind === 'h' ? 'カタカナ' : 'ひらがな';
    addIssue(
      issues, pos, pos + 1, 'kana.mixed', 'kana', 'warning',
      '周囲に' + otherKind + 'が混ざる中で、' + selfKind + '「' + ch + '」が使われています。' + otherKind + '「' + other + '」の誤りではないか確認してください。'
    );
  }

  function scriptOfRunChar(ch) {
    if (ch === 'ー') return 'n';
    if (TARGET_KANA[ch]) return TARGET_KANA[ch];
    const cp = ch.codePointAt(0);
    if (isHiraganaKanaCode(cp)) return 'h';
    if (isKatakanaKanaCode(cp)) return 'k';
    return null;
  }

  function scanKana(text, issues, marks) {
    const n = text.length;
    let i = 0;

    while (i < n) {
      const first = readCodePointAt(text, i);
      if (!isKanaRunCode(first.cp)) {
        i += first.len;
        continue;
      }

      const runStart = i;
      let j = i;
      while (j < n) {
        const info = readCodePointAt(text, j);
        if (!isKanaRunCode(info.cp)) break;
        j += info.len;
      }
      const runEnd = j;

      // Examine every lookalike kana using its nearest proper kana neighbours.
      // Particles such as は + ベッド or コンピュータ + へ are not treated as mixed words.
      for (let p = runStart; p < runEnd; p++) {
        const ch = text[p];
        const kind = TARGET_KANA[ch];
        if (!kind) continue;

        let prevScript = null;
        for (let q = p - 1; q >= runStart; q--) {
          const s = scriptOfRunChar(text[q]);
          if (s && s !== 'n') {
            prevScript = s;
            break;
          }
        }
        let nextScript = null;
        for (let q = p + 1; q < runEnd; q++) {
          const s = scriptOfRunChar(text[q]);
          if (s && s !== 'n') {
            nextScript = s;
            break;
          }
        }

        if (kind === 'h') {
          if (ch === 'へ') {
            // へ followed (possibly after ー) by katakana: e.g. へリコプター
            // A trailing へ after katakana is treated as the particle (コンピュータへ).
            if (nextScript === 'k') addKanaMixedIssue(issues, p, ch);
          } else if (prevScript === 'k' || nextScript === 'k') {
            // べ / ぺ touching katakana: e.g. べッド, ぺこぺこ
            addKanaMixedIssue(issues, p, ch);
          }
        } else {
          if (ch === 'ヘ' && prevScript === 'k' && nextScript === null) {
            // Trailing ヘ after katakana is likely the particle へ: e.g. コンピュータヘ
            addIssue(
              issues, p, p + 1, 'kana.particle', 'kana', 'warning',
              'カタカナ「ヘ」が助詞のような位置にあります。ひらがな「へ」の誤りではないか確認してください。'
            );
          } else if (prevScript !== 'k' && (nextScript === 'h' || (prevScript === 'h' && nextScript !== 'k'))) {
            // ベ / ペ / ヘ inside or at the end of a hiragana word: e.g. 食ベる, ペこぺこ
            addKanaMixedIssue(issues, p, ch);
          }
        }
      }

      // Identification marks for every へ・べ・ぺ / ヘ・ベ・ペ occurrence.
      for (let p = runStart; p < runEnd; p++) {
        const kind = TARGET_KANA[text[p]];
        if (kind) marks.push({ start: p, end: p + 1, cls: kind === 'h' ? 'kana-h' : 'kana-k' });
      }

      i = runEnd;
    }
  }

  function isAsciiAlnumCode(c) {
    return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  }

  function scanHalfWidth(text, issues) {
    const n = text.length;
    let i = 0;

    while (i < n) {
      const c = text.charCodeAt(i);

      if (isAsciiAlnumCode(c)) {
        let j = i + 1;
        while (j < n && isAsciiAlnumCode(text.charCodeAt(j))) j++;
        const run = text.slice(i, j);
        addIssue(
          issues, i, j, 'half.alnum', 'half', 'warning',
          '半角英数字「' + shortenText(run, 24) + '」が使われています。全角表記に統一するか確認してください。'
        );
        i = j;
        continue;
      }

      if (c >= 0xff61 && c <= 0xff9f) {
        let j = i + 1;
        while (j < n && text.charCodeAt(j) >= 0xff61 && text.charCodeAt(j) <= 0xff9f) j++;
        const run = text.slice(i, j);
        let onlyPunct = true;
        for (let k = 0; k < run.length; k++) {
          const cc = run.charCodeAt(k);
          if (cc < 0xff61 || cc > 0xff65) {
            onlyPunct = false;
            break;
          }
        }
        const message = onlyPunct
          ? '半角のカナ記号・句読点「' + run + '」が使われています。全角に統一してください。'
          : '半角カタカナ「' + shortenText(run, 20) + '」が使われています。全角カタカナに統一してください。';
        addIssue(issues, i, j, 'half.kana', 'half', 'warning', message);
        i = j;
        continue;
      }

      if (c === 0x20) {
        let j = i + 1;
        while (j < n && text.charCodeAt(j) === 0x20) j++;
        const len = j - i;
        const message = len === 1
          ? '半角スペースが使われています。全角スペースや字下げのルールを確認してください。'
          : '半角スペースが' + len + '個続いています。全角スペースや字下げのルールを確認してください。';
        addIssue(issues, i, j, 'half.space', 'half', 'warning', message);
        i = j;
        continue;
      }

      i++;
    }
  }

  function isJisAllowed(cp) {
    if (cp === 0x09 || cp === 0x0a || cp === 0x0d) return true;
    if (cp > 0xffff) return false;
    if (JIS_ALIASES.has(cp)) return true;
    return bitIsSet(JIS_BITS, cp);
  }

  function isInvisibleForMessage(cp) {
    return (
      cp <= 0x20 ||
      (cp >= 0x7f && cp <= 0x9f) ||
      (cp >= 0x0300 && cp <= 0x036f) ||
      (cp >= 0x1ab0 && cp <= 0x1aff) ||
      (cp >= 0x1dc0 && cp <= 0x1dff) ||
      (cp >= 0x200b && cp <= 0x200f) ||
      (cp >= 0x202a && cp <= 0x202e) ||
      (cp >= 0x2060 && cp <= 0x206f) ||
      (cp >= 0x20d0 && cp <= 0x20ff) ||
      (cp >= 0xd800 && cp <= 0xdfff) ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      (cp >= 0xfe20 && cp <= 0xfe2f) ||
      cp === 0xfeff ||
      cp === 0x00a0 ||
      cp === 0x3099 ||
      cp === 0x309a
    );
  }

  function codePointHex(cp) {
    return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
  }

  function scanJis(text, issues) {
    const n = text.length;
    let i = 0;

    while (i < n) {
      const info = readCodePointAt(text, i);
      if (isJisAllowed(info.cp)) {
        i += info.len;
        continue;
      }

      // Collect a run of consecutive characters that are not in JIS X 0208.
      const runStart = i;
      const runItems = [];
      let j = i;
      while (j < n) {
        const item = readCodePointAt(text, j);
        if (isJisAllowed(item.cp)) break;
        runItems.push(item.cp);
        j += item.len;
      }

      const unique = new Map();
      let allCp932 = true;
      for (const cp of runItems) {
        const cp932ok = bitIsSet(CP932_BITS, cp);
        if (!cp932ok) allCp932 = false;
        if (!unique.has(cp)) unique.set(cp, cp932ok);
      }

      const tokens = [];
      let shownCount = 0;
      for (const [cp, cp932ok] of unique) {
        if (shownCount >= 6) break;
        const suffix = cp932ok ? '・CP932拡張' : '';
        if (isInvisibleForMessage(cp)) {
          tokens.push(codePointHex(cp) + (cp932ok ? '（CP932拡張）' : ''));
        } else {
          tokens.push('「' + String.fromCodePoint(cp) + '」（' + codePointHex(cp) + suffix + '）');
        }
        shownCount++;
      }
      let list = tokens.join('、');
      if (unique.size > shownCount) list += ' ほか' + (unique.size - shownCount) + '文字';

      const message = allCp932
        ? 'JIS X 0208には含まれませんが、Windows拡張（CP932）では表現できる文字です：' + list + '。環境依存文字のため、使用するか確認してください。'
        : 'Shift_JIS（JIS X 0208）に含まれない文字です：' + list + '。';

      addIssue(issues, runStart, j, 'jis.outside', 'jis', 'warning', message);
      i = j;
    }
  }

  function analyzeText(text, options) {
    const opts = options || {};
    const excludeBoilerplate = opts.excludeBoilerplate === true;
    const categories = opts.categories || null;
    const severities = opts.severities || null;
    const lineStarts = buildLineStarts(text);
    const issues = [];
    const kanaMarks = [];

    scanStructure(text, issues);
    scanKana(text, issues, kanaMarks);
    scanHalfWidth(text, issues);
    scanJis(text, issues);

    const excluded = excludeBoilerplate
      ? detectExcludedLines(text, lineStarts)
      : new Array(lineStarts.length).fill(false);
    const kanaEnabled = !categories || categories.kana !== false;

    for (let i = issues.length - 1; i >= 0; i--) {
      const it = issues[i];
      const lineIndex = lineIndexForOffset(lineStarts, it.start);
      if (
        excluded[lineIndex] ||
        (categories && categories[it.category] === false) ||
        (severities && severities[it.severity] === false)
      ) {
        issues.splice(i, 1);
      }
    }
    for (let i = kanaMarks.length - 1; i >= 0; i--) {
      const lineIndex = lineIndexForOffset(lineStarts, kanaMarks[i].start);
      if (excluded[lineIndex] || !kanaEnabled) kanaMarks.splice(i, 1);
    }

    issues.sort((a, b) => a.start - b.start || a.end - b.end || SEV_RANK[a.severity] - SEV_RANK[b.severity]);

    for (let idx = 0; idx < issues.length; idx++) {
      const it = issues[idx];
      it.id = idx;
      const loc = locateOffset(lineStarts, text, it.start);
      it.line = loc.line;
      it.col = loc.col;
      it.snippetHtml = buildSnippetHtml(text, it.start, it.end, lineStarts);
    }

    return {
      issues,
      kanaMarks,
      lineStarts,
      excludedLines: excludedLineNumbers(excluded)
    };
  }

  /* ============================================================
   *  Decoding (UTF-8 / Shift_JIS)
   * ============================================================ */

  function stripBom(text) {
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }

  function countReplacement(text) {
    let count = 0;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 0xfffd) count++;
    }
    return count;
  }

  function hasNonAsciiByte(bytes) {
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] >= 0x80) return true;
    }
    return false;
  }

  function decodeBytes(bytes, mode) {
    const auto = mode === 'auto';

    if (auto) {
      const hasUtf8Bom =
        bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;

      if (hasUtf8Bom) {
        const text = stripBom(new TextDecoder('utf-8').decode(bytes));
        const replacements = countReplacement(text);
        return {
          text,
          encoding: 'utf-8',
          label: replacements ? 'UTF-8（BOM付き・不正なバイトを置換）' : 'UTF-8（BOM付き）',
          replacements,
          error: replacements > 0
        };
      }

      try {
        const text = stripBom(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        return {
          text,
          encoding: 'utf-8',
          label: hasNonAsciiByte(bytes) ? 'UTF-8（自動判別）' : 'UTF-8 / ASCII（自動判別）',
          replacements: 0,
          error: false
        };
      } catch (e) {
        // Not valid UTF-8; try Shift_JIS below.
      }

      try {
        const text = stripBom(new TextDecoder('shift_jis', { fatal: true }).decode(bytes));
        return {
          text,
          encoding: 'shift_jis',
          label: 'Shift_JIS（自動判別）',
          replacements: 0,
          error: false
        };
      } catch (e) {
        // Both strict decoders failed; fall back to the one with fewer broken characters.
      }

      const utfText = stripBom(new TextDecoder('utf-8').decode(bytes));
      const sjisText = stripBom(new TextDecoder('shift_jis').decode(bytes));
      const utfCount = countReplacement(utfText);
      const sjisCount = countReplacement(sjisText);
      const useUtf8 = utfCount < sjisCount;
      const text = useUtf8 ? utfText : sjisText;
      const replacements = useUtf8 ? utfCount : sjisCount;
      return {
        text,
        encoding: useUtf8 ? 'utf-8' : 'shift_jis',
        label: (useUtf8 ? 'UTF-8' : 'Shift_JIS') + '（一部判別できませんでした）',
        replacements,
        error: replacements > 0
      };
    }

    const encoding = mode === 'utf-8' ? 'utf-8' : 'shift_jis';
    const text = stripBom(new TextDecoder(encoding).decode(bytes));
    const replacements = countReplacement(text);
    const base = encoding === 'utf-8' ? 'UTF-8' : 'Shift_JIS';
    return {
      text,
      encoding,
      label: base + (replacements ? '（不正なバイトを置換）' : '（手動）'),
      replacements,
      error: replacements > 0
    };
  }

  window.__aozoraCore = {
    analyzeText,
    detectExcludedLines,
    decodeBytes,
    buildLineStarts,
    locateOffset,
    getLineContentEnd,
    textStats,
    escapeHtml,
    shortenText,
    isJisAllowed,
    SEV_LABEL,
    SEV_RANK,
    CATEGORY_LABEL,
    CATEGORY_ORDER
  };
})();
