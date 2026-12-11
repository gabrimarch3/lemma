// Enciclometro: logo e testi del sito di statistiche (italiano e inglese).
// Il sito non nomina mai il prodotto: deve sembrare un piccolo sito indipendente di statistiche su Wikipedia.

export const COVER_LANGS = ['en', 'it'] as const;
export type CoverLang = (typeof COVER_LANGS)[number];
export const isCoverLang = (l: unknown): l is CoverLang => COVER_LANGS.includes(l as CoverLang);

/** Lingua del sito: ?lang  >  cookie  >  Accept-Language  >  lingua di Wikipedia  >  italiano. */
export function pickCoverLang(query: string | null, cookie: string | undefined, acceptLanguage: string, fallback: string): CoverLang {
  const want: (string | null | undefined)[] = [query, cookie];
  for (const part of acceptLanguage.split(',')) want.push(part.split(';')[0]?.trim().slice(0, 2));
  want.push(fallback);
  for (const w of want) if (isCoverLang(w?.toLowerCase())) return w!.toLowerCase() as CoverLang;
  return 'it';
}

const INK = '#202122';
const ACCENT = '#1f5fd1';

// Quadrante da strumento di misura sopra un libro aperto: "enciclo" + "metro".
function ticks(): string {
  const out: string[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = ((200 + i * (140 / 6)) * Math.PI) / 180;
    const p = (r: number) => `${(32 + r * Math.cos(a)).toFixed(2)} ${(35 + r * Math.sin(a)).toFixed(2)}`;
    out.push(`<path d="M${p(i % 3 === 0 ? 17.5 : 19.5)}L${p(23)}" stroke="${i >= 5 ? ACCENT : INK}"/>`);
  }
  return out.join('');
}
const MARK = `<circle cx="32" cy="32" r="29.5" fill="#fff" stroke="${INK}" stroke-width="3"/>`
  + `<g stroke-width="2.6" stroke-linecap="round">${ticks()}</g>`
  + `<path d="M32 35L43.6 21.4" stroke="${ACCENT}" stroke-width="3.6" stroke-linecap="round"/>`
  + `<path d="M17 44.5c5-2.6 10-2.6 15 0c5-2.6 10-2.6 15 0v5.5c-5-2.6-10-2.6-15 0c-5-2.6-10-2.6-15 0z" fill="${INK}"/>`
  + `<path d="M32 44.5v5.5" stroke="#fff" stroke-width="1.4"/>`
  + `<circle cx="32" cy="35" r="4" fill="${INK}"/><circle cx="32" cy="35" r="1.5" fill="#fff"/>`;

