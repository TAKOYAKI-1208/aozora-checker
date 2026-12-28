(function () {
  'use strict';

  /* ============================================================
   *  Google Forms configuration
   *  ------------------------------------------------------------
   *  Extracted from the pre-filled URL (viewform -> formResponse):
   *    entry.2133046221 = 種別（誤検知・バグ報告 / 機能要望 / 感想・その他）
   *    entry.1478838505 = 該当テキスト・再現状況
   *    entry.1939564449 = 内容・メッセージ
   *  If the form is replaced, update ENDPOINT and ENTRIES here.
   * ============================================================ */

  var CONFIG = {
    FORM_ID: '1FAIpQLSe8zv5uODhKTxpyRteBKi7bNkwnWNuVLFmiRJd7lMj4uBKiig',
    ENDPOINT: 'https://docs.google.com/forms/d/e/1FAIpQLSe8zv5uODhKTxpyRteBKi7bNkwnWNuVLFmiRJd7lMj4uBKiig/formResponse',
    ENTRIES: {
      TYPE: 'entry.2133046221',
      CONTEXT: 'entry.1478838505',
      MESSAGE: 'entry.1939564449'
    },
    DEFAULT_TYPE: '誤検知・バグ報告',
    TIMEOUT_MS: 15000,
    SUCCESS_MESSAGE: '送信が完了しました。ご協力ありがとうございます',
    ERROR_MESSAGE: '送信できませんでした。通信環境を確認して、もう一度お試しください。',
    TIMEOUT_MESSAGE: '送信に時間がかかっています。通信環境を確認して、もう一度お試しください。'
  };

  var form = document.getElementById('feedbackForm');
  if (!form || typeof window.fetch !== 'function') return;

  var kindField = document.getElementById('kindField');

  var submitBtn = document.getElementById('feedbackSubmit');
  var submitLabel = document.getElementById('feedbackSubmitLabel');
  var clearBtn = document.getElementById('feedbackClear');
  var contextEl = document.getElementById('feedbackContext');
  var messageEl = document.getElementById('feedbackMessage');
  var typeErrorEl = document.getElementById('fbTypeError');
  var messageErrorEl = document.getElementById('fbMessageError');
  var errorBox = document.getElementById('feedbackError');
  var errorText = document.getElementById('feedbackErrorText');
  var successBox = document.getElementById('feedbackSuccess');
  var toast = document.getElementById('toast');

  var sending = false;
  var controller = null;
  var toastTimer = null;

  function selectedType() {
    var checked = form.querySelector('input[name="kind"]:checked');
    return checked ? checked.value : '';
  }

  function fieldControls() {
    return form.querySelectorAll('input[name="kind"], #feedbackContext, #feedbackMessage');
  }

  function setSending(on) {
    sending = on;
    submitBtn.disabled = on;
    submitBtn.classList.toggle('is-loading', on);
    submitBtn.setAttribute('aria-busy', on ? 'true' : 'false');
    submitLabel.textContent = on ? '送信中…' : '送信する';
    clearBtn.disabled = on;
    form.setAttribute('aria-busy', on ? 'true' : 'false');
    var controls = fieldControls();
    for (var i = 0; i < controls.length; i++) controls[i].disabled = on;
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 4500);
  }

  function hideError() {
    errorBox.hidden = true;
  }

  function showError(message) {
    errorText.textContent = message;
    errorBox.hidden = false;
  }

  function hideSuccess() {
    successBox.hidden = true;
  }

  function setTypeError(show) {
    typeErrorEl.hidden = !show;
    kindField.setAttribute('aria-describedby', show ? 'kindHint fbTypeError' : 'kindHint');
  }

  function setMessageError(show) {
    messageErrorEl.hidden = !show;
    if (show) {
      messageEl.setAttribute('aria-invalid', 'true');
      messageEl.setAttribute('aria-describedby', 'messageHint fbMessageError');
    } else {
      messageEl.removeAttribute('aria-invalid');
      messageEl.setAttribute('aria-describedby', 'messageHint');
    }
  }

  function hideFieldErrors() {
    setTypeError(false);
    setMessageError(false);
  }

  function buildPayload() {
    var params = new URLSearchParams();
    params.set(CONFIG.ENTRIES.TYPE, selectedType() || CONFIG.DEFAULT_TYPE);
    params.set(CONFIG.ENTRIES.CONTEXT, contextEl.value);
    params.set(CONFIG.ENTRIES.MESSAGE, messageEl.value.trim());
    return params;
  }

  function handleSuccess() {
    controller = null;
    setSending(false);
    form.reset();
    hideFieldErrors();
    hideError();
    successBox.hidden = false;
    showToast(CONFIG.SUCCESS_MESSAGE);
    try {
      successBox.focus({ preventScroll: true });
    } catch (e) {
      successBox.focus();
    }
    if (successBox.scrollIntoView) {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      successBox.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }

  function handleFailure(timedOut) {
    controller = null;
    setSending(false);
    showError(timedOut ? CONFIG.TIMEOUT_MESSAGE : CONFIG.ERROR_MESSAGE);
  }

  function send() {
    var params = buildPayload();
    var timedOut = false;
    var timer = null;
    var signal;

    hideSuccess();
    hideError();
    setSending(true);

    if (typeof window.AbortController === 'function') {
      controller = new window.AbortController();
      signal = controller.signal;
      timer = window.setTimeout(function () {
        timedOut = true;
        if (controller) controller.abort();
      }, CONFIG.TIMEOUT_MS);
    }

    window
      .fetch(CONFIG.ENDPOINT, {
        method: 'POST',
        mode: 'no-cors',
        body: params,
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: signal
      })
      .then(function () {
        if (timer) window.clearTimeout(timer);
        handleSuccess();
      })
      .catch(function () {
        if (timer) window.clearTimeout(timer);
        handleFailure(timedOut);
      });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (sending) return;

    hideError();
    hideSuccess();

    var type = selectedType();
    var hasMessage = messageEl.value.trim().length > 0;
    setTypeError(!type);
    setMessageError(!hasMessage);

    if (!type) {
      var firstRadio = form.querySelector('input[name="kind"]');
      if (firstRadio) firstRadio.focus();
      return;
    }
    if (!hasMessage) {
      messageEl.focus();
      return;
    }

    send();
  });

  form.addEventListener('input', function (event) {
    if (event.target === messageEl) {
      if (messageEl.value.trim().length > 0) setMessageError(false);
    } else if (event.target === contextEl) {
      // no validation error on the optional field
    }
    if (!sending && !successBox.hidden) hideSuccess();
  });

  form.addEventListener('change', function (event) {
    if (event.target && event.target.name === 'kind' && selectedType()) setTypeError(false);
    if (!sending && !successBox.hidden) hideSuccess();
  });

  clearBtn.addEventListener('click', function () {
    if (sending) return;
    form.reset();
    hideFieldErrors();
    hideError();
    hideSuccess();
    if (toast) toast.classList.remove('is-visible');
  });

  // Keep native radio semantics: arrow keys move the selection and fire change.
  form.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || sending) return;
    if (event.target && event.target.tagName === 'TEXTAREA') return;
    if (event.target && event.target.type === 'radio') {
      event.preventDefault();
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }
  });
})();
