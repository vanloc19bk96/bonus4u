/*
 * ui.js: small interface helpers: element builder, copy with "Copied" feedback, toast,
 * confirm dialog, file download and the interface fonts.
 */
(function () {
  'use strict';
  var WF = window.WF = window.WF || {};

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    [].concat(children).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return el;
  }

  function fallbackCopy(text) {
    var ta = h('textarea', { readonly: true, style: 'position:fixed;top:-1000px' });
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  // Resolves with true when the text is on the clipboard; btn shows "Copied" for a moment.
  function copyText(text, btn) {
    var run = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); })
      : Promise.resolve(fallbackCopy(text));
    return run.then(function (ok) {
      if (!ok) { toast('Copying was blocked by the browser. Select the text and press Ctrl+C.'); return false; }
      var label = btn.getAttribute('data-label') || btn.textContent;
      btn.setAttribute('data-label', label);
      btn.textContent = 'Copied';
      btn.classList.add('copied');
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(function () { btn.textContent = label; btn.classList.remove('copied'); }, 1800);
      return true;
    });
  }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3600);
  }

  // opts: { title, body: text or [texts], actions: [{ label, value, primary, danger }] }.
  // Resolves with the chosen value, or null on Escape. The first action is the safe one.
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var back = document.getElementById('modal'), prev = document.activeElement;
      document.getElementById('modalTitle').textContent = opts.title;
      var body = document.getElementById('modalBody'), acts = document.getElementById('modalActions');
      body.innerHTML = '';
      acts.innerHTML = '';
      [].concat(opts.body).forEach(function (p) { body.appendChild(h('p', null, p)); });
      function close(v) {
        back.hidden = true;
        document.removeEventListener('keydown', onKey, true);
        if (prev && prev.focus) prev.focus();
        resolve(v);
      }
      var buttons = opts.actions.map(function (a) {
        var b = h('button', { type: 'button', class: 'btn' + (a.primary ? ' btn-primary' : a.danger ? ' danger-text' : ''), onclick: function () { close(a.value); } }, a.label);
        acts.appendChild(b);
        return b;
      });
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); close(null); }
        if (e.key === 'Tab') {
          var first = buttons[0], last = buttons[buttons.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
      document.addEventListener('keydown', onKey, true);
      back.hidden = false;
      buttons[0].focus();
    });
  }

  function download(data, name, type) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    var url = URL.createObjectURL(blob), a = h('a', { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function debounce(fn, ms) {
    var t;
    return function () { clearTimeout(t); t = setTimeout(fn, ms); };
  }

  function plural(n, one, many) { return Number(n).toLocaleString('en-US') + ' ' + (n === 1 ? one : many || one + 's'); }

  // The interface fonts (js/ui-fonts.js). Without them the app shows the system font.
  function registerFonts() {
    var fonts = WF.UI_FONTS;
    if (!window.FontFace || !document.fonts || !fonts) return Promise.resolve();
    return Promise.all(Object.keys(fonts).map(function (name) {
      var ff = new FontFace(name, 'url(data:font/ttf;base64,' + fonts[name].data + ')');
      document.fonts.add(ff);
      return ff.load().catch(function () { return null; });
    }));
  }

  WF.UI = { h: h, copyText: copyText, toast: toast, confirm: confirmDialog, download: download, debounce: debounce, plural: plural, registerFonts: registerFonts };
})();
