(function () {
  'use strict';

  const core = window.__aozoraCore;
  const analyzeText = core.analyzeText;
  const decodeBytes = core.decodeBytes;
  const buildLineStarts = core.buildLineStarts;
  const getLineContentEnd = core.getLineContentEnd;
  const textStats = core.textStats;
  const escapeHtml = core.escapeHtml;
  const SEV_LABEL = core.SEV_LABEL;
  const CATEGORY_LABEL = core.CATEGORY_LABEL;
  const CATEGORY_ORDER = core.CATEGORY_ORDER;

  const $ = (id) => document.getElementById(id);

  const els = {
    html: document.documentElement,
    inputCard: $('inputCard'),
    dropzone: $('dropzone'),
    inputText: $('inputText'),
    excludeBoilerplate: $('excludeBoilerplate'),
    detectCategories: $('detectCategories'),
    detectSeverities: $('detectSeverities'),
    encodingSelect: $('encodingSelect'),
    fileInput: $('fileInput'),
    pickFileBtn: $('pickFileBtn'),
    fileInfo: $('fileInfo'),
    checkBtn: $('checkBtn'),
    clearBtn: $('clearBtn'),
    counts: $('counts'),
    inputError: $('inputError'),
    fileNotice: $('fileNotice'),
    results: $('results'),
    resultsBody: $('resultsBody'),
    staleBanner: $('staleBanner'),
    resultStatus: $('resultStatus'),
    stats: $('stats'),
    statAll: $('statAll'),
    statError: $('statError'),
    statWarning: $('statWarning'),
    statInfo: $('statInfo'),
    highlightView: $('highlightView'),
    issuesList: $('issuesList'),
    issuesShown: $('issuesShown'),
    prevIssue: $('prevIssue'),
    nextIssue: $('nextIssue'),
    navPos: $('navPos'),
    themeToggle: $('themeToggle'),
    toast: $('toast')
  };

  const state = {
    bytes: null,
    fileName: null,
    fileSize: 0,
    encodingMode: 'auto',
    excludeBoilerplate: true,
    categories: { ruby: true, note: true, kana: true, half: true, jis: true },
    severities: { error: true, warning: true, info: true },
    encoding: null,
    encodingLabel: '',
    replacements: 0,
    lastDecodedText: null,
    edited: false,
    issues: [],
    kanaMarks: [],
    lineStarts: [],
    checkedText: '',
    checkedExcludeBoilerplate: true,
    selectedId: null,
    stale: false
  };

  let toastTimer = null;
  let flashTimer = null;
  let dragDepth = 0;

  /* ============================================================
   *  Small helpers
   * ============================================================ */

  function formatNumber(n) {
    return Number(n).toLocaleString('ja-JP');
  }

  function formatBytes(n) {
    if (n < 1024) return n + ' B';
    const kb = n / 1024;
    if (kb < 1024) return (kb < 10 ? kb.toFixed(1) : formatNumber(Math.round(kb))) + ' KB';
    return (kb / 1024).toFixed(2) + ' MB';
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function showToast(message, duration) {
    els.toast.textContent = message;
    els.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, duration || 2600);
  }

  function renderMessage(el, kind, text) {
    el.innerHTML = '<span class="msg-kicker">' + (kind === 'error' ? 'ERROR' : 'NOTICE') + '</span><span>' + escapeHtml(text) + '</span>';
    el.hidden = false;
  }

  function clearMessage(el) {
    el.hidden = true;
    el.innerHTML = '';
  }

  function setInputError(text) {
    renderMessage(els.inputError, 'error', text);
  }

  function clearInputError() {
    clearMessage(els.inputError);
  }

  function setFileNotice(text) {
    renderMessage(els.fileNotice, 'warning', text);
  }

  function clearFileNotice() {
    clearMessage(els.fileNotice);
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

  /* ============================================================
   *  Input area state
   * ============================================================ */

  function updateCounts() {
    const stats = textStats(els.inputText.value);
    els.counts.textContent = formatNumber(stats.chars) + ' 文字 · ' + formatNumber(stats.lines) + ' 行';
  }

  function updateButtons() {
    const hasText = els.inputText.value.length > 0;
    els.checkBtn.disabled = !hasText;
    els.clearBtn.disabled = !hasText && !state.fileName;
  }

  function updateEncodingSelectState() {
    const canSelect = !!state.bytes && !state.edited;
    els.encodingSelect.disabled = !canSelect;
    if (canSelect) {
      els.encodingSelect.title = '読み込んだファイルを選んだ文字コードで再デコードします';
    } else if (state.bytes && state.edited) {
      els.encodingSelect.title = 'テキストを編集したため文字コードを切り替えられません';
    } else {
      els.encodingSelect.title = 'ファイルを読み込むと選択できます';
    }
  }

  function updateFileInfo() {
    if (!state.fileName) {
      els.fileInfo.innerHTML = '<span class="meta-hint">ファイル未選択 — 貼り付けのみでもチェックできます</span>';
      updateEncodingSelectState();
      return;
    }

    let html =
      '<span class="file-chip">' +
      '<span class="file-name" title="' + escapeHtml(state.fileName) + '">' + escapeHtml(state.fileName) + '</span>' +
      '<span class="file-meta">' + formatBytes(state.fileSize) + '</span>' +
      '</span>';

    if (state.encodingLabel) {
      html += '<span class="enc-badge">' + escapeHtml(state.encodingLabel) + '</span>';
    }
    if (state.edited) {
      html += '<span class="badge-soft">編集済み</span>';
    }
    els.fileInfo.innerHTML = html;
    updateEncodingSelectState();
  }

  /* ============================================================
   *  Results lifecycle
   * ============================================================ */

  function setStale(flag) {
    state.stale = !!flag;
    els.results.classList.toggle('is-stale', state.stale);
    els.staleBanner.hidden = !state.stale;
    try {
      els.resultsBody.inert = state.stale;
    } catch (e) {
      if (state.stale) els.resultsBody.setAttribute('aria-hidden', 'true');
      else els.resultsBody.removeAttribute('aria-hidden');
    }
  }

  function hideResults() {
    state.issues = [];
    state.kanaMarks = [];
    state.lineStarts = [];
    state.checkedText = '';
    state.selectedId = null;
    state.stale = false;

    els.results.hidden = true;
    els.results.classList.remove('is-stale');
    els.staleBanner.hidden = true;
    try {
      els.resultsBody.inert = false;
    } catch (e) {
      els.resultsBody.removeAttribute('aria-hidden');
    }

    els.highlightView.innerHTML = '';
    els.issuesList.innerHTML = '';
    els.issuesShown.textContent = '';
    els.navPos.textContent = '– / 0';
    els.resultStatus.textContent = '';
    els.resultStatus.className = 'status-pill';
    els.prevIssue.disabled = true;
    els.nextIssue.disabled = true;
    els.issuesList.scrollTop = 0;
    els.highlightView.scrollTop = 0;
    updateFilterCounts();
  }

  function getFilteredIssues() {
    return state.issues.filter(function (it) {
      return state.categories[it.category] !== false && state.severities[it.severity] !== false;
    });
  }

  function issueClass(it) {
    if (it.severity === 'info') return 'm-info';
    return 'm-' + it.category;
  }

  function buildMarks(issues, kanaMarks) {
    const marks = [];
    let key = 0;

    for (let i = 0; i < issues.length; i++) {
      const it = issues[i];
      marks.push({
        key: 'k' + key++,
        start: it.start,
        end: it.end,
        cls: ['hl-seg', issueClass(it)],
        issueId: it.id,
        title: SEV_LABEL[it.severity] + '：' + it.message
      });
    }

    for (let i = 0; i < kanaMarks.length; i++) {
      const km = kanaMarks[i];
      marks.push({
        key: 'k' + key++,
        start: km.start,
        end: km.end,
        cls: ['hl-seg', km.cls],
        issueId: null,
        title: km.cls === 'kana-h' ? 'ひらがな「へ・べ・ぺ」の識別' : 'カタカナ「ヘ・ベ・ペ」の識別'
      });
    }

    return marks;
  }

  function renderLineWithMarks(text, ls, le, lineMarks) {
    const events = [];
    for (let i = 0; i < lineMarks.length; i++) {
      const item = lineMarks[i];
      events.push({ pos: item.a, type: -1, mark: item.mark });
      events.push({ pos: item.b, type: 1, mark: item.mark });
    }
    events.sort(function (x, y) {
      return x.pos - y.pos || x.type - y.type;
    });

    const active = new Map();
    const parts = [];
    let prev = 0;
    let idx = 0;

    function emit(from, to) {
      if (to <= from) return;
      if (active.size === 0) {
        parts.push(escapeHtml(text.slice(ls + from, ls + to)));
        return;
      }

      const cls = ['hl-seg'];
      const seenCls = new Set(cls);
      const ids = [];
      const seenIds = new Set();
      const titles = [];
      const seenTitles = new Set();

      active.forEach(function (mark) {
        for (let c = 0; c < mark.cls.length; c++) {
          const name = mark.cls[c];
          if (!seenCls.has(name)) {
            seenCls.add(name);
            cls.push(name);
          }
        }
        if (mark.issueId !== null && mark.issueId !== undefined && !seenIds.has(mark.issueId)) {
          seenIds.add(mark.issueId);
          ids.push(mark.issueId);
        }
        if (mark.title && !seenTitles.has(mark.title)) {
          seenTitles.add(mark.title);
          titles.push(mark.title);
        }
      });

      let attrs = ' class="' + cls.join(' ') + '"';
      if (ids.length) attrs += ' data-issue-ids="' + ids.join(' ') + '"';
      if (titles.length) attrs += ' title="' + escapeHtml(titles.join(' / ')) + '"';

      parts.push('<span' + attrs + '>' + escapeHtml(text.slice(ls + from, ls + to)) + '</span>');
    }

    while (idx < events.length) {
      const pos = events[idx].pos;
      emit(prev, pos);
      while (idx < events.length && events[idx].pos === pos && events[idx].type === -1) {
        active.delete(events[idx].mark.key);
        idx++;
      }
      while (idx < events.length && events[idx].pos === pos && events[idx].type === 1) {
        active.set(events[idx].mark.key, events[idx].mark);
        idx++;
      }
      prev = pos;
    }
    emit(prev, le - ls);
    return parts.join('');
  }

  function renderHighlight(text, issues, kanaMarks, lineStarts) {
    const marks = buildMarks(issues, kanaMarks);
    const lineCount = lineStarts.length;
    const perLine = new Array(lineCount);

    for (let mi = 0; mi < marks.length; mi++) {
      const mark = marks[mi];
      if (mark.end <= mark.start) continue;
      const sLine = lineIndexForOffset(lineStarts, mark.start);
      const eLine = lineIndexForOffset(lineStarts, Math.max(mark.start, mark.end - 1));
      for (let li = sLine; li <= eLine; li++) {
        const ls = lineStarts[li];
        const le = getLineContentEnd(text, lineStarts, li);
        if (le <= ls) continue;
        const a = Math.max(mark.start, ls) - ls;
        const b = Math.min(mark.end, le) - ls;
        if (b <= a) continue;
        if (!perLine[li]) perLine[li] = [];
        perLine[li].push({ a: a, b: b, mark: mark });
      }
    }

    const out = [];
    for (let li = 0; li < lineCount; li++) {
      const ls = lineStarts[li];
      const le = getLineContentEnd(text, lineStarts, li);
      const lineMarks = perLine[li];
      const html = lineMarks
        ? renderLineWithMarks(text, ls, le, lineMarks)
        : escapeHtml(text.slice(ls, le));
      out.push(
        '<div class="hl-line" data-line="' + (li + 1) + '">' +
        '<span class="hl-ln" aria-hidden="true">' + (li + 1) + '</span>' +
        '<span class="hl-code">' + html + '</span>' +
        '</div>'
      );
    }

    els.highlightView.innerHTML = out.join('');
    const digits = String(lineCount).length;
    els.highlightView.style.setProperty('--gutter', (Math.max(3, digits) * 8 + 26) + 'px');
    els.highlightView.scrollTop = 0;
  }

  function issueHtml(it) {
    const selected = it.id === state.selectedId;
    return (
      '<button type="button" class="issue sev-' + it.severity + (selected ? ' is-selected' : '') + '" data-id="' + it.id + '">' +
      '<span class="issue-top">' +
      '<span class="sev-badge"><span class="sev-dot" aria-hidden="true"></span>' + SEV_LABEL[it.severity] + '</span>' +
      '<span class="issue-cat">' + CATEGORY_LABEL[it.category] + '</span>' +
      '<span class="issue-pos">L' + it.line + ':' + it.col + '</span>' +
      '</span>' +
      '<span class="issue-snippet">' + it.snippetHtml + '</span>' +
      '<span class="issue-msg">' + escapeHtml(it.message) + '</span>' +
      '</button>'
    );
  }

  function severitySelectionState() {
    const enabled = [];
    if (state.severities.error) enabled.push('error');
    if (state.severities.warning) enabled.push('warning');
    if (state.severities.info) enabled.push('info');
    if (enabled.length === 3) return 'all';
    if (enabled.length === 1) return enabled[0];
    return 'custom';
  }

  function updateFilterButtons() {
    const current = severitySelectionState();
    const buttons = els.stats.querySelectorAll('.stat');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      const active = btn.dataset.sev === current;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function updateNav() {
    const filtered = getFilteredIssues();
    const total = filtered.length;
    const disabled = total === 0 || state.stale;
    els.prevIssue.disabled = disabled;
    els.nextIssue.disabled = disabled;

    if (!total) {
      els.navPos.textContent = '– / 0';
      return;
    }
    const idx = filtered.findIndex(function (it) {
      return it.id === state.selectedId;
    });
    els.navPos.textContent = (idx >= 0 ? idx + 1 : '–') + ' / ' + formatNumber(total);
  }

  function renderIssues() {
    const filtered = getFilteredIssues();

    if (!state.issues.length) {
      els.issuesShown.textContent = '';
    } else if (filtered.length === state.issues.length) {
      els.issuesShown.textContent = formatNumber(filtered.length) + '件';
    } else {
      els.issuesShown.textContent = formatNumber(filtered.length) + ' / ' + formatNumber(state.issues.length) + '件';
    }

    updateFilterButtons();

    if (state.issues.length === 0) {
      els.issuesList.innerHTML =
        '<div class="empty-state">' +
        '<p class="empty-kicker">NO ISSUES</p>' +
        '<h4>問題は見つかりませんでした</h4>' +
        '<p class="empty-desc">設定したルールに該当する箇所はありませんでした。本文のハイライトも確認できます。</p>' +
        '</div>';
    } else if (filtered.length === 0) {
      els.issuesList.innerHTML =
        '<div class="empty-state">' +
        '<p class="empty-kicker">NO MATCH</p>' +
        '<h4>条件に合う問題はありません</h4>' +
        '<p class="empty-desc">上のカードや「問題の種類」「警告レベル」のチップを変更して、絞り込みを解除してください。</p>' +
        '</div>';
    } else {
      const html = [];
      for (let i = 0; i < filtered.length; i++) html.push(issueHtml(filtered[i]));
      els.issuesList.innerHTML = html.join('');
    }

    updateNav();
  }

  function updateFilterCounts() {
    const counts = { ruby: 0, note: 0, kana: 0, half: 0, jis: 0, error: 0, warning: 0, info: 0 };
    for (let i = 0; i < state.issues.length; i++) {
      const it = state.issues[i];
      if (it.category in counts) counts[it.category]++;
      if (it.severity in counts) counts[it.severity]++;
    }
    const nodes = document.querySelectorAll('[data-count-category], [data-count-severity]');
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const key = node.hasAttribute('data-count-category')
        ? node.getAttribute('data-count-category')
        : node.getAttribute('data-count-severity');
      node.textContent = formatNumber(counts[key] || 0);
    }
  }

  function updateSummary() {
    updateFilterCounts();
    const counts = { error: 0, warning: 0, info: 0 };
    for (let i = 0; i < state.issues.length; i++) counts[state.issues[i].severity]++;
    const total = state.issues.length;

    els.statAll.textContent = formatNumber(total);
    els.statError.textContent = formatNumber(counts.error);
    els.statWarning.textContent = formatNumber(counts.warning);
    els.statInfo.textContent = formatNumber(counts.info);

    if (total === 0) {
      els.resultStatus.className = 'status-pill is-ok';
      els.resultStatus.innerHTML = '<span class="status-dot" aria-hidden="true"></span><span>問題は見つかりませんでした</span>';
      return;
    }

    let stateClass = 'is-warn';
    if (counts.error > 0) stateClass = 'is-error';
    const text =
      formatNumber(total) + '件を検出しました（エラー ' + formatNumber(counts.error) +
      '・注意 ' + formatNumber(counts.warning) + '・情報 ' + formatNumber(counts.info) + '）';
    els.resultStatus.className = 'status-pill ' + stateClass;
    els.resultStatus.innerHTML = '<span class="status-dot" aria-hidden="true"></span><span>' + escapeHtml(text) + '</span>';
  }

  function filteredKanaMarks() {
    return state.categories.kana === false ? [] : state.kanaMarks;
  }

  function renderFilteredHighlight(preserveScroll) {
    const prevScroll = preserveScroll ? els.highlightView.scrollTop : 0;
    renderHighlight(state.checkedText, getFilteredIssues(), filteredKanaMarks(), state.lineStarts);
    if (preserveScroll) els.highlightView.scrollTop = prevScroll;
  }

  function applyFilterChange() {
    if (state.stale) return;
    const filtered = getFilteredIssues();
    state.selectedId = filtered.length ? filtered[0].id : null;
    renderFilteredHighlight(true);
    renderIssues();
  }

  function scrollToIssue(id) {
    const view = els.highlightView;
    const old = view.querySelectorAll('.hl-seg.is-flash');
    for (let i = 0; i < old.length; i++) old[i].classList.remove('is-flash');

    const targets = view.querySelectorAll('[data-issue-ids~="' + id + '"]');
    if (!targets.length) return;
    for (let i = 0; i < targets.length; i++) targets[i].classList.add('is-flash');

    const first = targets[0];
    const viewRect = view.getBoundingClientRect();
    const targetRect = first.getBoundingClientRect();
    const desired = view.scrollTop + (targetRect.top - viewRect.top) - Math.max(24, view.clientHeight * 0.32);
    view.scrollTo({ top: Math.max(0, desired), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });

    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () {
      for (let i = 0; i < targets.length; i++) targets[i].classList.remove('is-flash');
    }, 1750);
  }

  function selectIssue(id, options) {
    if (state.stale) return;
    let found = null;
    for (let i = 0; i < state.issues.length; i++) {
      if (state.issues[i].id === id) {
        found = state.issues[i];
        break;
      }
    }
    if (!found) return;

    state.selectedId = id;
    const buttons = els.issuesList.querySelectorAll('.issue');
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('is-selected', Number(buttons[i].dataset.id) === id);
    }
    updateNav();
    if (options && options.scroll) scrollToIssue(id);
  }

  function goIssue(delta) {
    if (state.stale) return;
    const list = getFilteredIssues();
    if (!list.length) return;

    let idx = list.findIndex(function (it) {
      return it.id === state.selectedId;
    });
    if (idx === -1) idx = delta > 0 ? 0 : list.length - 1;
    else idx = (idx + delta + list.length) % list.length;

    const target = list[idx];
    selectIssue(target.id, { scroll: true });

    const btn = els.issuesList.querySelector('.issue[data-id="' + target.id + '"]');
    if (btn) {
      btn.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  }

  /* ============================================================
   *  Check / load / clear
   * ============================================================ */

  function runCheck() {
    const text = els.inputText.value;
    if (!text.length) {
      setInputError('テキストを入力するか、.txt ファイルを読み込んでください。');
      els.inputText.focus();
      return;
    }
    clearInputError();

    const result = analyzeText(text, { excludeBoilerplate: state.excludeBoilerplate });
    state.issues = result.issues;
    state.kanaMarks = result.kanaMarks;
    state.lineStarts = result.lineStarts;
    state.checkedText = text;
    state.checkedExcludeBoilerplate = state.excludeBoilerplate;
    state.selectedId = null;

    els.results.hidden = false;
    setStale(false);
    updateSummary();
    const filtered = getFilteredIssues();
    if (filtered.length) state.selectedId = filtered[0].id;
    renderFilteredHighlight(false);
    renderIssues();

    els.results.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  function handleInput() {
    const value = els.inputText.value;

    if (state.bytes) {
      const edited = value !== state.lastDecodedText;
      if (edited !== state.edited) {
        state.edited = edited;
        updateFileInfo();
      }
    }

    clearInputError();
    updateCounts();
    updateButtons();

    if (!els.results.hidden) {
      setStale(isInputStale());
      updateNav();
    }
  }

  function applyDecodedBytes() {
    if (!state.bytes) return null;
    let res;
    try {
      res = decodeBytes(state.bytes, state.encodingMode);
    } catch (e) {
      setInputError('文字コードの変換に失敗しました。ファイルの内容を確認してください。');
      return null;
    }

    state.encoding = res.encoding;
    state.encodingLabel = res.label;
    state.replacements = res.replacements;
    state.lastDecodedText = res.text;
    state.edited = false;
    els.inputText.value = res.text;
    clearInputError();
    hideResults();

    if (res.error) {
      setFileNotice(
        '一部のバイトを正しく解釈できませんでした（置換文字 ' + formatNumber(res.replacements) +
        ' 個）。文字コードを切り替えて再読み込みできます。'
      );
    } else {
      clearFileNotice();
    }

    updateFileInfo();
    updateCounts();
    updateButtons();
    return res;
  }

  async function loadFile(file) {
    if (!file) return;

    if (!/\.txt$/i.test(file.name)) {
      setInputError('対応していないファイルです。拡張子が .txt のテキストファイルを読み込んでください。');
      showToast('.txt ファイルを選択してください');
      return;
    }

    clearInputError();
    let buffer;
    try {
      buffer = await file.arrayBuffer();
    } catch (e) {
      setInputError('ファイルの読み込みに失敗しました。もう一度お試しください。');
      return;
    }

    state.bytes = new Uint8Array(buffer);
    state.fileName = file.name;
    state.fileSize = file.size;
    state.encodingMode = 'auto';
    state.replacements = 0;
    els.encodingSelect.value = 'auto';

    const res = applyDecodedBytes();
    if (res) {
      showToast(file.name + ' を読み込みました（' + res.label + '）', 3200);
    }
  }

  function readDetectionFilters() {
    const categories = {};
    const severities = {};
    const catInputs = els.detectCategories.querySelectorAll('input[type="checkbox"]');
    for (let i = 0; i < catInputs.length; i++) categories[catInputs[i].value] = catInputs[i].checked;
    const sevInputs = els.detectSeverities.querySelectorAll('input[type="checkbox"]');
    for (let i = 0; i < sevInputs.length; i++) severities[sevInputs[i].value] = sevInputs[i].checked;
    for (let i = 0; i < CATEGORY_ORDER.length; i++) {
      if (!(CATEGORY_ORDER[i] in categories)) categories[CATEGORY_ORDER[i]] = true;
    }
    if (!('error' in severities)) severities.error = true;
    if (!('warning' in severities)) severities.warning = true;
    if (!('info' in severities)) severities.info = true;
    return { categories: categories, severities: severities };
  }

  function isInputStale() {
    return (
      els.inputText.value !== state.checkedText ||
      state.excludeBoilerplate !== state.checkedExcludeBoilerplate
    );
  }

  function syncSeverityChips() {
    const sevInputs = els.detectSeverities.querySelectorAll('input[type="checkbox"]');
    for (let i = 0; i < sevInputs.length; i++) {
      sevInputs[i].checked = state.severities[sevInputs[i].value] !== false;
    }
  }

  function syncDetectionFilters() {
    const next = readDetectionFilters();
    state.categories = next.categories;
    state.severities = next.severities;
    if (!els.results.hidden && !state.stale) {
      applyFilterChange();
    } else {
      updateFilterButtons();
    }
  }

  function onEncodingChange() {
    if (!state.bytes) return;
    state.encodingMode = els.encodingSelect.value;
    const res = applyDecodedBytes();
    if (res) {
      showToast('文字コードを切り替えて再読み込みしました（' + res.label + '）', 3000);
    }
  }

  function onExcludeBoilerplateChange() {
    state.excludeBoilerplate = !!els.excludeBoilerplate.checked;
    if (!els.results.hidden) {
      setStale(isInputStale());
      updateNav();
    }
  }

  function onDetectionFilterChange() {
    syncDetectionFilters();
  }

  function clearAll() {
    els.inputText.value = '';
    state.bytes = null;
    state.fileName = null;
    state.fileSize = 0;
    state.encodingMode = 'auto';
    state.encoding = null;
    state.encodingLabel = '';
    state.replacements = 0;
    state.lastDecodedText = null;
    state.edited = false;
    els.encodingSelect.value = 'auto';
    els.fileInput.value = '';

    clearInputError();
    clearFileNotice();
    hideResults();
    updateFileInfo();
    updateCounts();
    updateButtons();
    els.inputText.focus();
  }

  /* ============================================================
   *  Theme
   * ============================================================ */

  function currentTheme() {
    return els.html.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function updateThemeButton() {
    const dark = currentTheme() === 'dark';
    const label = dark ? 'ライトモードに切り替える' : 'ダークモードに切り替える';
    els.themeToggle.setAttribute('aria-label', label);
    els.themeToggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
    els.themeToggle.title = label;
  }

  function toggleTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    els.html.dataset.theme = next;
    try {
      localStorage.setItem('darkModeEnabled', String(next === 'dark'));
    } catch (e) {
      // Storage may be unavailable in private mode; theme still applies for this session.
    }
    updateThemeButton();
  }

  /* ============================================================
   *  Custom cursor (same behaviour as the main site's script.js)
   * ============================================================ */

  function initCustomCursor() {
    const customCursor = document.querySelector('.custom-cursor');
    if (!customCursor) return;

    const isTouchDevice =
      (window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches) || navigator.maxTouchPoints > 0;
    const hasFinePointer =
      !isTouchDevice && window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!hasFinePointer) return;

    document.body.classList.add('has-custom-cursor');

    const updateCustomCursor = function (x, y, targetElement) {
      customCursor.style.setProperty('--cursor-x', x + 'px');
      customCursor.style.setProperty('--cursor-y', y + 'px');
      customCursor.classList.add('is-visible');

      const target =
        targetElement instanceof Element
          ? targetElement.closest('a, button, [role="button"], input, select, textarea, summary')
          : null;
      customCursor.classList.toggle('is-hovering', Boolean(target));

      try {
        sessionStorage.setItem('customCursorPosition', JSON.stringify({ x: x, y: y }));
      } catch (e) {
        // Ignore storage errors.
      }
    };

    const handlePointerPosition = function (event) {
      updateCustomCursor(event.clientX, event.clientY, event.target);
    };

    try {
      const savedPosition = JSON.parse(sessionStorage.getItem('customCursorPosition'));
      if (savedPosition && Number.isFinite(savedPosition.x) && Number.isFinite(savedPosition.y)) {
        const x = Math.min(window.innerWidth, Math.max(0, savedPosition.x));
        const y = Math.min(window.innerHeight, Math.max(0, savedPosition.y));
        updateCustomCursor(x, y, document.elementFromPoint(x, y));
      }
    } catch (e) {
      // Ignore malformed cursor position.
    }

    window.addEventListener('pointermove', handlePointerPosition, { passive: true });
    window.addEventListener('pointerover', handlePointerPosition, { passive: true });
    window.addEventListener('pointerdown', function () {
      customCursor.classList.add('is-pressed');
    });
    window.addEventListener('pointerup', function () {
      customCursor.classList.remove('is-pressed');
    });
    window.addEventListener('pointerleave', function () {
      customCursor.classList.remove('is-visible', 'is-hovering', 'is-pressed');
      try {
        sessionStorage.removeItem('customCursorPosition');
      } catch (e) {
        // Ignore storage errors.
      }
    });
  }

  /* ============================================================
   *  Drag & drop
   * ============================================================ */

  function hasDragFiles(event) {
    const dt = event.dataTransfer;
    if (!dt) return false;
    const types = dt.types;
    if (!types) return false;
    for (let i = 0; i < types.length; i++) {
      if (types[i] === 'Files') return true;
    }
    return false;
  }

  function endDrag() {
    dragDepth = 0;
    els.dropzone.classList.remove('is-dragging');
  }

  function bindEvents() {
    els.inputText.addEventListener('input', handleInput);
    els.inputText.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        if (!els.checkBtn.disabled) runCheck();
      }
    });

    els.checkBtn.addEventListener('click', runCheck);
    els.clearBtn.addEventListener('click', clearAll);
    els.encodingSelect.addEventListener('change', onEncodingChange);
    els.excludeBoilerplate.addEventListener('change', onExcludeBoilerplateChange);
    els.detectCategories.addEventListener('change', onDetectionFilterChange);
    els.detectSeverities.addEventListener('change', onDetectionFilterChange);

    els.pickFileBtn.addEventListener('click', function () {
      els.fileInput.click();
    });
    els.fileInput.addEventListener('change', function () {
      const file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = '';
      if (file) loadFile(file);
    });

    // Drag & drop on the whole input card. The overlay sits over the textarea.
    els.inputCard.addEventListener('dragenter', function (event) {
      if (!hasDragFiles(event)) return;
      event.preventDefault();
      dragDepth++;
      els.dropzone.classList.add('is-dragging');
    });
    els.inputCard.addEventListener('dragover', function (event) {
      if (!hasDragFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    });
    els.inputCard.addEventListener('dragleave', function (event) {
      if (!hasDragFiles(event)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) els.dropzone.classList.remove('is-dragging');
    });
    els.inputCard.addEventListener('drop', function (event) {
      if (!hasDragFiles(event)) return;
      event.preventDefault();
      endDrag();
      const files = event.dataTransfer && event.dataTransfer.files;
      if (files && files.length) loadFile(files[0]);
    });

    // Prevent the browser from navigating away when a file is dropped outside the card.
    window.addEventListener('dragover', function (event) {
      if (hasDragFiles(event)) event.preventDefault();
    });
    window.addEventListener('drop', function (event) {
      if (hasDragFiles(event)) {
        event.preventDefault();
        endDrag();
      }
    });
    window.addEventListener('blur', endDrag);

    // Severity summary cards act as quick presets for the LEVEL chips.
    els.stats.addEventListener('click', function (event) {
      const btn = event.target.closest ? event.target.closest('.stat') : null;
      if (!btn || state.stale) return;
      const sev = btn.dataset.sev;
      const current = severitySelectionState();
      if ((sev === 'all' && current === 'all') || (sev !== 'all' && current === sev)) return;
      if (sev === 'all') {
        state.severities = { error: true, warning: true, info: true };
      } else {
        state.severities = { error: sev === 'error', warning: sev === 'warning', info: sev === 'info' };
      }
      syncSeverityChips();
      applyFilterChange();
    });

    els.issuesList.addEventListener('click', function (event) {
      const btn = event.target.closest ? event.target.closest('.issue') : null;
      if (!btn) return;
      selectIssue(Number(btn.dataset.id), { scroll: true });
    });

    els.prevIssue.addEventListener('click', function () {
      goIssue(-1);
    });
    els.nextIssue.addEventListener('click', function () {
      goIssue(1);
    });

    els.themeToggle.addEventListener('click', toggleTheme);
  }

  function init() {
    state.excludeBoilerplate = !!(els.excludeBoilerplate && els.excludeBoilerplate.checked);
    const initialFilters = readDetectionFilters();
    state.categories = initialFilters.categories;
    state.severities = initialFilters.severities;
    updateFilterButtons();
    updateThemeButton();
    updateFileInfo();
    updateCounts();
    updateButtons();
    initCustomCursor();
    bindEvents();
  }

  init();

  window.__aozora = Object.assign({}, core, {
    runCheck: runCheck,
    loadFile: loadFile,
    clearAll: clearAll,
    getState: function () {
      return state;
    },
    getFilteredIssues: getFilteredIssues
  });
})();
