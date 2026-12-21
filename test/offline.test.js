'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

const pages = fs.readdirSync(root).filter(name=>name.endsWith('.html')).sort();
assert.deepEqual(pages,['index.html']);

for (const name of pages) test(name+' uses local resources and blocks form and network requests', () => {
  const html = fs.readFileSync(path.join(root,name), 'utf8');
  assert.match(html,/default-src 'none'/);
  assert.match(html,/connect-src 'none'/);
  assert.match(html,/form-action 'none'/);
  assert.doesNotMatch(html,/<(?:form|iframe|object|base)\b|\son[a-z]+=/i);
  for(const match of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) {
    assert.match(match[1],/^[a-zA-Z0-9._/-]+$/);
    assert.ok(!match[1].includes('..') && fs.existsSync(path.join(root,match[1])));
  }
  for (const [,url] of html.matchAll(/<a\b[^>]*?href="([^"]+)"/g)) {
    if (url.startsWith('https://')) {
      assert.ok(['quality-ndt.com','creativecommons.org'].includes(new URL(url).hostname));
    } else if (url.startsWith('#')) {
      assert.ok(html.includes('id="'+url.slice(1)+'"'));
    } else {
      assert.ok(!url.includes('..') && fs.statSync(path.join(root,url)).isFile());
    }
  }
});

test('app scripts do not send or persist data or interpret HTML input', () => {
  for(const f of fs.readdirSync(path.join(root,'src')).filter(s=>s.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(root,'src',f),'utf8');
    assert.doesNotMatch(code,/localStorage|sessionStorage|indexedDB|document\.cookie|XMLHttpRequest|sendBeacon|\.postMessage\(|fetch\(|\.innerHTML\s*=|\.insertAdjacentHTML\(|\beval\(|new WebSocket/);
  }
});

test('the downloadable example matches the fictional rows used by the app', () => {
  const {example,parseRows}=require('../src/ledger.js');
  const csv=fs.readFileSync(path.join(root,'examples','fictional-log.csv'),'utf8');
  assert.deepEqual(parseRows(csv),parseRows(example));
});
