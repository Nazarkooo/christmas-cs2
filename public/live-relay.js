// Appexoft Christmas CS2 League — live score relay for FastCup.
// Started from the organiser's bookmark on a public FastCup match page. Reads the score that FastCup shows
// in this tab and sends it to the league site on every change and every 10 s. Nothing else is read or sent.
(function () {
  var me = document.currentScript && document.currentScript.src;
  if (!me) return;
  var q = new URL(me).searchParams;
  var M = q.get('m'), T = q.get('t'), ORIGIN = new URL(me).origin;
  if (!/fastcup\.net$/.test(location.hostname) || !/\/cs2\/matches\/\d+/.test(location.pathname)) { alert('Відкрийте сторінку матчу FastCup (fastcup.net/cs2/matches/…) і натисніть закладку ще раз.'); return; }
  if (window.__appexRelay) window.__appexRelay.stop();

  function read() {
  const num = (s) => { const t = String(s || '').trim(); return /^\d{1,2}$/.test(t) ? +t : null; };
  const fixed = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const big = document.querySelector('[class*="text-[52px]"]');
  let bigScore = null, status = '', card = null;
  if (big) {
    const v = [...big.children].map((c) => num(c.textContent)).filter((x) => x !== null);
    if (v.length === 2) bigScore = { left: v[0], right: v[1] };
    card = big.closest('[class*="rounded-[inherit]"]') || big.parentElement;
    status = (card.querySelector('.text-center') || {}).textContent || '';
  }
  const pageText = document.body.innerText;
  if (/Матч завершено|Match finished|Матч окончен/i.test(pageText)) status += ' завершено';
  const tiles = [];
  for (const nameEl of document.querySelectorAll('div.leading-none.font-bold')) {
    if (card && card.contains(nameEl)) continue;
    const box = nameEl.parentElement;
    const sc = [...box.querySelectorAll('.absolute.font-bold')];
    const l = sc.find((e) => /left-/.test(e.className)), r = sc.find((e) => /right-/.test(e.className));
    tiles.push({ name: nameEl.textContent.trim().slice(0, 40) || null, left: l ? num(l.textContent) : null, right: r ? num(r.textContent) : null, live: !!box.querySelector('time') });
  }
  // Player columns: the smallest container around the score card that holds the team lists.
  let area = card;
  while (area && area.parentElement && area.querySelectorAll('a[href*="/cs2/id"]').length < 4) area = area.parentElement;
  const mid = big ? (() => { const r = big.getBoundingClientRect(); return r.left + r.width / 2; })() : innerWidth / 2;
  const left = [], right = [];
  const seen = new Set();
  for (const a of (area || document).querySelectorAll('a[href*="/cs2/id"]')) {
    if (fixed(a)) continue;
    const m = (a.getAttribute('href') || '').match(/\/cs2\/(id\d+)/);
    if (!m || seen.has(m[1])) continue;
    seen.add(m[1]);
    const r = a.getBoundingClientRect();
    if (!r.width) continue;
    const nickEl = [...a.querySelectorAll('*')].find((e) => !e.children.length && e.textContent.trim().length > 1 && !/^\d+$/.test(e.textContent.trim()));
    const p = { nick: (a.getAttribute('aria-label') || (nickEl && nickEl.textContent) || a.textContent).trim().slice(0, 64), profileId: m[1] };
    (r.left + r.width / 2 < mid ? left : right).push(p);
  }
  return { url: location.href.split('?')[0], tiles, big: bigScore, status: status.trim().slice(0, 200), left: left.slice(0, 12), right: right.slice(0, 12) };
  }

  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;left:16px;bottom:16px;max-width:320px;padding:10px 12px;border-radius:12px;background:#0f1424;color:#e8eefc;font:13px/1.35 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.45);border:1px solid #f5c542';
  box.innerHTML = '<b style="color:#f5c542">Appexoft Live</b> <span data-s>запуск…</span><div data-d style="opacity:.7;margin-top:4px"></div><button data-x style="margin-top:6px;background:none;border:1px solid #556;color:#e8eefc;border-radius:6px;padding:2px 8px;cursor:pointer">Зупинити</button>';
  document.body.appendChild(box);
  var sEl = box.querySelector('[data-s]'), dEl = box.querySelector('[data-d]');

  var last = '', lastSent = 0, busy = false, timer = null, obs = null, debounce = null;
  function send(force) {
    if (busy) return;
    var p; try { p = read(); } catch (e) { sEl.textContent = 'не вдалося прочитати сторінку'; return; }
    var key = JSON.stringify([p.tiles, p.big, p.status, p.left.length, p.right.length]);
    if (!force && key === last && Date.now() - lastSent < 10000) return;
    busy = true;
    fetch(ORIGIN + '/api/live/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ m: M, t: T }, p)) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (r) {
        last = key; lastSent = Date.now();
        if (!r.ok || !r.j.ok) { sEl.textContent = 'помилка: ' + ((r.j && (r.j.error || r.j.reason)) || 'невідома'); sEl.style.color = '#ff6b6b'; return; }
        var cur = r.j.maps.filter(function (x) { return !x.finished; })[0] || r.j.maps[r.j.maps.length - 1];
        sEl.textContent = 'передає ✓ ' + cur.a + ':' + cur.b; sEl.style.color = '#4ade80';
        dEl.textContent = 'Оновлено ' + new Date().toLocaleTimeString() + (r.j.matched ? '' : ' · гравців не впізнано, перевірте сторони в адмінці');
      })
      .catch(function () { sEl.textContent = 'немає зв’язку з сайтом, повторюю…'; sEl.style.color = '#f5c542'; })
      .then(function () { busy = false; });
  }
  obs = new MutationObserver(function () { clearTimeout(debounce); debounce = setTimeout(function () { send(false); }, 400); });
  obs.observe(document.body, { subtree: true, childList: true, characterData: true });
  timer = setInterval(function () { send(true); }, 10000);
  window.__appexRelay = { stop: function () { clearInterval(timer); if (obs) obs.disconnect(); box.remove(); window.__appexRelay = null; } };
  box.querySelector('[data-x]').onclick = function () { window.__appexRelay && window.__appexRelay.stop(); };
  send(true);
})();
