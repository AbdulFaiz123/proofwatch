/*
 * The verification rules, in one place.
 * The website (browser) and scripts/build-feed.js (Node) both load this file,
 * so the page and the RSS feed can never disagree about a result's status.
 */
(function (root) {
  'use strict';

  // Lowest rung first. `sourceTypes` limits which kinds of source can back a rung
  // (for example, a blog post cannot make something "Lean-verified").
  var STEPS = [
    { key: 'reported', name: 'Reported', sourceTypes: ['blog', 'preprint', 'paper', 'lean-repo', 'expert-comment', 'news'],
      meaning: 'A credible person or outlet has mentioned the result. The primary source is not linked here yet.' },
    { key: 'claimed', name: 'Claimed', sourceTypes: ['blog', 'preprint', 'paper'],
      meaning: 'The lab or the authors have announced it with a paper or preprint.' },
    { key: 'lean-verified', name: 'Lean-verified', sourceTypes: ['lean-repo'],
      meaning: 'A public formal proof (in Lean or a similar system) exists, and its repository is linked, so anyone can run the check.' },
    { key: 'expert-reviewed', name: 'Expert-reviewed', sourceTypes: ['expert-comment'],
      meaning: 'Named experts, independent of the authors, have said publicly that they checked it.' },
    { key: 'peer-reviewed', name: 'Peer-reviewed', sourceTypes: ['paper'],
      meaning: 'It has been published in a peer-reviewed journal or conference.' }
  ];

  function stepIndex(key) {
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i].key === key) return i;
    return -1;
  }

  function isLink(url) {
    return typeof url === 'string' && /^https?:\/\/[^\s]+$/i.test(url);
  }

  // Is this value actually filled in?
  function known(value) {
    return typeof value === 'string' && value.trim() !== '' && value.trim() !== 'TODO';
  }

  // The sources that are allowed to back a given rung.
  function sourcesFor(result, key) {
    var step = STEPS[stepIndex(key)];
    return (result.sources || []).filter(function (s) {
      return s.supports === key && isLink(s.url) && step.sourceTypes.indexOf(s.type) !== -1;
    });
  }

  /*
   * The status the site is allowed to show: start at the status written in the
   * JSON and walk down until a rung has a link. It never walks up.
   * Returns -1 when no rung has a link.
   */
  function effectiveIndex(result) {
    for (var i = stepIndex(result.status); i >= 0; i--) {
      if (sourcesFor(result, STEPS[i].key).length > 0) return i;
    }
    return -1;
  }

  function effectiveKey(result) {
    var i = effectiveIndex(result);
    return i < 0 ? 'unsourced' : STEPS[i].key;
  }

  function statusName(key) {
    var i = stepIndex(key);
    return i < 0 ? 'No linked source' : STEPS[i].name;
  }

  // A dispute also needs a reason and a link before it is shown.
  function isDisputed(result) {
    var d = result.disputed;
    return !!(d && d.flag === true && known(d.reason) && isLink(d.url));
  }

  // Timeline entries for rungs the site may show, oldest first.
  function visibleTimeline(result) {
    var top = effectiveIndex(result);
    return (result.timeline || [])
      .filter(function (t) {
        if (t.status === 'disputed') return isDisputed(result);
        var i = stepIndex(t.status);
        return i >= 0 && i <= top && sourcesFor(result, t.status).length > 0;
      })
      .slice()
      .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  }

  var api = {
    STEPS: STEPS,
    stepIndex: stepIndex,
    isLink: isLink,
    known: known,
    sourcesFor: sourcesFor,
    effectiveIndex: effectiveIndex,
    effectiveKey: effectiveKey,
    statusName: statusName,
    isDisputed: isDisputed,
    visibleTimeline: visibleTimeline
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Ladder = api;
})(this);
