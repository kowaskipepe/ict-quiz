/* ICT Quiz Time — student app.
   Reads data/quiz.json (edited from admin.html), shows chapters → subsections,
   runs a timed MCQ quiz and shows the score. No build step, no server needed. */
{
  const app = document.getElementById('app');
  const STORE = 'ictquiz.best.v1';
  let DATA = null;
  let quiz = null;      // current quiz state
  let tick = null;      // timer interval

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = ms => { const t = Math.floor(ms / 1000); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const LETTERS = 'ABCDEFGH';

  function loadBest() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } }
  function saveBest(key, rec) {
    const all = loadBest(); const old = all[key];
    const better = !old || rec.pct > old.pct || (rec.pct === old.pct && rec.ms < old.ms);
    if (better) { all[key] = rec; try { localStorage.setItem(STORE, JSON.stringify(all)); } catch {} }
    return better && !!old;
  }

  async function load() {
    try {
      const r = await fetch('data/quiz.json?v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      DATA = await r.json();
    } catch (e) {
      app.innerHTML = '<p class="empty">Oops! The quizzes could not load. Please check the internet and refresh the page.</p>';
      return;
    }
    const t = DATA.settings?.siteTitle || 'ICT Quiz Time';
    document.getElementById('siteTitle').textContent = t;
    document.title = t;
    route();
  }

  function findSub(chId, subId) {
    const ch = DATA.chapters.find(c => c.id === chId);
    if (!ch) return null;
    if (subId === '_mix') {
      const pool = ch.subsections.flatMap(s => s.questions);
      return { ch, sub: { id: '_mix', title: 'Chapter Challenge', icon: '🏆', questions: shuffle(pool).slice(0, 10) } };
    }
    const sub = ch.subsections.find(s => s.id === subId);
    return sub ? { ch, sub } : null;
  }

  function route() {
    stopTimer();
    const h = location.hash.replace(/^#/, '');
    const m = h.match(/^quiz\/([^/]+)\/([^/]+)$/);
    if (m) {
      const found = findSub(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
      if (found && found.sub.questions.length) return showStart(found.ch, found.sub);
    }
    showHome();
  }

  /* ---------- Home ---------- */
  function showHome() {
    quiz = null;
    const best = loadBest();
    const name = DATA.settings?.studentName;
    const chapters = DATA.chapters.filter(c => c.subsections.some(s => s.questions.length));
    let html = `<section class="hello"><div class="wave" aria-hidden="true">👋</div><div>
      <h1>Hi ${esc(name || 'there')}!</h1><p>Pick a topic, press start, and beat the clock.</p></div></section>`;
    if (!chapters.length) html += '<p class="empty">No quizzes yet. Check back soon!</p>';
    chapters.forEach((ch, ci) => {
      const subs = ch.subsections.filter(s => s.questions.length);
      const total = subs.reduce((n, s) => n + s.questions.length, 0);
      html += `<section class="chapter"><div class="chapter-head"><span class="chip">Chapter ${ci + 1}</span><h2>${esc(ch.title)}</h2></div><div class="grid">`;
      subs.forEach(s => {
        const b = best[ch.id + '/' + s.id];
        html += `<button class="topic" data-go="${esc(ch.id)}/${esc(s.id)}">
          <span class="ic" aria-hidden="true">${esc(s.icon || '📘')}</span>
          <span><h3>${esc(s.title)}</h3><div class="meta">${s.questions.length} questions${b ? ` · <span class="best">Best ${b.score}/${b.total}</span>` : ''}</div></span></button>`;
      });
      if (total >= 6) {
        const b = best[ch.id + '/_mix'];
        html += `<button class="topic mix" data-go="${esc(ch.id)}/_mix"><span class="ic" aria-hidden="true">🏆</span>
          <span><h3>Chapter Challenge</h3><div class="meta">10 random questions${b ? ` · Best ${b.score}/${b.total}` : ''}</div></span></button>`;
      }
      html += '</div></section>';
    });
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }

  /* ---------- Start screen ---------- */
  function showStart(ch, sub) {
    const n = sub.questions.length;
    const hard = sub.questions.filter(q => q.challenge).length;
    quiz = { ch, sub, qs: DATA.settings?.shuffleQuestions ? shuffle(sub.questions) : sub.questions.slice(), i: 0, answers: [], start: 0, ms: 0, done: false };
    app.innerHTML = `${bar(sub.title)}
      <section class="card start">
        <div class="big-ic" aria-hidden="true">${esc(sub.icon || '📘')}</div>
        <h1>${esc(sub.title)}</h1>
        <p>${esc(ch.title)}</p>
        <div class="facts"><div>📝 ${n} questions</div>${hard ? `<div>⭐ ${hard} challenge</div>` : ''}<div>⏱️ Timer on</div></div>
        <p>The timer starts when you press <b>Start</b> and stops after your last answer.</p>
        <div class="actions"><button class="btn go" id="startBtn">Start ▶</button></div>
      </section>`;
    document.getElementById('startBtn').focus();
    window.scrollTo(0, 0);
  }

  function bar(title) {
    return `<div class="bar"><button class="back" data-home>← Topics</button><span class="title">${esc(title)}</span>
      <span class="timer" id="timer"><span class="dot"></span><span id="clock">${fmt(quiz?.ms || 0)}</span></span></div>`;
  }

  /* ---------- Timer ---------- */
  function startTimer() {
    quiz.start = performance.now();
    const el = document.getElementById('timer'); el && el.classList.add('running');
    tick = setInterval(() => {
      quiz.ms = performance.now() - quiz.start;
      const c = document.getElementById('clock'); if (c) c.textContent = fmt(quiz.ms);
    }, 250);
  }
  function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }

  /* ---------- Question ---------- */
  function showQuestion() {
    const q = quiz.qs[quiz.i], n = quiz.qs.length;
    const pct = (quiz.i / n) * 100;
    app.innerHTML = `${bar(quiz.sub.title)}
      <div class="progress" aria-hidden="true"><span style="width:${pct}%"></span></div>
      <section class="card">
        <div class="qnum">Question ${quiz.i + 1} of ${n} ${q.challenge ? '<span class="badge">⭐ Challenge</span>' : ''}</div>
        <h2 class="question">${esc(q.q)}</h2>
        <div class="options">${q.options.map((o, k) => `<button class="opt" data-k="${k}"><span class="letter">${LETTERS[k]}</span><span>${esc(o)}</span></button>`).join('')}</div>
        ${q.hint ? '<button class="hint-btn" id="hintBtn">💡 Need a hint?</button><div id="hintBox"></div>' : ''}
        <div id="fb"></div>
      </section>`;
    document.getElementById('timer').classList.add('running');
    document.getElementById('clock').textContent = fmt(quiz.ms);
    window.scrollTo(0, 0);
  }

  function answer(k) {
    if (quiz.done || quiz.answers[quiz.i] !== undefined) return;
    const q = quiz.qs[quiz.i], last = quiz.i === quiz.qs.length - 1;
    quiz.answers[quiz.i] = k;
    if (last) { // stop the clock the moment the final answer is given
      quiz.ms = performance.now() - quiz.start; stopTimer(); quiz.done = true;
      const t = document.getElementById('timer'); t.classList.remove('running'); t.classList.add('stopped');
      document.getElementById('clock').textContent = fmt(quiz.ms);
    }
    const ok = k === q.answer;
    const instant = DATA.settings?.instantFeedback !== false;
    document.querySelectorAll('.opt').forEach(b => {
      b.disabled = true;
      const j = +b.dataset.k;
      if (instant) { if (j === q.answer) b.classList.add('right'); else if (j === k) b.classList.add('wrong'); }
      else if (j === k) b.classList.add('picked');
    });
    document.querySelector('.progress span').style.width = ((quiz.i + 1) / quiz.qs.length * 100) + '%';
    const fb = document.getElementById('fb');
    const label = last ? 'See my score 🎉' : 'Next →';
    if (instant) {
      const praise = ['Great job!', 'Awesome!', 'You got it!', 'Super!', 'Well done!'][Math.floor(Math.random() * 5)];
      fb.innerHTML = `<div class="feedback ${ok ? 'good' : 'bad'}"><b>${ok ? praise : 'Not quite!'}</b>${q.explain ? esc(q.explain) : (ok ? '' : 'The right answer is ' + esc(q.options[q.answer]) + '.')}</div>
        <div class="next-row"><button class="btn" id="nextBtn">${label}</button></div>`;
      document.getElementById('nextBtn').focus({ preventScroll: true });
      fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      setTimeout(next, 450);
    }
  }

  function next() {
    if (quiz.i < quiz.qs.length - 1) { quiz.i++; showQuestion(); }
    else showResult();
  }

  /* ---------- Result ---------- */
  function star(on) {
    return `<svg viewBox="0 0 24 24" class="${on ? 'on' : ''}" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" fill="${on ? '#ffc21a' : '#d3dcf0'}" stroke="${on ? '#e59a00' : '#c2cbe2'}" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  }
  function showResult() {
    const n = quiz.qs.length;
    const score = quiz.qs.reduce((s, q, i) => s + (quiz.answers[i] === q.answer ? 1 : 0), 0);
    const pct = Math.round(score / n * 100);
    const stars = pct >= 90 ? 3 : pct >= 70 ? 2 : pct >= 40 ? 1 : 0;
    const msg = pct === 100 ? 'Perfect score! You are a superstar!' : pct >= 90 ? 'Amazing work!' : pct >= 70 ? 'Great job! Almost there!' : pct >= 40 ? 'Good try! Practice makes perfect.' : "Keep going, you'll get it next time!";
    const key = quiz.ch.id + '/' + quiz.sub.id;
    const newBest = saveBest(key, { score, total: n, pct, ms: Math.round(quiz.ms), at: Date.now() });
    const avg = n ? quiz.ms / n / 1000 : 0;
    app.innerHTML = `${bar(quiz.sub.title)}
      <section class="card result">
        <div class="stars">${star(stars >= 1)}${star(stars >= 2)}${star(stars >= 3)}</div>
        <div class="score-big">${score}/${n}</div>
        <h1>${msg}</h1>
        ${newBest ? '<div class="newbest">🎉 New best score!</div>' : ''}
        <div class="stats"><div><b>${pct}%</b><span>Score</span></div><div><b>${fmt(quiz.ms)}</b><span>Total time</span></div><div><b>${avg.toFixed(1)}s</b><span>Per question</span></div></div>
        <div class="actions"><button class="btn go" id="again">Try again ↻</button><button class="btn alt" data-home>All topics</button></div>
        <div class="review"><h2>Check your answers</h2>
          ${quiz.qs.map((q, i) => { const a = quiz.answers[i], ok = a === q.answer; return `<div class="rv ${ok ? '' : 'no'}">
            <p>${ok ? '✅' : '❌'} ${i + 1}. ${esc(q.q)}</p>
            ${ok ? `<small>Your answer: ${esc(q.options[a])}</small>` : `<small>Your answer: ${esc(q.options[a] ?? '—')}</small><small><b>Correct: ${esc(q.options[q.answer])}</b></small>`}
            ${q.explain && !ok ? `<small class="ex">${esc(q.explain)}</small>` : ''}</div>`; }).join('')}
        </div>
      </section>`;
    const t = document.getElementById('timer'); t.classList.add('stopped');
    window.scrollTo(0, 0);
  }

  /* ---------- Events ---------- */
  app.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) { const [c, s] = go.dataset.go.split('/'); location.hash = 'quiz/' + encodeURIComponent(c) + '/' + encodeURIComponent(s); return; }
    if (e.target.closest('[data-home]')) { location.hash = 'home'; if (location.hash === '#home') route(); return; }
    if (e.target.closest('#startBtn')) { showQuestion(); startTimer(); return; }
    const opt = e.target.closest('.opt'); if (opt && !opt.disabled) { answer(+opt.dataset.k); return; }
    if (e.target.closest('#nextBtn')) { next(); return; }
    if (e.target.closest('#hintBtn')) { const q = quiz.qs[quiz.i]; const box = document.getElementById('hintBox'); box.innerHTML = `<div class="hint">💡 ${esc(q.hint)}</div>`; e.target.closest('#hintBtn').remove(); return; }
    if (e.target.closest('#again')) { const r = findSub(quiz.ch.id, quiz.sub.id); showStart(r.ch, r.sub); return; }
  });
  document.addEventListener('keydown', e => {
    if (!quiz || !document.querySelector('.opt')) return;
    const k = 'abcdefgh'.indexOf(e.key.toLowerCase());
    if (k >= 0 && k < quiz.qs[quiz.i].options.length && quiz.answers[quiz.i] === undefined) answer(k);
  });
  window.addEventListener('hashchange', route);
  load();
}