export function logoSvg(size: number, label = ''): string {
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg ${a11y} width="${size}" height="${size}" viewBox="0 0 64 64" fill="none">${MARK}</svg>`;
}

/** Libro aperto nel cerchio, per il link a Wikipedia. */
export const BOOK_SVG = `<svg aria-hidden="true" width="76" height="76" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="30" fill="#fff" stroke="#c8ccd1" stroke-width="1.5"/><path d="M14 21.5c6-2.8 12-2.8 18 0v23c-6-2.8-12-2.8-18 0z" fill="#f8f9fa" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M50 21.5c-6-2.8-12-2.8-18 0v23c6-2.8 12-2.8 18 0z" fill="#f8f9fa" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M18 27c3.8-1.4 7.6-1.4 10.5 0M18 32c3.8-1.4 7.6-1.4 10.5 0M18 37c3.8-1.4 7.6-1.4 10.5 0M35.5 27c2.9-1.4 6.7-1.4 10.5 0M35.5 32c2.9-1.4 6.7-1.4 10.5 0" stroke="#a2a9b1" stroke-width="1.6" stroke-linecap="round"/></svg>`;

/** Filigrana dietro al numero (solo il quadrante, molto chiaro). */
export const WATERMARK = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">${MARK}</svg>`)}`;
export const FAVICON = WATERMARK;

export interface CoverText {
  name: string;
  nameA: string;
  nameB: string;
  locale: string;
  ogLocale: string;
  sep: string;
  title: string;
  description: string;
  ogDescription: string;
  h1: string;
  h2: string;
  before: string;
  after: string;
  refresh: string;
  words: string;
  editionLine: string;
  visit: string;
  more: string;
  faq: [string, string][];
  answerKnown: string;
  answerUnknown: string;
  small1: string;
  privacy: string;
  method: string;
  note: string;
  small2: string;
  langsLabel: string;
  privacyTitle: string;
  privacyBody: string[];
  back: string;
}

export const TEXT: Record<CoverLang, CoverText> = {
  it: {
    name: 'Enciclometro',
    nameA: 'Enciclo',
    nameB: 'metro',
    locale: 'it-IT',
    ogLocale: 'it_IT',
    sep: '.',
    title: 'Quanti articoli ci sono su Wikipedia? Il contatore aggiornato | Enciclometro',
    description: 'Quanti articoli ci sono su Wikipedia? Una stima aggiornata del numero di voci in tutte le lingue, con le parole medie per voce e il totale di Wikipedia in italiano.',
    ogDescription: 'Il contatore delle voci di Wikipedia in tutte le lingue, aggiornato ogni giorno.',
    h1: 'Quanti articoli ci sono su Wikipedia?',
    h2: 'Il contatore delle voci di tutte le edizioni',
    before: 'Ci sono circa',
    after: 'articoli su Wikipedia, sommando tutte le lingue, al {date}.',
    refresh: 'Aggiorna il conteggio',
    words: 'Con una media di circa <strong>612</strong> parole per voce.',
    editionLine: 'Solo Wikipedia in italiano: <strong>{n}</strong> voci, secondo le statistiche ufficiali.',
    visit: 'Visita Wikipedia',
    more: 'Domande frequenti',
    faq: [
      ['Differenza tra articoli e pagine', 'Gli articoli (o voci) sono le pagine enciclopediche vere e proprie. Le pagine totali comprendono anche discussioni, redirect, categorie e file, per questo sono molte di più.'],
      ['Come si calcola?', 'Sommiamo le voci di ogni edizione linguistica a partire da un campione delle statistiche pubbliche. Il numero cambia di continuo: ogni minuto vengono create e cancellate decine di voci.'],
      ['E le parole?', 'Moltiplicando gli articoli per le parole medie di una voce si ottiene una stima, molto approssimata, di quante parole contiene tutta Wikipedia.'],
    ],
    answerKnown: 'Secondo le statistiche ufficiali di Wikimedia, oggi Wikipedia in italiano conta {n} articoli. Sommando tutte le lingue gli articoli sono più di 60 milioni, e crescono ogni giorno.',
    answerUnknown: 'Sommando tutte le lingue, Wikipedia conta più di 60 milioni di articoli. Il numero cresce ogni giorno con le nuove voci create dagli utenti.',
    small1: "Il valore qui sopra è una stima del numero attuale di articoli su Wikipedia ed è meno preciso dei dati ufficiali di Wikimedia.",
    privacy: 'Privacy',
    method: 'Metodo',
    note: 'Nota:',
    small2: 'I dati sono indicativi e possono oscillare per effetto del campionamento. Enciclometro è un sito indipendente, non affiliato a Wikipedia né a Wikimedia Foundation. © {year}.',
    langsLabel: 'Lingue',
    privacyTitle: 'Privacy',
    privacyBody: [
      'Enciclometro non mostra pubblicità, non usa strumenti di analisi e non chiede dati personali.',
      'Usiamo solo cookie tecnici: uno mantiene lo stesso conteggio per 30 minuti, così il numero non cambia mentre lo consulti; un altro ricorda la lingua scelta.',
      'Il server può conservare per poco tempo i registri tecnici delle richieste (indirizzo IP, data, pagina), solo per sicurezza e per risolvere malfunzionamenti.',
      'Il link a Wikipedia porta a pagine di Wikipedia: per quelle vale l\'informativa di Wikimedia Foundation.',
    ],
    back: '← Torna al contatore',
  },
  en: {
    name: 'Encyclometer',
    nameA: 'Encyclo',
    nameB: 'meter',
    locale: 'en-GB',
    ogLocale: 'en_GB',
    sep: ',',
    title: 'How many articles are there on Wikipedia? Live article count | Encyclometer',
    description: 'How many articles are there on Wikipedia? An up-to-date estimate of the number of articles across every language, with the average words per article and the English Wikipedia total.',
    ogDescription: 'The Wikipedia article counter for every language, updated daily.',
    h1: 'How many articles are there on Wikipedia?',
    h2: 'Article count across every language edition',
    before: 'There are approximately',
    after: 'articles on Wikipedia, across all languages, as of {date}.',
    refresh: 'Refresh count',
    words: 'With an average of approximately <strong>612</strong> words per article.',
    editionLine: 'The English Wikipedia alone: <strong>{n}</strong> articles, according to the official statistics.',
    visit: 'Visit Wikipedia',
    more: 'Frequently asked questions',
    faq: [
      ['Articles vs pages', 'Articles are the actual encyclopedia entries. The total number of pages also includes talk pages, redirects, categories and files, which is why it is much larger.'],
      ['How is it calculated?', 'We add up the articles of every language edition, starting from a sample of the public statistics. The number changes constantly: dozens of articles are created and deleted every minute.'],
      ['What about words?', 'Multiplying the number of articles by the average words per article gives a rough estimate of how many words the whole of Wikipedia contains.'],
    ],
    answerKnown: 'According to the official Wikimedia statistics, the English Wikipedia has {n} articles today. Across all languages there are more than 60 million articles, and the number grows every day.',
    answerUnknown: 'Across all languages, Wikipedia has more than 60 million articles. The number grows every day as users create new ones.',
    small1: 'The figure above is an estimate of the current number of articles on Wikipedia and is less accurate than the official Wikimedia data.',
    privacy: 'Privacy',
    method: 'Method',
    note: 'Note:',
    small2: 'The data is approximate and may fluctuate as a result of sampling. Encyclometer is an independent site, not affiliated with Wikipedia or the Wikimedia Foundation. © {year}.',
    langsLabel: 'Languages',
    privacyTitle: 'Privacy',
    privacyBody: [
      'Encyclometer shows no ads, uses no analytics and never asks for personal data.',
      'We only use technical cookies: one keeps the same count for 30 minutes, so the number doesn\'t change while you are reading it; another remembers your language.',
      'The server may keep technical request logs (IP address, date, page) for a short time, only for security and to fix problems.',
      'The link to Wikipedia takes you to Wikipedia pages, which are covered by the Wikimedia Foundation\'s privacy policy.',
    ],
    back: '← Back to the counter',
  },
};

export const LANG_NAMES: Record<CoverLang, string> = { en: 'English', it: 'Italiano' };
