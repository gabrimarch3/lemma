// Calcolo delle uscite per le parole force (Force F5), condiviso tra la calcolatrice e il service worker.
// Le parole force restano solo su questo telefono: il server manda le righe visibili, il calcolo avviene qui.
(function (root) {
  const norm = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, "'");

  // Solo istruzioni naturali, che uno spettatore riceve senza contare:
  // bordi dello schermo (prima/ultima riga), inizio/fine di un paragrafo, parola più lunga di una riga.
  // Niente "riga 6, parola 3": se la parola non è in un punto naturale, non c'è uscita e si fa scorrere ancora.
  function computeOuts(lines, words) {
    lines = (lines || []).filter((ln) => ln && ln.w && ln.w.length);
    const targets = new Map(words.map((w) => [norm(w), w]));
    const outs = [];
    const n = lines.length;
    const longest = (ln) => {
      let best = 0;
      ln.w.forEach((w, j) => { if (w.length > ln.w[best].length) best = j; });
      // vale solo se è davvero la più lunga, senza pari merito
      return ln.w.filter((w) => w.length === ln.w[best].length).length === 1 ? best : -1;
    };
    const add = (w, cost, text) => { const fw = targets.get(norm(w)); if (fw) outs.push({ word: fw, cost, text }); };
    if (!n) return [];

    const first = lines[0], last = lines[n - 1];
    add(first.w[0], 0, 'Guarda la prima parola in alto');
    add(first.w[first.w.length - 1], 1, 'Guarda la riga più in alto: l\'ultima parola');
    add(last.w[last.w.length - 1], 1, 'Guarda l\'ultima parola in basso');
    add(last.w[0], 2, 'Guarda la riga più in basso: la prima parola');

    // Paragrafi che iniziano o finiscono sullo schermo (solo primo e secondo: oltre diventa un conteggio).
    let pStart = 0, pEnd = 0;
    lines.forEach((ln) => {
      if (ln.ps && ++pStart <= 2) add(ln.w[0], pStart === 1 ? 1.5 : 3, pStart === 1 ? 'Guarda come inizia il primo paragrafo che vedi: la prima parola' : 'Guarda come inizia il secondo paragrafo: la prima parola');
      if (ln.pe && ++pEnd <= 2) add(ln.w[ln.w.length - 1], pEnd === 1 ? 2.5 : 3.5, pEnd === 1 ? 'Guarda dove finisce il primo paragrafo: l\'ultima parola' : 'Guarda dove finisce il secondo paragrafo: l\'ultima parola');
    });

    // Parola più lunga della prima o dell'ultima riga.
    const lf = longest(first); if (lf >= 0) add(first.w[lf], 4, 'Nella riga più in alto, scegli la parola più lunga');
    const ll = longest(last); if (ll >= 0) add(last.w[ll], 4.5, 'Nella riga più in basso, scegli la parola più lunga');

    // Per ogni parola force tieni solo l'uscita migliore.
    const best = new Map();
    for (const o of outs.sort((a, b) => a.cost - b.cost)) if (!best.has(o.word)) best.set(o.word, o);
    return [...best.values()];
  }

  const parseWords = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

  root.lemmaForce = { computeOuts, norm, parseWords };
  if (typeof module !== 'undefined') module.exports = root.lemmaForce;
})(typeof self !== 'undefined' ? self : globalThis);
