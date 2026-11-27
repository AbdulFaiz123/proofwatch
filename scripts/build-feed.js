#!/usr/bin/env node
/*
 * Checks data/results.json and writes feed.xml.
 * Run from anywhere:  node scripts/build-feed.js
 * No packages to install.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const L = require('../assets/ladder.js');

const root = path.join(__dirname, '..');
const dataPath = path.join(root, 'data', 'results.json');

const FIELDS = ['algebraic complexity', 'number theory', 'quantum complexity', 'algorithms', 'cryptography', 'other'];
const INVOLVEMENT = ['AI-generated proof', 'AI-assisted', 'human-led with AI tools', 'TODO'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

let data;
try {
  data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
} catch (err) {
  console.error('Could not read data/results.json: ' + err.message);
  process.exit(1);
}

const errors = [];
const warnings = [];
const isDate = (d) => DATE.test(d) && !Number.isNaN(Date.parse(d));

// ---------- 1. Check the data ----------
const seen = new Set();
if (!isDate(data.site.lastUpdated)) errors.push('site.lastUpdated must look like 2026-11-27');

for (const r of data.results) {
  const at = `result "${r.id}"`;
  if (!/^[a-z0-9-]+$/.test(r.id || '')) errors.push(`${at}: id may only use a-z, 0-9 and "-"`);
  if (['open', 'how', 'results'].includes(r.id)) errors.push(`${at}: this id is used by a page of the site`);
  if (seen.has(r.id)) errors.push(`${at}: id is used twice`);
  seen.add(r.id);

  for (const key of ['title', 'summary', 'whyItMatters']) {
    if (!r[key]) errors.push(`${at}: "${key}" is missing (write "TODO" if unknown)`);
  }
  if (!FIELDS.includes(r.field)) errors.push(`${at}: field must be one of: ${FIELDS.join(', ')}`);
  if (!INVOLVEMENT.includes(r.aiInvolvement)) errors.push(`${at}: aiInvolvement must be one of: ${INVOLVEMENT.join(', ')}`);
  if (!isDate(r.dateReported)) errors.push(`${at}: dateReported is not a valid date`);
  if (L.stepIndex(r.status) < 0) {
    errors.push(`${at}: status must be one of: ${L.STEPS.map((s) => s.key).join(', ')}`);
    continue;
  }

  for (const s of r.sources || []) {
    if (!L.isLink(s.url)) warnings.push(`${at}: source "${s.title}" has no usable link, so it counts for nothing`);
    if (!isDate(s.date)) errors.push(`${at}: source "${s.title}" has an invalid date`);
    const step = L.STEPS[L.stepIndex(s.supports)];
    if (!step) errors.push(`${at}: source "${s.title}" supports an unknown status "${s.supports}"`);
    else if (!step.sourceTypes.includes(s.type)) {
      warnings.push(`${at}: a "${s.type}" source cannot back "${step.name}" (needs ${step.sourceTypes.join(' or ')})`);
    }
  }
  for (const t of r.timeline || []) {
    if (!isDate(t.date)) errors.push(`${at}: timeline entry has an invalid date`);
  }

  const shown = L.effectiveKey(r);
  if (shown !== r.status) {
    warnings.push(`${at}: status is "${r.status}" but has no qualifying link, so the site shows "${L.statusName(shown)}"`);
  }
  if (r.disputed && r.disputed.flag && !L.isDisputed(r)) {
    warnings.push(`${at}: marked disputed without both a reason and a link, so the flag is hidden`);
  }
}

if (errors.length) {
  console.error('Errors (feed.xml was NOT written):\n  - ' + errors.join('\n  - '));
  process.exit(1);
}

// ---------- 2. Write the feed ----------
const esc = (text) => String(text)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const rfc822 = (date) => new Date(date + 'T00:00:00Z').toUTCString();
const plain = (text) => String(text).replace(/\$/g, '').replace(/\\times/g, '×').replace(/\\omega/g, 'ω').replace(/\\log/g, 'log').replace(/\\math[a-z]+\{([^}]*)\}/g, '$1').replace(/\\tfrac12/g, '1/2');

let siteUrl = null;
if (L.isLink(data.site.url)) siteUrl = data.site.url.replace(/\/?$/, '/');
else warnings.push('site.url is not set, so feed items have no links. Set it after you deploy, then run this again.');

const items = data.results
  .map((r) => {
    const status = L.effectiveKey(r);
    const disputed = L.isDisputed(r);
    const changes = L.visibleTimeline(r);
    const date = changes.length ? changes[changes.length - 1].date : r.dateReported;
    return { r, status, disputed, date };
  })
  .filter((x) => x.status !== 'unsourced') // no link, no announcement
  .sort((a, b) => b.date.localeCompare(a.date));

const itemXml = items.map(({ r, status, disputed, date }) => {
  const label = L.statusName(status) + (disputed ? ', disputed' : '');
  const lines = [
    '    <item>',
    `      <title>${esc(`[${label}] ${r.title}`)}</title>`,
    siteUrl ? `      <link>${esc(siteUrl + '#' + r.id)}</link>` : null,
    // The guid includes the status, so a status change shows up as a new item.
    `      <guid isPermaLink="false">${esc(`proofwatch:${r.id}:${status}${disputed ? ':disputed' : ''}`)}</guid>`,
    `      <pubDate>${rfc822(date)}</pubDate>`,
    `      <category>${esc(r.field)}</category>`,
    `      <description>${esc(`Status: ${label}. ${plain(r.summary)}`)}</description>`,
    '    </item>'
  ];
  return lines.filter(Boolean).join('\n');
});

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<rss version="2.0">',
  '  <channel>',
  `    <title>${esc(data.site.title)}</title>`,
  `    <link>${esc(siteUrl || 'https://example.invalid/')}</link>`,
  `    <description>${esc(data.site.description)}</description>`,
  '    <language>en</language>',
  `    <lastBuildDate>${rfc822(data.site.lastUpdated)}</lastBuildDate>`,
  ...itemXml,
  '  </channel>',
  '</rss>',
  ''
].join('\n');

fs.writeFileSync(path.join(root, 'feed.xml'), xml);

if (warnings.length) console.warn('Warnings:\n  - ' + warnings.join('\n  - '));
console.log(`Wrote feed.xml with ${items.length} item(s).`);
