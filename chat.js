/* "Ask Janitha", the chat assistant (called echo in the code). Every answer comes from chat-facts.js and is worked out here in the page: nothing typed is sent or saved anywhere.
   Visitors who want to write get Janitha's email, LinkedIn, Fiverr and GitHub. */
{
  const $ = s => document.querySelector(s), box = $('#echo'), talk = $('#talk'), ask = $('#ask'), greet = $('#greet'), q = $('#q'), phone = matchMedia('(max-width:760px)');
  const MAIL = 'sjpjanitha@gmail.com', WAYS = [['LinkedIn', 'https://www.linkedin.com/in/janitha-samaraweera-445bb4224/'], ['Fiverr', 'https://www.fiverr.com/luckyy_j'], ['GitHub', 'https://github.com/SJPJANITHA']];
  let started = false, last = null, missed = 0, typed = ''; // last: the topic just answered; missed: unclear answers in a row; typed: the visitor's last own question

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const link = (text, href) => { const a = el('a', '', text); a.href = href; if (/^https/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
  const flag = (name, a) => { a.insertAdjacentHTML('afterbegin', `<i class="flag ${name}"><svg aria-hidden="true"><use href="#i-${name}"/></svg></i>`); return a; };
  const button = (text, run) => { const b = el('button', '', text); b.type = 'button'; b.onclick = run; return b; };
  const toEnd = () => { const m = [...talk.querySelectorAll('.me')].at(-1); talk.scrollTo({ top: m && talk.scrollHeight - m.offsetTop > talk.clientHeight ? m.offsetTop - 14 : talk.scrollHeight, behavior: 'instant' }); }; // keep the question in view above its answer
  const say = (who, text) => talk.append(el('p', who, text));
  const offer = ids => {
    const row = el('div', 'next');
    for (const id of [...new Set(ids)].filter(id => id !== 'message' && ECHO.get(id)?.ask).slice(0, 4)) { const f = ECHO.get(id); row.append(button(f.ask, () => { begin(f.ask); missed = 0; answer([f]); toEnd(); (phone.matches ? box : q).focus({ preventScroll: true }); })); }
    if (row.children.length) talk.append(row);
  };
  const begin = text => { talk.querySelectorAll('.next').forEach(e => e.remove()); say('me', text); };

  /* Ways to reach Janitha. The address is written out too, for anyone whose browser has no mail app. */
  const contact = () => {
    const c = el('div', 'contact'), row = el('div', 'links'), mail = el('p', 'mail'), at = el('span', '', MAIL);
    const copy = button('Copy', async () => {
      let ok = false; try { await navigator.clipboard.writeText(MAIL); ok = true; } catch { }
      if (!ok) { getSelection().selectAllChildren(at); try { ok = document.execCommand('copy'); } catch { } }
      copy.textContent = ok ? 'Copied' : 'Selected, now copy it'; setTimeout(() => { copy.textContent = 'Copy'; }, 2500);
    }); copy.setAttribute('aria-label', 'Copy the email address'); copy.setAttribute('aria-live', 'polite');
    mail.append(at, copy);
    row.append(flag('mail', link('Write an email', `mailto:${MAIL}?subject=${encodeURIComponent('Project enquiry')}&body=${encodeURIComponent('Hello Janitha,\n\n' + (typed ? typed + '\n\n' : '') + 'Where the site is:\nWhat data I have:\nWhat I need:\n')}`)), ...WAYS.map(w => flag(w[0].toLowerCase(), link(...w))));
    c.append(mail, row); talk.append(c);
  };

  const answer = (facts, r = {}) => {
    say('bot', (r.unsure ? 'I can’t speak to every part of that, but here is what I know. ' : '') + facts.map(f => f.say).join('\n\n') + (r.partly ? '\n\nThat may not cover everything you asked. Ask me the rest one at a time.' : ''));
    const row = el('div', 'links'), done = new Set();
    for (const f of facts) {
      if (f.go && !done.has(f.go[1])) { done.add(f.go[1]); const a = link(f.go[0], '#'); a.onclick = e => { e.preventDefault(); if (phone.matches) open(false); $(f.go[1]).scrollIntoView(); }; row.append(a); }
      for (const [t, u] of f.links || []) if (!done.has(u)) { done.add(u); row.append(link(t, u)); }
    }
    if (row.children.length) talk.append(row);
    if (facts.some(f => f.contact)) contact();
    last = facts.at(-1); offer([...facts.flatMap(f => f.then), ...r.guess || []].filter(id => !facts.some(f => f.id === id)));
  };
  const reply = text => {
    const r = ECHO.respond(text, last); if (r.facts.length) { missed = 0; return answer(r.facts, r); }
    if (r.more) { say('bot', 'Happy to. Which of these would help?'); return offer(r.guess); }
    const ids = r.guess.length ? r.guess : ['services', 'price', 'hydai'];
    last = { id: '', then: [] };
    say('bot', r.foreign ? 'Sorry, I only understand English. You can write to Janitha directly.'
      : ++missed > 1 ? 'I’m still not following, sorry. Janitha can answer you personally.'
      : r.lost ? 'Sorry, I missed your point. Tell me in a few words what you’d like to know, or pick one of these.'
      : r.guess.length ? 'I’m not sure I followed. Is it one of these? If not, Janitha can answer you personally.'
      : 'I don’t have an answer to that, and I’d rather not guess. I can help with services, prices, files, survey terms and HyDAI LK. For anything else, ask Janitha.');
    if (r.foreign || missed > 1 || !r.lost && !r.guess.length) contact();
    offer(ids);
  };

  const rest = () => document.querySelectorAll('body > header, body > main, body > nav, body > footer, #ask').forEach(e => e.inert = !box.hidden && phone.matches);
  const open = on => {
    box.hidden = !on; greet.hidden = true; ask.setAttribute('aria-expanded', on); rest(); if (!on) { ask.focus({ preventScroll: true }); return; }
    if (!started) { started = true; say('bot', 'Hello. I can tell you what Janitha makes, what to send, how a project runs and what survey terms mean. What are you working on?'); offer(['services', 'start', 'price', 'hydai']); }
    (phone.matches ? box : q).focus({ preventScroll: true });
  };
  ask.onclick = () => open(box.hidden); $('#echo-x').onclick = () => open(false); $('#greet-open').onclick = () => open(true); $('#greet-x').onclick = () => { greet.hidden = true; };
  phone.addEventListener('change', rest);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) open(false); });
  $('#note').onclick = () => { const f = ECHO.get('message'); begin(f.ask); missed = 0; answer([f]); toEnd(); };
  $('#say').onsubmit = e => { e.preventDefault(); const t = q.value.trim(); if (!t) return; q.value = ''; begin(t); reply(t); if (!['message', 'thanks', 'hello', 'praise'].includes(last?.id) && t.length > 11) typed = t; toEnd(); };

  /* A short hello soon after someone arrives, once per visit. */
  let met; try { met = sessionStorage.getItem('met'); sessionStorage.setItem('met', 1); } catch { }
  if (!met) setTimeout(() => {
    if (started || scrollY > innerHeight * .6 || $('#rail').classList.contains('open')) return;
    greet.hidden = false; const g = greet.getBoundingClientRect();
    if ([...document.querySelectorAll('#surface .text > *')].some(e => { const r = e.getBoundingClientRect(); return r.right > g.left - 8 && r.left < g.right && r.bottom > g.top && r.top < g.bottom + 8; })) { greet.hidden = true; return; }
    const go = () => { if (scrollY > innerHeight * .6) { greet.hidden = true; removeEventListener('scroll', go); } }; addEventListener('scroll', go, { passive: true });
    setTimeout(() => { if (!greet.matches(':hover,:focus-within')) greet.hidden = true; }, 12000);
  }, 2500);
}
