/*
 * Reads data/results.json and draws the page.
 * Which view you see depends on the part of the address after "#".
 */
(function () {
  'use strict';

  var L = window.Ladder;
  var main = document.getElementById('main');
  var data = null;
  // Kept outside the views so filters survive a visit to a result page.
  var filters = { q: '', field: '', status: '', lab: '', ai: '' };

  /* ---------- Small helpers ---------- */

  // Build an element. Text is always inserted as text, never as HTML.
  function h(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (name) {
      if (attrs[name] !== null && attrs[name] !== undefined && attrs[name] !== false) {
        el.setAttribute(name, attrs[name]);
      }
    });
    append(el, Array.prototype.slice.call(arguments, 2));
    return el;
  }

  function append(el, children) {
    children.forEach(function (child) {
      if (Array.isArray(child)) append(el, child);
      else if (child !== null && child !== undefined && child !== false) {
        el.appendChild(typeof child === 'object' ? child : document.createTextNode(String(child)));
      }
    });
  }

  function link(url, text) {
    return L.isLink(url) ? h('a', { href: url, rel: 'noopener' }, text) : h('span', {}, text);
  }

  function formatDate(iso) {
    var d = new Date(iso + 'T00:00:00Z');
    if (isNaN(d)) return 'Unknown date';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  function orUnknown(value) {
    return L.known(value) ? value : 'Not yet recorded';
  }

  function knownList(list) {
    return (list || []).filter(L.known);
  }

  function involvement(r) {
    return L.known(r.aiInvolvement) ? r.aiInvolvement : 'AI role not yet recorded';
  }

  function renderMath(el) {
    // If the KaTeX CDN is unreachable, the page still works and shows the TeX source.
    if (window.renderMathInElement) {
      window.renderMathInElement(el, {
        delimiters: [{ left: '$', right: '$', display: false }],
        throwOnError: false
      });
    }
  }

  /* ---------- Status ladder ---------- */

  function badge(r) {
    var key = L.effectiveKey(r);
    return h('span', { 'class': 'badge status-' + key }, L.statusName(key));
  }

  function disputedBadge(r) {
    return L.isDisputed(r) ? h('span', { 'class': 'badge disputed' }, '⚠ Disputed') : null;
  }

  // Compact five-bar ladder for cards. The words carry the meaning; color only helps.
  function miniLadder(r) {
    var top = L.effectiveIndex(r);
    var bars = L.STEPS.map(function (step, i) {
      var linked = i <= top && L.sourcesFor(r, step.key).length > 0;
      var cls = 'bar status-' + step.key + (linked ? ' linked' : '') + (i === top ? ' current' : '');
      return h('span', { 'class': cls });
    });
    var label = top < 0 ? 'No linked source' : 'Step ' + (top + 1) + ' of 5: ' + L.STEPS[top].name;
    return h('div', { 'class': 'mini' },
      h('div', { 'class': 'bars', 'aria-hidden': 'true' }, bars),
      h('span', { 'class': 'mini-label' }, label));
  }

  // Full ladder for the result page, with a date or an explanation on every rung.
  function fullLadder(r) {
    var top = L.effectiveIndex(r);
    var timeline = L.visibleTimeline(r);
    return h('ol', { 'class': 'ladder' }, L.STEPS.map(function (step, i) {
      var sources = L.sourcesFor(r, step.key);
      var linked = i <= top && sources.length > 0;
      var entry = timeline.filter(function (t) { return t.status === step.key; })[0];
      var note;
      if (linked) note = formatDate(entry ? entry.date : sources[0].date);
      else if (i < top) note = 'No source linked for this step';
      else note = 'Not reached';
      var state = i === top ? 'Current status' : linked ? 'Linked' : '';
      return h('li', {
        'class': 'status-' + step.key + (linked ? ' linked' : '') + (i === top ? ' current' : ''),
        'aria-current': i === top ? 'step' : null
      },
        h('span', { 'class': 'rung', 'aria-hidden': 'true' }, linked ? '✓' : String(i + 1)),
        h('span', { 'class': 'rung-name' }, step.name),
        h('span', { 'class': 'rung-note' }, state ? state + ' · ' + note : note));
    }));
  }

  /* ---------- Corrections button ---------- */

  function suggestButton(r) {
    var repo = data.site.repo;
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) {
      return h('p', { 'class': 'muted' }, 'Corrections via GitHub are not set up yet (site.repo is empty in results.json).');
    }
    var body = [
      '**Result:** ' + (r ? r.title + ' (' + r.id + ')' : '(which result, or "new result")'),
      '', '**What is wrong or missing?**', '',
      '', '**Source link (required for any status change)**', '',
      '', '**Which status does the source support?**',
      'reported / claimed / lean-verified / expert-reviewed / peer-reviewed / disputed', ''
    ].join('\n');
    var url = 'https://github.com/' + repo + '/issues/new?template=correction.md' +
      '&title=' + encodeURIComponent(r ? 'Correction: ' + r.title : 'New result or correction: ') +
      '&body=' + encodeURIComponent(body);
    return h('p', {}, h('a', { 'class': 'button', href: url, rel: 'noopener' }, 'Suggest a correction or a new result'));
  }

  /* ---------- Views ---------- */

  function card(r) {
    return h('li', { 'class': 'card' },
      h('div', { 'class': 'card-top' },
        h('span', { 'class': 'field' }, r.field),
        h('time', { datetime: r.dateReported }, formatDate(r.dateReported))),
      h('h3', {}, h('a', { href: '#' + r.id }, r.titleMath || r.title)),
      h('p', {}, r.summary),
      miniLadder(r),
      h('div', { 'class': 'badges' },
        h('span', { 'class': 'badge ai' }, involvement(r)),
        disputedBadge(r)));
  }

  function select(name, label, options) {
    var el = h('select', { id: 'f-' + name },
      h('option', { value: '' }, 'All'),
      options.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
    el.value = filters[name];
    return h('label', { 'for': 'f-' + name }, h('span', {}, label), el);
  }

  function uniqueOptions(values) {
    return values.filter(function (v, i) { return values.indexOf(v) === i; })
      .sort()
      .map(function (v) { return [v, v === 'TODO' ? 'Not yet recorded' : v]; });
  }

  function labsOf(r) {
    var labs = knownList(r.who.labs);
    return labs.length ? labs : ['TODO'];
  }

  function matches(r) {
    var text = [r.title, r.summary, r.whyItMatters, r.field]
      .concat(knownList(r.who.labs), knownList(r.who.humans)).join(' ').toLowerCase();
    return (!filters.q || text.indexOf(filters.q.toLowerCase()) !== -1) &&
      (!filters.field || r.field === filters.field) &&
      (!filters.status || L.effectiveKey(r) === filters.status) &&
      (!filters.lab || labsOf(r).indexOf(filters.lab) !== -1) &&
      (!filters.ai || r.aiInvolvement === filters.ai);
  }

  function homeView() {
    var results = data.results.slice().sort(function (a, b) {
      return b.dateReported.localeCompare(a.dateReported);
    });

    var counters = h('ul', { 'class': 'counters', 'aria-label': 'Result counts' },
      h('li', {}, h('strong', {}, results.length), h('span', {}, 'Results tracked')),
      L.STEPS.map(function (step) {
        var n = results.filter(function (r) { return L.effectiveKey(r) === step.key; }).length;
        return h('li', { 'class': 'status-' + step.key }, h('strong', {}, n), h('span', {}, step.name));
      }),
      h('li', { 'class': 'disputed' },
        h('strong', {}, results.filter(L.isDisputed).length), h('span', {}, 'Disputed')));

    var search = h('input', { type: 'search', id: 'f-q', placeholder: 'e.g. Riemann, OpenAI' });
    search.value = filters.q;

    var form = h('form', { 'class': 'filters', role: 'search' },
      h('label', { 'for': 'f-q', 'class': 'wide' }, h('span', {}, 'Search'), search),
      select('field', 'Field', uniqueOptions(['algebraic complexity', 'number theory', 'quantum complexity', 'algorithms', 'cryptography', 'other'])),
      select('status', 'Status', L.STEPS.map(function (s) { return [s.key, s.name]; })),
      select('lab', 'Lab or organization', uniqueOptions([].concat.apply([], results.map(labsOf)))),
      select('ai', 'AI involvement', uniqueOptions(results.map(function (r) { return r.aiInvolvement; }))));

    var count = h('p', { 'class': 'muted', role: 'status' });
    var list = h('ul', { 'class': 'cards' });

    function update() {
      var shown = results.filter(matches);
      list.textContent = '';
      append(list, [shown.map(card)]);
      count.textContent = shown.length
        ? 'Showing ' + shown.length + ' of ' + results.length + ' results, newest first.'
        : 'No results match these filters.';
      renderMath(list);
    }

    function onChange() {
      Object.keys(filters).forEach(function (name) {
        filters[name] = form.querySelector('#f-' + name).value;
      });
      update();
    }
    form.addEventListener('input', onChange);
    form.addEventListener('change', onChange);
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    update();

    return [
      h('h1', {}, 'What is claimed, what is checked'),
      h('p', { 'class': 'lead' },
        'AI systems are reported to be producing major results in mathematics and computer science. ' +
        'Each one here sits on a five-step ladder: Reported, Claimed, Lean-verified, Expert-reviewed, Peer-reviewed. ' +
        'A step only counts when there is a link you can open and check. ',
        h('a', { href: '#how' }, 'How we verify')),
      counters,
      form,
      count,
      list
    ];
  }

  function resultView(r) {
    var top = L.effectiveIndex(r);
    var humans = knownList(r.who.humans);
    var labs = knownList(r.who.labs);

    var facts = [
      ['Field', r.field],
      ['Problem age', orUnknown(r.problemAge)],
      ['AI involvement', involvement(r)],
      ['Lab', labs.join(', ') || 'Not yet recorded'],
      ['Model', orUnknown(r.who.model)],
      ['People', humans.join(', ') || 'Not yet recorded'],
      ['First reported', formatDate(r.dateReported)]
    ];

    var groups = L.STEPS.slice(0, top + 1).reverse().map(function (step) {
      var sources = L.sourcesFor(r, step.key);
      if (!sources.length) return null;
      return [
        h('h3', {}, 'Supporting “' + step.name + '”'),
        h('ul', { 'class': 'sources' }, sources.map(function (s) {
          return h('li', {},
            link(s.url, s.title),
            h('span', { 'class': 'muted' }, ' · ' + s.type + ' · ' + formatDate(s.date)));
        }))
      ];
    });

    var timeline = L.visibleTimeline(r);

    return [
      h('p', {}, h('a', { href: '#' }, '← All results')),
      h('h1', {}, r.titleMath || r.title),
      h('div', { 'class': 'badges' }, badge(r), disputedBadge(r), h('span', { 'class': 'badge ai' }, involvement(r))),
      L.isDisputed(r) ? h('aside', { 'class': 'notice' },
        h('strong', {}, '⚠ This result is disputed. '), r.disputed.reason + ' ',
        link(r.disputed.url, 'Read the objection')) : null,
      h('h2', {}, 'In plain language'),
      h('p', {}, r.summary),
      h('h2', {}, 'Why it matters'),
      h('p', {}, r.whyItMatters),
      h('h2', {}, 'Verification ladder'),
      fullLadder(r),
      h('h2', {}, 'Facts'),
      h('dl', { 'class': 'facts' }, facts.map(function (f) {
        return [h('dt', {}, f[0]), h('dd', {}, f[1])];
      })),
      h('h2', {}, 'Timeline'),
      timeline.length ? h('ul', { 'class': 'timeline' }, timeline.map(function (t) {
        var name = t.status === 'disputed' ? 'Disputed' : L.statusName(t.status);
        return h('li', {},
          h('time', { datetime: t.date }, formatDate(t.date)),
          h('div', {}, h('strong', {}, name), t.note ? ' — ' + t.note : null));
      })) : h('p', { 'class': 'muted' }, 'No status changes recorded.'),
      h('h2', {}, 'Sources'),
      top < 0 ? h('p', { 'class': 'muted' }, 'No linked source.') : groups,
      suggestButton(r)
    ];
  }

  function openView() {
    return [
      h('h1', {}, 'Still open'),
      h('p', { 'class': 'lead' },
        'Famous problems that are not treated as solved. Where someone has claimed a full or partial answer, the note says so.'),
      h('ul', { 'class': 'cards' }, data.openProblems.map(function (p) {
        return h('li', { 'class': 'card' },
          h('div', { 'class': 'card-top' },
            h('span', { 'class': 'field' }, p.field),
            h('span', { 'class': 'badge open' }, 'Open')),
          h('h2', {}, p.name),
          h('p', {}, p.statement),
          p.note && L.isLink(p.noteUrl) ? h('p', { 'class': 'note' }, p.note + ' ', link(p.noteUrl, 'Source')) : null,
          h('p', { 'class': 'muted' }, 'Last checked ' + formatDate(p.checked)));
      }))
    ];
  }

  function howView() {
    return [
      h('h1', {}, 'How we verify'),
      h('p', { 'class': 'lead' }, 'Every result has exactly one current status. The five steps, from weakest to strongest evidence:'),
      h('ol', { 'class': 'explain' }, L.STEPS.map(function (step) {
        return h('li', { 'class': 'status-' + step.key },
          h('h2', {}, step.name),
          h('p', {}, step.meaning));
      })),
      h('h2', {}, 'Disputed'),
      h('p', {}, 'A separate flag that can apply at any step. It is shown only with a stated reason and a link to the objection.'),
      h('h2', {}, 'Every status needs a link'),
      h('p', {}, 'If the status recorded for a result has no suitable source link, the site shows the highest step that does have one. It never rounds up. ' +
        'A step can be missing below the current one: a paper can be peer-reviewed without having a Lean proof, and the ladder shows that gap.'),
      h('h2', {}, 'What this does not tell you'),
      h('p', {}, 'ProofWatch does not judge whether a proof is correct. A Lean check shows that a formal statement follows from its assumptions; ' +
        'it still takes people to confirm that the formal statement says what the famous problem says.'),
      h('h2', {}, 'Who runs this'),
      h('p', {}, 'ProofWatch is maintained by one person. It can be incomplete or out of date. Corrections are welcome.'),
      suggestButton(null)
    ];
  }

  /* ---------- Router ---------- */

  function render(moveFocus) {
    var route = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    var result = data.results.filter(function (r) { return r.id === route; })[0];
    var view, nav = 'results', title = 'ProofWatch';

    if (route === 'open') { view = openView(); nav = 'open'; title = 'Still open · ProofWatch'; }
    else if (route === 'how') { view = howView(); nav = 'how'; title = 'How we verify · ProofWatch'; }
    else if (result) { view = resultView(result); title = result.title + ' · ProofWatch'; }
    else if (route === '' || route === 'results') { view = homeView(); }
    else {
      view = [h('h1', {}, 'Not found'), h('p', {}, h('a', { href: '#' }, 'Back to all results'))];
      nav = '';
      title = 'Not found · ProofWatch';
    }

    main.textContent = '';
    append(main, view);
    renderMath(main);
    document.title = title;
    Array.prototype.forEach.call(document.querySelectorAll('[data-nav]'), function (a) {
      if (a.getAttribute('data-nav') === nav) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (moveFocus) {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
  }

  /* ---------- Start ---------- */

  document.getElementById('theme').addEventListener('click', function () {
    var root = document.documentElement;
    var dark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try { localStorage.setItem('proofwatch-theme', root.dataset.theme); } catch (e) {}
  });

  document.getElementById('skip').addEventListener('click', function () { main.focus(); });

  fetch('data/results.json', { cache: 'no-cache' })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (json) {
      data = json;
      document.getElementById('updated').textContent = 'Last updated ' + formatDate(data.site.lastUpdated);
      append(document.getElementById('suggest-footer'), [suggestButton(null)]);
      render(false);
      window.addEventListener('hashchange', function () { render(true); });
    })
    .catch(function (err) {
      main.textContent = '';
      append(main, [
        h('h1', {}, 'Could not load the data'),
        h('p', {}, 'data/results.json failed to load (' + err.message + '). If you opened index.html straight from your disk, ' +
          'run a local web server instead: python3 -m http.server')
      ]);
    });
})();
