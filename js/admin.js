/* Quiz Admin — edits data/quiz.json and saves it to GitHub through the contents API.
   Without a token it still works as an offline editor (download / load file). */
{
  const $ = id => document.getElementById(id);
  const LS = { cfg: 'ictquiz.admin.cfg', draft: 'ictquiz.admin.draft' };
  const LETTERS = 'ABCDEFGH';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const slug = s => (String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item') + '-' + Math.random().toString(36).slice(2, 6);
  const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }, del(k) { try { localStorage.removeItem(k); } catch {} } };

  let data = null, sha = null, dirty = false, chIdx = 0, subIdx = 0;
  let cfg = ls.get(LS.cfg) || {};

  /* ---------- status + modal ---------- */
  function status(text, kind = '') { const s = $('status'); s.textContent = text; s.className = 'status ' + kind; }
  function markDirty() {
    dirty = true; ls.set(LS.draft, data); status('Unsaved changes', 'dirty');
    $('saveBtn').disabled = false;
  }
  function modal(title, bodyHtml, okLabel = 'OK') {
    return new Promise(res => {
      $('mTitle').textContent = title; $('mBody').innerHTML = bodyHtml; $('mOk').textContent = okLabel;
      $('modal').hidden = false;
      const first = $('mBody').querySelector('input,textarea'); (first || $('mOk')).focus();
      const done = v => { $('modal').hidden = true; $('mOk').onclick = $('mCancel').onclick = null; res(v); };
      $('mOk').onclick = () => done(true); $('mCancel').onclick = () => done(false);
    });
  }
  async function ask(title, label, value = '') {
    const ok = await modal(title, `<label>${esc(label)}<input id="mIn" value="${esc(value)}"></label>`);
    return ok ? $('mIn').value.trim() : null;
  }
  const confirmBox = (title, text, ok = 'Delete') => modal(title, `<p>${esc(text)}</p>`, ok);

  /* ---------- GitHub ---------- */
  function guessRepo() {
    const h = location.hostname;
    if (h.endsWith('.github.io')) {
      const owner = h.split('.')[0], seg = location.pathname.split('/').filter(Boolean)[0];
      return { owner, repo: seg && !seg.endsWith('.html') ? seg : owner + '.github.io' };
    }
    return {};
  }
  const b64enc = str => { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const b64dec = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0)));
  const api = (path, opt = {}) => fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/${path}`, {
    ...opt, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + cfg.token, 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {}) }
  });
  const connected = () => cfg.owner && cfg.repo && cfg.token;

  async function loadFromGitHub() {
    const r = await api(`contents/data/quiz.json?ref=${encodeURIComponent(cfg.branch || 'main')}`);
    if (!r.ok) throw new Error(r.status === 401 ? 'The token was not accepted.' : r.status === 404 ? 'Could not find data/quiz.json in that repository/branch (or the token has no access).' : 'GitHub said ' + r.status);
    const j = await r.json(); sha = j.sha;
    return JSON.parse(b64dec(j.content));
  }
  async function saveToGitHub() {
    const body = { message: 'Update quiz questions', content: b64enc(JSON.stringify(data, null, 2) + '\n'), branch: cfg.branch || 'main' };
    if (sha) body.sha = sha;
    const r = await api('contents/data/quiz.json', { method: 'PUT', body: JSON.stringify(body) });
    if (r.status === 409) throw new Error('The file changed on GitHub since you loaded it. Download a backup, reload the page and try again.');
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'The token cannot write to this repository. Check it has Contents: Read and write.' : 'GitHub said ' + r.status);
    sha = (await r.json()).content.sha;
  }

  /* ---------- loading ---------- */
  async function loadPublic() { const r = await fetch('data/quiz.json?v=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return r.json(); }
  function normalise(d) {
    d.settings = Object.assign({ siteTitle: 'ICT Quiz Time', studentName: '', instantFeedback: true, shuffleQuestions: false }, d.settings || {});
    d.chapters = Array.isArray(d.chapters) ? d.chapters : [];
    d.chapters.forEach(c => { c.id ||= slug(c.title || 'chapter'); c.subsections ||= []; c.subsections.forEach(s => { s.id ||= slug(s.title || 'topic'); s.questions ||= []; }); });
    return d;
  }
  async function init() {
    const g = guessRepo();
    cfg = Object.assign({ branch: 'main' }, g, cfg);
    let fresh = null;
    try {
      if (connected()) { fresh = await loadFromGitHub(); status('Loaded from GitHub', 'ok'); }
      else { fresh = await loadPublic(); status('Not connected — connect GitHub to publish', 'err'); $('connectPanel').hidden = false; }
    } catch (e) {
      status(e.message, 'err'); $('connectPanel').hidden = false; $('gMsg').textContent = e.message;
      try { fresh = await loadPublic(); } catch { fresh = { chapters: [] }; }
    }
    const draft = ls.get(LS.draft);
    data = normalise(fresh);
    if (draft && JSON.stringify(draft) !== JSON.stringify(fresh)) {
      if (await modal('Unsaved changes found', '<p>You have edits from last time that were not published. Keep them?</p>', 'Keep my edits')) { data = normalise(draft); markDirty(); }
      else ls.del(LS.draft);
    }
    fillConnect(); render();
  }
  function fillConnect() { $('gOwner').value = cfg.owner || ''; $('gRepo').value = cfg.repo || ''; $('gBranch').value = cfg.branch || 'main'; $('gToken').value = cfg.token || ''; }

  /* ---------- render ---------- */
  const ch = () => data.chapters[chIdx];
  const sub = () => ch()?.subsections[subIdx];

  function render() {
    const s = data.settings;
    $('sTitle').value = s.siteTitle; $('sName').value = s.studentName; $('sInstant').checked = s.instantFeedback !== false; $('sShuffle').checked = !!s.shuffleQuestions;
    chIdx = Math.min(chIdx, Math.max(0, data.chapters.length - 1));
    $('chSel').innerHTML = data.chapters.length ? data.chapters.map((c, i) => `<option value="${i}" ${i === chIdx ? 'selected' : ''}>Chapter ${i + 1}: ${esc(c.title)}</option>`).join('') : '<option>No chapters yet</option>';
    ['chRename', 'chDel', 'chUp', 'chDown', 'subAdd'].forEach(id => $(id).disabled = !ch());
    renderSubs(); renderEditor();
  }
  function renderSubs() {
    const c = ch();
    if (!c) { $('subList').innerHTML = '<li class="empty">Add a chapter first</li>'; return; }
    subIdx = Math.min(subIdx, Math.max(0, c.subsections.length - 1));
    $('subList').innerHTML = c.subsections.map((s, i) => `<li class="${i === subIdx ? 'on' : ''}" data-sub="${i}">
      <span aria-hidden="true">${esc(s.icon || '📘')}</span><span class="nm">${esc(s.title)}</span><span class="ct">${s.questions.length}</span>
      <button class="mini" data-sup="${i}" title="Move up">↑</button><button class="mini" data-sdown="${i}" title="Move down">↓</button></li>`).join('') || '<li class="empty">No subsections yet</li>';
  }
  function problems(q) {
    const p = [];
    if (!q.q?.trim()) p.push('Question text is empty');
    const filled = q.options.filter(o => o.trim()).length;
    if (filled < 2) p.push('Needs at least 2 options');
    if (q.options.some(o => !o.trim())) p.push('An option is empty');
    if (!(q.answer >= 0 && q.answer < q.options.length)) p.push('Pick the correct answer');
    return p;
  }
  function renderEditor() {
    const s = sub(), ed = $('editor');
    if (!s) { ed.innerHTML = '<p class="empty">Add or pick a subsection to edit its questions.</p>'; return; }
    ed.innerHTML = `<div class="ed-head">
        <label>Icon<input id="subIcon" value="${esc(s.icon || '')}" maxlength="4"></label>
        <label>Subsection title<input id="subTitle" value="${esc(s.title)}"></label></div>
      <div class="ed-bar"><span class="count">${s.questions.length} questions · ${s.questions.filter(q => q.challenge).length} challenge</span>
        <button class="b small" data-act="addq">+ Question</button>
        <button class="b small ghost" data-act="paste">Paste many</button>
        <button class="b small danger" data-act="delsub">Delete subsection</button></div>
      <div id="qs">${s.questions.map(qHtml).join('') || '<p class="empty">No questions yet. Add one or paste many at once.</p>'}</div>
      ${s.questions.length ? '<button class="b small" data-act="addq">+ Question</button>' : ''}`;
  }
  function qHtml(q, i) {
    const p = problems(q);
    return `<div class="q ${p.length ? 'bad' : ''}" data-q="${i}">
      <div class="q-top"><span class="n">Question ${i + 1}</span>
        <label class="ck"><input type="checkbox" data-f="challenge" ${q.challenge ? 'checked' : ''}> ⭐ Challenge</label>
        <button class="b small ghost" data-act="qup" title="Move up">↑</button><button class="b small ghost" data-act="qdown" title="Move down">↓</button>
        <button class="b small ghost" data-act="qdup">Copy</button><button class="b small danger" data-act="qdel">Delete</button></div>
      <label>Question<textarea data-f="q" rows="2">${esc(q.q)}</textarea></label>
      <div class="opts">${q.options.map((o, k) => `<div class="opt-row">
        <input type="radio" name="ans${i}" data-ans="${k}" ${q.answer === k ? 'checked' : ''} title="Correct answer"><span class="lt">${LETTERS[k]}</span>
        <input type="text" data-opt="${k}" value="${esc(o)}" placeholder="Option ${LETTERS[k]}">
        ${q.options.length > 2 ? `<button class="x" data-act="odel" data-k="${k}" title="Remove option">×</button>` : ''}</div>`).join('')}
        ${q.options.length < 6 ? '<div><button class="b small ghost" data-act="oadd">+ Option</button></div>' : ''}</div>
      <div class="row2"><label>Explanation (shown after answering)<input data-f="explain" value="${esc(q.explain || '')}"></label>
        <label>Hint (optional)<input data-f="hint" value="${esc(q.hint || '')}"></label></div>
      ${p.length ? `<div class="warn">⚠ ${p.join(' · ')}</div>` : ''}<p class="help" style="margin:6px 0 0">Tick the round button next to the correct answer.</p></div>`;
  }

  /* ---------- paste parser ---------- */
  function parsePaste(text) {
    const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
    const out = [];
    for (const b of blocks) {
      const lines = b.split('\n').map(l => l.trim()).filter(Boolean);
      const q = { q: '', options: [], answer: -1, explain: '' };
      for (let l of lines) {
        let m;
        if ((m = l.match(/^\*?\s*\(?([a-hA-H])[\).:]\s+(.+)$/)) && q.q) {
          let t = m[2].trim(); const star = /^\*/.test(l) || /\s\*$|\(correct\)$/i.test(t);
          t = t.replace(/\s*\*$/, '').replace(/\s*\(correct\)$/i, '').trim();
          if (star) q.answer = q.options.length; q.options.push(t);
        } else if ((m = l.match(/^answer\s*[:\-]\s*\(?([a-hA-H])\)?/i))) q.answer = 'abcdefgh'.indexOf(m[1].toLowerCase());
        else if ((m = l.match(/^(explain|explanation)\s*[:\-]\s*(.+)$/i))) q.explain = m[2];
        else if ((m = l.match(/^hint\s*[:\-]\s*(.+)$/i))) q.hint = m[1];
        else if (/^(challenge|⭐)/i.test(l) && q.q) q.challenge = true;
        else if (!q.options.length) { if (/^⭐/.test(l)) { q.challenge = true; l = l.replace(/^⭐\s*/, ''); } l = l.replace(/^(q(uestion)?\s*)?\d+\s*[\).:]\s*/i, ''); q.q = q.q ? q.q + ' ' + l : l; }
      }
      if (q.q && q.options.length >= 2) out.push(q);
    }
    return out;
  }

  /* ---------- events ---------- */
  ['sTitle', 'sName'].forEach(id => $(id).addEventListener('input', () => { data.settings[id === 'sTitle' ? 'siteTitle' : 'studentName'] = $(id).value; markDirty(); }));
  $('sInstant').onchange = () => { data.settings.instantFeedback = $('sInstant').checked; markDirty(); };
  $('sShuffle').onchange = () => { data.settings.shuffleQuestions = $('sShuffle').checked; markDirty(); };

  $('chSel').onchange = () => { chIdx = +$('chSel').value; subIdx = 0; render(); };
  $('chAdd').onclick = async () => { const t = await ask('New chapter', 'Chapter title (as in the book)'); if (!t) return; data.chapters.push({ id: slug(t), title: t, subsections: [] }); chIdx = data.chapters.length - 1; subIdx = 0; markDirty(); render(); };
  $('chRename').onclick = async () => { const t = await ask('Rename chapter', 'Chapter title', ch().title); if (!t) return; ch().title = t; markDirty(); render(); };
  $('chDel').onclick = async () => { if (!(await confirmBox('Delete chapter?', `"${ch().title}" and all its questions will be removed.`))) return; data.chapters.splice(chIdx, 1); chIdx = Math.max(0, chIdx - 1); markDirty(); render(); };
  const moveCh = d => { const j = chIdx + d; if (j < 0 || j >= data.chapters.length) return; [data.chapters[chIdx], data.chapters[j]] = [data.chapters[j], data.chapters[chIdx]]; chIdx = j; markDirty(); render(); };
  $('chUp').onclick = () => moveCh(-1); $('chDown').onclick = () => moveCh(1);
  $('subAdd').onclick = async () => { const t = await ask('New subsection', 'Subsection title'); if (!t) return; ch().subsections.push({ id: slug(t), title: t, icon: '📘', questions: [] }); subIdx = ch().subsections.length - 1; markDirty(); render(); };

  $('subList').addEventListener('click', e => {
    const up = e.target.closest('[data-sup]'), dn = e.target.closest('[data-sdown]'), li = e.target.closest('[data-sub]');
    const list = ch().subsections;
    if (up || dn) { const i = +(up || dn).dataset[up ? 'sup' : 'sdown'], j = i + (up ? -1 : 1); if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; subIdx = j; markDirty(); renderSubs(); renderEditor(); return; }
    if (li) { subIdx = +li.dataset.sub; renderSubs(); renderEditor(); }
  });

  const ed = $('editor');
  ed.addEventListener('input', e => {
    const s = sub(); if (!s) return;
    if (e.target.id === 'subTitle') { s.title = e.target.value; markDirty(); renderSubs(); return; }
    if (e.target.id === 'subIcon') { s.icon = e.target.value; markDirty(); renderSubs(); return; }
    const box = e.target.closest('[data-q]'); if (!box) return;
    const q = s.questions[+box.dataset.q];
    if (e.target.dataset.f && e.target.type !== 'checkbox') { const v = e.target.value; if (e.target.dataset.f === 'hint' && !v) delete q.hint; else q[e.target.dataset.f] = v; }
    if (e.target.dataset.opt !== undefined) q.options[+e.target.dataset.opt] = e.target.value;
    markDirty();
  });
  ed.addEventListener('change', e => {
    const box = e.target.closest('[data-q]'); if (!box || (e.target.type !== 'radio' && e.target.type !== 'checkbox')) return;
    const q = sub().questions[+box.dataset.q];
    if (e.target.dataset.ans !== undefined) q.answer = +e.target.dataset.ans;
    if (e.target.dataset.f === 'challenge') { if (e.target.checked) q.challenge = true; else delete q.challenge; }
    markDirty(); refreshQ(+box.dataset.q);
  });
  ed.addEventListener('focusout', e => { const box = e.target.closest?.('[data-q]'); if (box && !box.contains(e.relatedTarget)) refreshQ(+box.dataset.q); });
  function refreshQ(i) { const old = ed.querySelector(`[data-q="${i}"]`); if (!old) return; const t = document.createElement('div'); t.innerHTML = qHtml(sub().questions[i], i); old.replaceWith(t.firstElementChild); ed.querySelector('.count').textContent = `${sub().questions.length} questions · ${sub().questions.filter(q => q.challenge).length} challenge`; }

  ed.addEventListener('click', async e => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const s = sub(), act = btn.dataset.act, box = btn.closest('[data-q]'), i = box ? +box.dataset.q : -1, qs = s.questions;
    if (act === 'addq') { qs.push({ q: '', options: ['', '', '', ''], answer: 0, explain: '' }); markDirty(); renderEditor(); renderSubs(); ed.querySelector(`[data-q="${qs.length - 1}"] textarea`)?.focus(); return; }
    if (act === 'delsub') { if (!(await confirmBox('Delete subsection?', `"${s.title}" and its ${qs.length} questions will be removed.`))) return; ch().subsections.splice(subIdx, 1); subIdx = Math.max(0, subIdx - 1); markDirty(); render(); return; }
    if (act === 'paste') {
      const ok = await modal('Paste many questions', `<p class="help">Leave a blank line between questions. Mark the correct option with * at the end. Optional lines: Explain:, Hint:, Challenge</p>
        <pre>1. Which part is the brain of the computer?
