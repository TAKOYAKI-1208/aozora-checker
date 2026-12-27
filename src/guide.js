(function () {
  'use strict';

  /* ============================================================
   *  Theme (shared with the tool via localStorage "darkModeEnabled")
   * ============================================================ */

  var root = document.documentElement;

  function currentTheme() {
    return root.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function updateThemeButton() {
    var btn = document.getElementById('themeToggle');
    if (!btn) return;
    var dark = currentTheme() === 'dark';
    var label = dark ? 'ライトモードに切り替える' : 'ダークモードに切り替える';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    btn.title = label;
  }

  function initTheme() {
    var btn = document.getElementById('themeToggle');
    if (btn) {
      updateThemeButton();
      btn.addEventListener('click', function () {
        var next = currentTheme() === 'dark' ? 'light' : 'dark';
        root.dataset.theme = next;
        try {
          localStorage.setItem('darkModeEnabled', String(next === 'dark'));
        } catch (e) {
          // Storage may be unavailable in private mode; the theme still applies for this visit.
        }
        updateThemeButton();
      });
    }
    window.addEventListener('storage', function (event) {
      if (event.key !== 'darkModeEnabled') return;
      root.dataset.theme = event.newValue === 'true' ? 'dark' : 'light';
      updateThemeButton();
    });
  }

  /* ============================================================
   *  Custom cursor (same behaviour as the tool page)
   * ============================================================ */

  function initCustomCursor() {
    var customCursor = document.querySelector('.custom-cursor');
    if (!customCursor) return;

    var isTouchDevice =
      (window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches) || navigator.maxTouchPoints > 0;
    var hasFinePointer =
      !isTouchDevice && window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!hasFinePointer) return;

    document.body.classList.add('has-custom-cursor');

    function updateCustomCursor(x, y, targetElement) {
      customCursor.style.setProperty('--cursor-x', x + 'px');
      customCursor.style.setProperty('--cursor-y', y + 'px');
      customCursor.classList.add('is-visible');

      var target =
        targetElement instanceof Element
          ? targetElement.closest('a, button, [role="button"], input, select, textarea, summary')
          : null;
      customCursor.classList.toggle('is-hovering', Boolean(target));

      try {
        sessionStorage.setItem('customCursorPosition', JSON.stringify({ x: x, y: y }));
      } catch (e) {
        // Ignore storage errors.
      }
    }

    function handlePointerPosition(event) {
      updateCustomCursor(event.clientX, event.clientY, event.target);
    }

    try {
      var savedPosition = JSON.parse(sessionStorage.getItem('customCursorPosition'));
      if (savedPosition && Number.isFinite(savedPosition.x) && Number.isFinite(savedPosition.y)) {
        var x = Math.min(window.innerWidth, Math.max(0, savedPosition.x));
        var y = Math.min(window.innerHeight, Math.max(0, savedPosition.y));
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
   *  Table of contents: mark the section being read
   * ============================================================ */

  function initTocSpy() {
    var links = Array.prototype.slice.call(document.querySelectorAll('.toc-link'));
    if (!links.length || !('IntersectionObserver' in window)) return;

    var sections = links
      .map(function (link) {
        return document.querySelector(link.getAttribute('href'));
      })
      .filter(Boolean);
    if (!sections.length) return;

    var visible = {};
    var currentId = '';

    function setCurrent(id) {
      if (!id || id === currentId) return;
      currentId = id;
      links.forEach(function (link) {
        var on = link.getAttribute('href') === '#' + id;
        link.classList.toggle('is-current', on);
        if (on && link.scrollIntoView) {
          var list = link.parentElement;
          if (list && list.scrollWidth > list.clientWidth + 4) {
            list.scrollTo({
              left: Math.max(0, link.offsetLeft - list.clientWidth / 2 + link.offsetWidth / 2),
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
            });
          }
        }
      });
    }

    function refresh() {
      for (var i = 0; i < sections.length; i++) {
        if (visible[sections[i].id]) {
          setCurrent(sections[i].id);
          return;
        }
      }
      // No section inside the reading band: fall back to the last one above it.
      var readingLine = window.innerWidth <= 940 ? 200 : 150;
      var fallback = '';
      for (var j = 0; j < sections.length; j++) {
        if (sections[j].getBoundingClientRect().top <= readingLine) fallback = sections[j].id;
      }
      if (fallback) setCurrent(fallback);
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          visible[entry.target.id] = entry.isIntersecting;
        });
        refresh();
      },
      { rootMargin: '-130px 0px -52% 0px', threshold: 0 }
    );

    sections.forEach(function (section) {
      observer.observe(section);
    });

    window.addEventListener('scroll', refresh, { passive: true });
    window.addEventListener('resize', refresh, { passive: true });

    // Anchor jumps (TOC, brand, in-page links): reflect the clicked target immediately.
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[href^="#"]') : null;
      if (!link) return;
      var id = link.getAttribute('href').slice(1);
      if (sections.some(function (section) { return section.id === id; })) setCurrent(id);
    });

    refresh();
  }

  initTheme();
  initCustomCursor();
  initTocSpy();
})();
