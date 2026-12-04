// Script iniettato nella copia di Wikipedia. Sostituisce il JS di MediaWiki (rimosso dal proxy)
// per le funzioni visibili, e manda gli eventi al performer.
(() => {
  const C = window.__lm || {};
  const sendEv = (type, data = {}) =>
    fetch('/api/event', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, ...data }), keepalive: true }).catch(() => {});

  const pathTitle = decodeURIComponent(location.pathname.replace(/^\/wiki\//, '')).replace(/_/g, ' ');
  const h1 = document.querySelector('#firstHeading .mw-page-title-main') || document.querySelector('#firstHeading');
  const TITLE = (h1 && h1.textContent.trim()) || pathTitle;
  if (location.pathname.startsWith('/wiki/')) sendEv('article.open', { title: TITLE });

  // ---------- Redirect comandato dal performer ----------
  // Titolo di sezione (h2/h3/h4) che lo spettatore sta guardando: l'ultimo passato sotto l'header.
  // La Wikipedia mobile vera, con #ancora, apre quella sezione e ci scorre sopra.
  const currentAnchor = () => {
    let id = '';
    for (const h of document.querySelectorAll('#mw-content-text h2[id], #mw-content-text h3[id], #mw-content-text h4[id]')) {
      const r = h.getBoundingClientRect();
      if (!r.height) continue; // dentro una sezione chiusa
      if (r.top < 120) id = h.id; else break;
    }
    return id;
  };
  const realUrl = (target) => {
    if (target === 'home') return C.wiki + '/wiki/' + C.main;
    const a = currentAnchor();
    return C.wiki + location.pathname + location.search + (a ? '#' + encodeURIComponent(a).replace(/%3A/g, ':') : '');
  };
  try {
    const es = new EventSource('/api/spectator-stream');
    es.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.type === 'redirect') location.replace(realUrl(d.target));
    };
  } catch {}

  // ---------- Impaginazione mobile (quello che fa MobileFrontend sul server di Wikipedia) ----------
  const out = document.querySelector('#mw-content-text .mw-parser-output');
  const KEY = C.key || location.pathname.replace(/^\/wiki\//, '');
  // Sulla pagina principale Wikipedia mobile non mostra titolo né azioni.
  if (KEY === C.main) { const pc = document.querySelector('.pre-content'); if (pc) pc.style.display = 'none'; }
  if (out) {
    // 1. Il primo paragrafo va prima dell'infobox.
    const lead = out.querySelector(':scope > section[data-mw-section-id="0"]') || out;
    const box = lead.querySelector(':scope > table.infobox, :scope > table.sinottico, :scope > table');
    const p = [...lead.querySelectorAll(':scope > p')].find((x) => x.textContent.trim().length > 20);
    if (box && p && box.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) box.before(p);

    // 2. Ogni sezione di primo livello: titolo + contenitore richiudibile + matita "modifica".
    out.querySelectorAll(':scope > section').forEach((sec) => {
      let head = sec.querySelector(':scope > .mw-heading2');
      if (!head) {
        const h2 = sec.querySelector(':scope > h2');
        if (!h2) return;
        head = document.createElement('div');
        head.className = 'mw-heading mw-heading2';
        h2.before(head);
        head.appendChild(h2);
      }
      const n = sec.dataset.mwSectionId || '';
      head.insertAdjacentHTML('beforeend', `<span class="mw-editsection"><a role="button" href="/w/index.php?title=${encodeURIComponent(KEY)}&amp;action=edit&amp;section=${n}" class="cdx-button cdx-button--size-large cdx-button--fake-button cdx-button--fake-button--enabled cdx-button--icon-only cdx-button--weight-quiet"><span class="minerva-icon minerva-icon--edit"></span><span>modifica</span></a></span>`);
      const box2 = document.createElement('div');
      box2.className = 'mw-collapsible-content';
      while (head.nextSibling) box2.appendChild(head.nextSibling);
      sec.appendChild(box2);
    });
  }

  // ---------- Sezioni richiudibili (solo mobile, come Minerva) ----------
  if (innerWidth < 720) {
    const chev = '<svg class="lm-chev" viewBox="0 0 20 20" fill="currentColor"><path d="m17.5 4.75-7.5 7.5-7.5-7.5L1 6.25l9 9 9-9z"/></svg>';
    document.querySelectorAll('#mw-content-text section').forEach((sec) => {
      const head = sec.querySelector(':scope > .mw-heading2');
      if (!head || !sec.querySelector(':scope > .mw-collapsible-content')) return;
      sec.classList.add('lm-collapsible');
      head.insertAdjacentHTML('afterbegin', chev);
      head.addEventListener('click', (e) => {
        if (e.target.closest('.mw-editsection')) return;
        sec.classList.toggle('lm-open');
        sendEv('article.scroll', { section: head.textContent.replace(/modifica/i, '').trim() });
      });
    });
    // Se si arriva con un'ancora (#Storia), la sezione si apre.
    const openHash = () => {
      if (!location.hash) return;
      const t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      const sec = t && t.closest('.lm-collapsible');
      if (sec) { sec.classList.add('lm-open'); t.scrollIntoView(); }
    };
    openHash();
    addEventListener('hashchange', openHash);
  }

  // ---------- Overlay di ricerca ----------
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ov = document.createElement('div');
  ov.id = 'lm-search';
  ov.hidden = true;
  ov.innerHTML = `
    <div class="lm-bar">
      <button class="lm-back" aria-label="Indietro"><svg viewBox="0 0 20 20" fill="currentColor"><path d="m4 10 7-7 1.4 1.4L7.8 9H18v2H7.8l4.6 4.6L11 17z"/></svg></button>
      <div class="lm-field">
        <svg class="lm-mag" viewBox="0 0 20 20" fill="currentColor"><path d="M12.2 13.6a7 7 0 1 1 1.4-1.4l5.4 5.4-1.4 1.4zM3 8a5 5 0 1 0 10 0A5 5 0 0 0 3 8"/></svg>
        <input type="search" placeholder="Cerca in Wikipedia" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">
        <button class="lm-clear" aria-label="Cancella"><svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path d="m4.3 2.9 5.7 5.7 5.7-5.7 1.4 1.4-5.7 5.7 5.7 5.7-1.4 1.4-5.7-5.7-5.7 5.7-1.4-1.4 5.7-5.7-5.7-5.7z"/></svg></button>
      </div>
    </div>
    <ul id="lm-results"></ul>`;
  document.body.appendChild(ov);
  const Q = ov.querySelector('input'), R = ov.querySelector('#lm-results'), X = ov.querySelector('.lm-clear');

  let last = [], seq = 0, timer;
  const openSearch = (initial = '') => {
    ov.hidden = false;
    Q.value = initial;
    X.classList.toggle('on', !!initial);
    R.innerHTML = '';
    Q.focus();
    sendEv('search.open');
    if (initial) Q.dispatchEvent(new Event('input'));
  };
  const closeSearch = () => { ov.hidden = true; Q.blur(); };
  ov.querySelector('.lm-back').onclick = closeSearch;
  X.onclick = () => { Q.value = ''; X.classList.remove('on'); R.innerHTML = ''; Q.focus(); sendEv('search.input', { q: '' }); };

  Q.addEventListener('input', () => {
    const q = Q.value;
    X.classList.toggle('on', !!q);
    sendEv('search.input', { q });
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const my = ++seq;
      const d = q.trim() ? await fetch('/api/search?q=' + encodeURIComponent(q)).then((r) => r.json()).catch(() => ({ pages: [] })) : { pages: [] };
      if (my !== seq) return;
      last = d.pages;
      const lq = q.trim().toLowerCase();
      R.innerHTML = d.pages.map((p) => {
        const hl = p.title.toLowerCase().startsWith(lq)
          ? '<b>' + esc(p.title.slice(0, lq.length)) + '</b>' + esc(p.title.slice(lq.length))
          : esc(p.title);
        const th = p.thumb ? ` style="background-image:url('${esc(p.thumb)}')"` : '';
        return `<li><a href="/wiki/${encodeURIComponent(p.key)}" data-t="${esc(p.title)}"><span class="lm-th"${th}></span><span><div class="lm-t">${hl}</div>${p.description ? `<div class="lm-d">${esc(p.description)}</div>` : ''}</span></a></li>`;
      }).join('') + (q.trim() ? `<li><a class="lm-full" href="/w/index.php?search=${encodeURIComponent(q)}&title=Speciale:Ricerca&fulltext=1" data-t="">Cerca pagine contenenti <b>${esc(q)}</b></a></li>` : '');
    }, 120);
  });
  R.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (a) sendEv('search.submit', { q: Q.value, chosen: a.dataset.t || Q.value });
  });
  Q.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = Q.value.trim();
    if (!q) return;
    const exact = last.find((p) => p.title.toLowerCase() === q.toLowerCase());
    sendEv('search.submit', { q, chosen: exact ? exact.title : q });
    location.href = exact ? '/wiki/' + encodeURIComponent(exact.key) : '/w/index.php?search=' + encodeURIComponent(q) + '&title=Speciale:Ricerca';
  });

  // Intercetta i comandi di ricerca della skin (icona lente, campo, form).
  const TRIGGER = '#searchIcon, .skin-minerva-search-trigger, #searchInput, #searchform input[name=search], .search-toggle, .vector-search-box-input';
  document.addEventListener('click', (e) => {
    if (ov.contains(e.target)) return;
    if (e.target.closest(TRIGGER)) { e.preventDefault(); e.stopPropagation(); openSearch(); }
  }, true);
  document.addEventListener('focusin', (e) => {
    if (!ov.contains(e.target) && e.target.matches && e.target.matches('input[name=search]')) { e.target.blur(); openSearch(e.target.value); }
  }, true);
  document.addEventListener('submit', (e) => {
    const inp = e.target.querySelector && e.target.querySelector('input[name=search]');
    if (inp && !ov.contains(e.target)) { e.preventDefault(); openSearch(inp.value); }
  }, true);

  // ---------- Sezione visibile ----------
  let lastSec = '', st;
  addEventListener('scroll', () => {
    clearTimeout(st);
    st = setTimeout(() => {
      let sec = '';
      for (const h of document.querySelectorAll('#mw-content-text h2, #mw-content-text h3')) {
        const r = h.getBoundingClientRect();
        if (r.height && r.top < 120) sec = h.textContent.trim();
      }
      if (sec !== lastSec) { lastSec = sec; sendEv('article.scroll', { section: sec || '(introduzione)' }); }
    }, 400);
  }, { passive: true });

  // ---------- Parola toccata (peek libero) ----------
  const content = document.getElementById('mw-content-text');

  // ---------- Force F5: cosa c'è sullo schermo quando lo spettatore si ferma ----------
  // Righe di testo (paragrafi ed elenchi) interamente visibili, con le parole nell'ordine in cui le vede.
  // Il calcolo usa la disposizione reale delle righe su QUEL telefono.
  const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu;
  function snapshot() {
    if (!content) return null;
    const hb = document.querySelector('.header-container');
    const top = Math.max(0, hb ? hb.getBoundingClientRect().bottom : 0) + 2;
    const bottom = innerHeight - 2;
    const lines = [];
    const blocks = [...content.querySelectorAll('p, li')].filter((el) => {
      if (el.closest('table, figure, .reflist, .references, .mw-references-wrap, #lm-search')) return false;
      if (el.querySelector('p, li')) return false;
      const r = el.getBoundingClientRect();
      return r.height && r.bottom > top && r.top < bottom;
    });
    for (const el of blocks) {
      const er = el.getBoundingClientRect();
      const startsInView = er.top >= top - 1, endsInView = er.bottom <= bottom + 1;
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => n.parentElement.closest('sup, style, .mw-ref, .reference, .noprint') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      });
      const mine = [];
      let cur = null;
      for (let n; (n = tw.nextNode());) {
        for (const m of n.textContent.matchAll(WORD_RE)) {
          const rg = document.createRange();
          rg.setStart(n, m.index);
          rg.setEnd(n, m.index + m[0].length);
          const r = rg.getClientRects()[0];
          if (!r) continue;
          if (!cur || Math.abs(r.top - cur.y) > r.height / 2) { cur = { y: r.top, h: r.height, w: [] }; mine.push(cur); }
          cur.w.push(m[0].replace(/['’-]+$/, ''));
        }
      }
      mine.forEach((ln, i) => {
        if (ln.y < top || ln.y + ln.h > bottom) return; // riga tagliata
        const ps = i === 0 && startsInView;
        lines.push({ w: ln.w, ps, pe: i === mine.length - 1 && endsInView, ...(ps && el.dataset.lmf ? { m: 1 } : {}) });
      });
    }
    return lines.slice(0, 40);
  }
  let lastSnap = '', snapT;
  const sendSnapshot = () => {
    clearTimeout(snapT);
    snapT = setTimeout(() => {
      if (!ov.hidden) return;
      const lines = snapshot();
      if (!lines || !lines.length) return;
      const sig = JSON.stringify(lines);
      if (sig === lastSnap) return;
      lastSnap = sig;
      sendEv('view.stop', { lines, section: currentAnchor().replace(/_/g, ' ') });
    }, 900);
  };
  if (location.pathname.startsWith('/wiki/') && content) {
    addEventListener('scroll', sendSnapshot, { passive: true });
    addEventListener('resize', sendSnapshot);
    content.addEventListener('click', sendSnapshot);
    setTimeout(sendSnapshot, 600);
  }
  // ---------- Force MOABT ----------
  // Se il mago l'ha acceso, la prima frase di ogni paragrafo non ancora visto viene sostituita con una versione
  // in cui la "prima parola lunga" è una parola force. Un paragrafo che è passato sullo schermo, anche per un attimo,
  // non cambia più: lo spettatore non vede mai il testo cambiare. Link e note restano gli elementi originali.
  if (location.pathname.startsWith('/wiki/') && content && KEY !== C.main) {
    const paras = [...content.querySelectorAll('p')].filter((el) =>
      !el.closest('table, figure, .reflist, .references, .mw-references-wrap, .infobox, .sinottico, .navbox') &&
      el.textContent.trim().length >= 80 && /^\s*[\p{L}«"(]/u.test(el.textContent)).slice(0, 40);
    const seen = new WeakSet();
    const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > -40 && r.top < innerHeight + 40; };
    const markSeen = () => paras.forEach((el) => { if (!seen.has(el) && onScreen(el)) seen.add(el); });
    markSeen();
    addEventListener('scroll', markSeen, { passive: true });
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) seen.add(e.target); }), { rootMargin: '40px 0px' });
      paras.forEach((el) => io.observe(el));
    }

    // Prima frase del paragrafo come testo con segnaposto: ⟦n⟧testo⟦/n⟧ per link e formattazione, ⟪n⟫ per note.
    const serialize = (el) => {
      const units = [];
      let str = '';
      for (const n of el.childNodes) {
        const u = { n, a: str.length };
        if (n.nodeType === 3) { u.kind = 't'; str += n.data; }
        else if (n.nodeType === 1 && !n.matches('sup, .mw-ref, .reference, style, link, .noprint') && n.textContent.trim()) {
          u.kind = 'w'; u.id = units.length; str += `⟦${u.id}⟧${n.textContent}⟦/${u.id}⟧`;
        } else if (n.nodeType === 1) { u.kind = 'a'; u.id = units.length; str += `⟪${u.id}⟫`; }
        else continue;
        u.b = str.length;
        units.push(u);
      }
      // Fine della prima frase, fuori dai segnaposto; oltre 400 caratteri si taglia a una parola.
      const inToken = (i) => units.some((u) => u.kind !== 't' && i > u.a && i < u.b);
      let cut = -1;
      const re = /[.!?](?=\s+[\p{Lu}«"(⟦])/gu;
      for (let m; (m = re.exec(str));) if (m.index >= 30 && !inToken(m.index + 1)) { cut = m.index + 1; break; }
      if (cut < 0 || cut > 400) {
        cut = Math.min(str.length, 300);
        while (cut < str.length && (inToken(cut) || !/\s/.test(str[cut]))) cut++;
      }
      return { units, str, cut, text: str.slice(0, cut), after: str.slice(cut, cut + 250).replace(/⟦\/?\d+⟧|⟪\d+⟫/g, '') };
    };

    // Sostituisce la prima frase: gli elementi originali (link, note) vengono riusati, il resto del paragrafo non si tocca.
    const apply = (el, ser, text) => {
      const frag = document.createDocumentFragment();
      const byId = new Map(ser.units.filter((u) => u.kind !== 't').map((u) => [String(u.id), u.n]));
      let last = 0;
      for (const m of text.matchAll(/⟦(\d+)⟧[\s\S]*?⟦\/\1⟧|⟪(\d+)⟫/g)) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        const node = byId.get(m[1] || m[2]);
        if (node) frag.appendChild(node);
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      let anchor = null;
      for (const u of ser.units) {
        if (u.b <= ser.cut) { if (u.n.parentNode === el && !frag.contains(u.n)) u.n.remove(); continue; }
        if (u.a < ser.cut) u.n.data = u.n.data.slice(ser.cut - u.a); // testo a cavallo del taglio
        anchor = u.n;
        break;
      }
      el.insertBefore(frag, anchor && anchor.parentNode === el ? anchor : null);
    };

    const batches = [];
    for (let i = 0; i < paras.length; i += 6) batches.push(paras.slice(i, i + 6));
    const sers = new Map();
    batches.forEach((batch, bi) => {
      const items = batch.map((el, k) => ({ el, id: bi * 6 + k })).filter(({ el }) => !seen.has(el));
      if (!items.length) return;
      items.forEach(({ el, id }) => sers.set(id, serialize(el)));
      fetch('/api/moabt', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: TITLE, paras: items.map(({ id }) => ({ id, text: sers.get(id).text, after: sers.get(id).after })) }),
      }).then((r) => r.json()).then((d) => {
        if (!d || !d.on) return;
        for (const it of d.items || []) {
          const item = items.find((x) => x.id === it.id);
          if (!item || seen.has(item.el) || onScreen(item.el)) continue;
          const ser = sers.get(it.id);
          if (it.text !== ser.text) {
            // Il paragrafo non deve essere cambiato nel frattempo (es. riaperto).
            if (serialize(item.el).text !== ser.text) continue;
            apply(item.el, ser, it.text);
          }
          item.el.dataset.lmf = '1';
        }
      }).catch(() => {});
    });
  }

  if (content) content.addEventListener('click', (e) => {
    if (e.target.closest('a, .mw-heading')) return;
    let node, off;
    if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(e.clientX, e.clientY); if (c) { node = c.offsetNode; off = c.offset; } }
    else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(e.clientX, e.clientY); if (r) { node = r.startContainer; off = r.startOffset; } }
    if (!node || node.nodeType !== 3) return;
    const txt = node.textContent;
    const isW = (ch) => /[\p{L}\p{N}'’-]/u.test(ch);
    let a = off, b = off;
    while (a > 0 && isW(txt[a - 1])) a--;
    while (b < txt.length && isW(txt[b])) b++;
    const word = txt.slice(a, b).replace(/^['’-]+|['’-]+$/g, '');
    if (word) sendEv('word.select', { word, context: txt.slice(Math.max(0, a - 60), Math.min(txt.length, b + 60)).trim() });
  });
})();