a) Monitor
b) CPU *
c) Mouse
Explain: The CPU controls everything.</pre><label>Your questions<textarea id="mIn" rows="10"></textarea></label>`, 'Add questions');
      if (!ok) return;
      const found = parsePaste($('mIn').value);
      if (!found.length) { await modal('Nothing added', '<p>No questions were recognised. Check the format and try again.</p>'); return; }
      found.forEach(q => { if (q.answer < 0) q.answer = 0; qs.push(q); });
      markDirty(); renderEditor(); renderSubs(); status(`Added ${found.length} questions — check the correct answers`, 'dirty'); return;
    }
    if (i < 0) return;
    if (act === 'qdel') { if (!(await confirmBox('Delete question?', qs[i].q || 'This empty question will be removed.'))) return; qs.splice(i, 1); }
    if (act === 'qdup') qs.splice(i + 1, 0, JSON.parse(JSON.stringify(qs[i])));
    if (act === 'qup' && i > 0) [qs[i - 1], qs[i]] = [qs[i], qs[i - 1]];
    if (act === 'qdown' && i < qs.length - 1) [qs[i + 1], qs[i]] = [qs[i], qs[i + 1]];
    if (act === 'oadd') qs[i].options.push('');
    if (act === 'odel') { const k = +btn.dataset.k; qs[i].options.splice(k, 1); if (qs[i].answer === k) qs[i].answer = 0; else if (qs[i].answer > k) qs[i].answer--; }
    markDirty(); renderEditor(); renderSubs();
  });

  $('saveBtn').onclick = async () => {
    const bad = [];
    data.chapters.forEach((c, ci) => c.subsections.forEach(s => s.questions.forEach((q, qi) => { if (problems(q).length) bad.push(`Chapter ${ci + 1} › ${s.title} › Question ${qi + 1}`); })));
    if (bad.length) { await modal('Fix these first', `<p>These questions are not finished:</p><pre>${esc(bad.slice(0, 12).join('\n'))}${bad.length > 12 ? '\n…' : ''}</pre>`); return; }
    if (!connected()) { $('connectPanel').hidden = false; $('gOwner').focus(); status('Connect GitHub to publish', 'err'); return; }
    $('saveBtn').disabled = true; status('Saving…');
    try { await saveToGitHub(); dirty = false; ls.del(LS.draft); status('Published! The site updates in about a minute', 'ok'); }
    catch (e) { $('saveBtn').disabled = false; status('Not saved', 'err'); await modal('Could not save', `<p>${esc(e.message)}</p>`); }
  };

  $('connectBtn').onclick = () => { $('connectPanel').hidden = !$('connectPanel').hidden; };
  $('gConnect').onclick = async () => {
    cfg = { owner: $('gOwner').value.trim(), repo: $('gRepo').value.trim(), branch: $('gBranch').value.trim() || 'main', token: $('gToken').value.trim() };
    if (!connected()) { $('gMsg').textContent = 'Fill in owner, repository and token.'; return; }
    ls.set(LS.cfg, cfg); $('gMsg').textContent = 'Connecting…';
    try {
      const remote = normalise(await loadFromGitHub());
      if (dirty && !(await modal('Keep your edits?', '<p>Connected. Keep the edits you made here, or load what is on GitHub?</p>', 'Keep my edits'))) { data = remote; dirty = false; ls.del(LS.draft); $('saveBtn').disabled = true; }
      else if (!dirty) data = remote;
      $('gMsg').textContent = 'Connected ✓'; status(dirty ? 'Unsaved changes' : 'Loaded from GitHub', dirty ? 'dirty' : 'ok'); $('connectPanel').hidden = true; render();
    } catch (e) { $('gMsg').textContent = e.message; status('Not connected', 'err'); }
  };
  $('gForget').onclick = () => { cfg.token = ''; ls.set(LS.cfg, cfg); $('gToken').value = ''; $('gMsg').textContent = 'Token removed from this browser.'; };

  $('dlBtn').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = 'quiz.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('upFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const d = normalise(JSON.parse(await f.text())); if (!(await confirmBox('Replace all questions?', 'Everything in the editor will be replaced by this file. Publish afterwards to make it live.', 'Replace'))) return; data = d; chIdx = subIdx = 0; markDirty(); render(); }
    catch { await modal('Wrong file', '<p>That file is not a valid quiz.json.</p>'); }
    e.target.value = '';
  };
  $('discardBtn').onclick = async () => { if (!(await confirmBox('Discard changes?', 'Your unpublished edits will be thrown away.', 'Discard'))) return; ls.del(LS.draft); dirty = false; location.reload(); };
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').hidden) $('mCancel').click(); });

  init();
}
