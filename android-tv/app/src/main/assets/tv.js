/*
 * PartyHub TV : navigation à la télécommande, ajoutée à chaque page par l'application Android TV.
 * Le site n'est pas modifié. Les flèches déplacent la sélection vers l'élément visible le plus proche,
 * OK l'active. Une page qui traite elle-même une touche (preventDefault) garde la main.
 */
(function () {
  'use strict';
  if (window.__phtv) return;

  var DIRS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  var SELECTOR =
    'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex],[role=button],[role=option],[role=tab]';
  var MODALS = 'dialog[open],[aria-modal="true"]';
  var DEFAULT_NAME = 'Télé';

  function visible(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && s.pointerEvents !== 'none';
  }

  function scope() {
    var list = Array.prototype.filter.call(document.querySelectorAll(MODALS), visible);
    return list.length ? list[list.length - 1] : document;
  }

  function usable(el) {
    if (el.disabled || el.tabIndex < 0 || el.closest('[inert],[aria-hidden="true"]')) return false;
    return visible(el);
  }

  function candidates() {
    return Array.prototype.filter.call(scope().querySelectorAll(SELECTOR), usable);
  }

  function onScreen(r) {
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }

  /** Zone réellement visible d'un élément : une case à cocher masquée prend celle de son libellé. */
  function box(el) {
    var r = el.getBoundingClientRect();
    if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio') && el.labels && el.labels[0]) {
      var l = el.labels[0].getBoundingClientRect();
      if (l.width >= r.width) return l;
    }
    return r;
  }

  function current() {
    var el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    var root = scope();
    if (root !== document && !root.contains(el)) return null;
    return visible(el) ? el : null;
  }

  function focus(el) {
    try {
      el.focus({ preventScroll: true, focusVisible: true });
    } catch (_e) {
      el.focus();
    }
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'auto' });
  }

  /** Premier élément proposé : l'action principale à l'écran, sinon le plus haut à gauche. */
  function first() {
    var all = candidates();
    var seen = all.filter(function (el) {
      return onScreen(box(el));
    });
    var pool = seen.length ? seen : all;
    var main = pool.filter(function (el) {
      return el.classList.contains('primary') || el.classList.contains('home-action--play');
    })[0];
    if (main) return main;
    // Le bouton de menu, dans le coin, passe après les actions de la page.
    var actions = pool.filter(function (el) {
      return !el.classList.contains('corner-button');
    });
    if (actions.length) pool = actions;
    return pool.sort(function (a, b) {
      var x = box(a);
      var y = box(b);
      return x.top - y.top || x.left - y.left;
    })[0];
  }

  /** Voisin dans une direction : on préfère ce qui est aligné, puis ce qui est proche. */
  function neighbour(from, dir) {
    var a = box(from);
    var horizontal = dir === 'left' || dir === 'right';
    var best = null;
    var bestScore = Infinity;
    candidates().forEach(function (el) {
      if (el === from || from.contains(el) || el.contains(from)) return;
      var b = box(el);
      var gap;
      if (dir === 'right') gap = b.left - a.right;
      else if (dir === 'left') gap = a.left - b.right;
      else if (dir === 'down') gap = b.top - a.bottom;
      else gap = a.top - b.bottom;
      var ahead =
        dir === 'right'
          ? b.left + b.width / 2 > a.left + a.width / 2
          : dir === 'left'
            ? b.left + b.width / 2 < a.left + a.width / 2
            : dir === 'down'
              ? b.top + b.height / 2 > a.top + a.height / 2
              : b.top + b.height / 2 < a.top + a.height / 2;
      if (!ahead || gap < -(horizontal ? Math.min(a.width, b.width) : Math.min(a.height, b.height)) / 2) return;
      gap = Math.max(0, gap);
      var off = horizontal
        ? Math.max(0, b.top - a.bottom, a.top - b.bottom)
        : Math.max(0, b.left - a.right, a.left - b.right);
      var overlap = horizontal
        ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        : Math.min(a.right, b.right) - Math.max(a.left, b.left);
      // Gauche/droite reste à peu près sur la même ligne : on ne saute pas ailleurs dans la page.
      if (horizontal && overlap <= 0 && off > 60) return;
      var drift = horizontal
        ? Math.abs(b.top + b.height / 2 - (a.top + a.height / 2))
        : Math.abs(b.left + b.width / 2 - (a.left + a.width / 2));
      var score = gap + off * 2.5 + drift * 0.15;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    });
    return best;
  }

  function isText(el) {
    return (
      el.tagName === 'TEXTAREA' ||
      el.isContentEditable ||
      (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|reset|file|color|image)$/.test(el.type))
    );
  }

  /** Vrai si la flèche doit rester au champ : curseur dans un texte, ou réglage d'un curseur. */
  function fieldKeeps(el, dir) {
    if (dir !== 'left' && dir !== 'right') return false;
    if (el.tagName === 'INPUT' && el.type === 'range') return true;
    if (!isText(el)) return false;
    var pos;
    try {
      pos = el.selectionStart;
    } catch (_e) {
      return false;
    }
    if (pos === null || pos === undefined) return false;
    return dir === 'left' ? pos > 0 : pos < (el.value || '').length;
  }

  function scrollPage(dir) {
    var root = scope();
    var target = root === document ? document.scrollingElement : root;
    var step = innerHeight * 0.6;
    if (target) target.scrollBy(0, dir === 'down' ? step : dir === 'up' ? -step : 0);
  }

  function onKey(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    var dir = DIRS[event.key];
    var here = current();
    if (dir) {
      if (here && fieldKeeps(here, dir)) return;
      event.preventDefault();
      if (!here) {
        var start = first();
        if (start) focus(start);
        else scrollPage(dir);
        return;
      }
      var next = neighbour(here, dir);
      if (next) focus(next);
      else scrollPage(dir);
      return;
    }
    if (event.key === 'Enter') {
      if (!here) {
        // Rien de sélectionné : OK montre la sélection, sans rien déclencher.
        var el = first();
        if (el) focus(el);
        event.preventDefault();
      } else if (here.tagName === 'INPUT' && (here.type === 'checkbox' || here.type === 'radio')) {
        event.preventDefault();
        here.click();
      }
    }
  }

  function addStyle() {
    if (document.getElementById('phtv-style')) return;
    var style = document.createElement('style');
    style.id = 'phtv-style';
    style.textContent =
      ':focus{outline:4px solid #ffd43b!important;outline-offset:3px!important;' +
      'box-shadow:0 0 0 8px rgba(20,18,46,.85)!important}' +
      'label:has(>input:is([type=checkbox],[type=radio]):focus){outline:4px solid #ffd43b;outline-offset:3px}' +
      // Réponses soumises au vote : lisibles depuis le canapé.
      '.recipe-options li,.recipe-results li{font-size:clamp(1.5rem,2.4vw,2.6rem)!important;line-height:1.35}';
    (document.head || document.documentElement).appendChild(style);
  }

  /** Premier lancement : un nom est proposé pour la télé, il ne reste qu'à valider. */
  function prefillName() {
    var form = document.querySelector('form.create-profile');
    if (!form || form.dataset.phtv) return;
    var input = form.querySelector('input');
    if (!input) return;
    form.dataset.phtv = '1';
    if (!input.value) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, DEFAULT_NAME);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setTimeout(function () {
      var ok = form.querySelector('button[type=submit]');
      if (ok && !ok.disabled) focus(ok);
    }, 80);
  }

  /** Largeur de mise en page : une TV annonce souvent 960 pixels, trop peu pour l'écran principal. */
  function setViewport() {
    var width = window.__phtvWidth;
    var scale = window.__phtvScale;
    if (!width || !scale) return;
    var meta = document.querySelector('meta[name=viewport]');
    if (!meta) return;
    meta.setAttribute(
      'content',
      'width=' + width + ',initial-scale=' + scale + ',minimum-scale=' + scale + ',maximum-scale=' + scale + ',user-scalable=no',
    );
  }

  /**
   * Passer sur un champ avec les flèches ne doit pas ouvrir le clavier de la TV, qui couvrirait la page et
   * retiendrait les flèches. inputmode « none » le retient jusqu'à OK.
   */
  function quiet(el) {
    if (!el || !isText(el) || el.dataset.phtvEdit) return;
    if (el.dataset.phtvMode === undefined) el.dataset.phtvMode = el.getAttribute('inputmode') || '';
    el.setAttribute('inputmode', 'none');
  }

  function loud(el) {
    if (!el || !isText(el)) return;
    el.dataset.phtvEdit = '1';
    if (el.dataset.phtvMode) el.setAttribute('inputmode', el.dataset.phtvMode);
    else el.removeAttribute('inputmode');
    el.addEventListener(
      'blur',
      function () {
        delete el.dataset.phtvEdit;
      },
      { once: true },
    );
  }

  /** L'application ouvre le clavier de la TV quand OK est pressé dans un champ de texte. */
  function tellTextFocus() {
    if (!window.PartyHubTV) return;
    var el = document.activeElement;
    window.PartyHubTV.textFocus(!!el && isText(el));
  }

  /**
   * Hors de l'écran de jeu, une page qui vient de s'ouvrir montre tout de suite une sélection.
   * Sur l'écran de jeu, le cadre n'apparaît qu'à la première touche : il gênerait la partie.
   */
  var lastPath = null;
  function selectOnArrival() {
    // L'accueil et la création du profil ont la même adresse : ce sont pourtant deux pages.
    var page = location.pathname + (document.querySelector('form.create-profile') ? '#profil' : '');
    if (page === lastPath) return;
    if (/^\/tv\//.test(page) || current()) {
      lastPath = page;
      return;
    }
    var main = candidates().filter(function (el) {
      return el.classList.contains('primary') || el.classList.contains('home-action--play');
    })[0];
    if (!main) return;
    lastPath = page;
    focus(main);
  }

  window.__phtv = {
    /** Touche OK dans un champ : le clavier de la TV peut s'ouvrir. */
    edit: function () {
      loud(document.activeElement);
    },
    /** Touche Retour : referme d'abord une fenêtre ou un menu ouvert. Renvoie vrai si c'est fait. */
    back: function () {
      var modal = scope() !== document;
      var open = document.querySelector('[aria-expanded="true"]:not(summary)');
      if (!modal && !open) return false;
      var target = document.activeElement || document.body;
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      return true;
    },
  };

  // Phase de remontée sur window : les jeux et les composants du site passent avant.
  window.addEventListener('keydown', onKey);
  document.addEventListener('focusin', function (event) {
    quiet(event.target);
    tellTextFocus();
  });
  // Pointeur : toucher un champ ouvre le clavier, comme d'habitude.
  document.addEventListener(
    'pointerdown',
    function (event) {
      if (event.target.closest) loud(event.target.closest('input,textarea,[contenteditable]'));
    },
    true,
  );
  document.addEventListener('focusout', function () {
    setTimeout(tellTextFocus, 0);
  });

  function ready() {
    setViewport();
    addStyle();
    prefillName();
    tellTextFocus();
    setInterval(selectOnArrival, 400);
    new MutationObserver(prefillName).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
