// Pagina dell'Enciclometro. La usano il server e la preparazione della video-guida (video/scripts/prepare.ts),
// così il video mostra esattamente la stessa pagina.
import { esc, fill, jsonForScript, template } from '../../lib/html.ts';
import { formatThousands } from '../performer/sessions.ts';
import { BOOK_SVG, COVER_LANGS, FAVICON, LANG_NAMES, logoSvg, TEXT, WATERMARK, type CoverLang, type CoverText } from './brand.ts';

export const brandVars = (tx: CoverText) => ({
  NAME_A: esc(tx.nameA),
  NAME_B: esc(tx.nameB),
  LOGO_SMALL: logoSvg(26),
  FAVICON: esc(FAVICON),
  HOME: '/',
  SMALL2: esc(tx.small2.replace('{year}', String(new Date().getFullYear()))),
});

export interface CoverPage {
  lang: CoverLang;
  /** Numero di 8 cifre che contiene il codice di sessione. */
  code: string;
  /** Voci reali dell'edizione nella lingua del sito (null se Wikimedia non risponde). */
  articles: number | null;
  base: string;
  langUrl: (lang: CoverLang) => string;
  wikiLink: string;
  date?: Date;
}

export function coverHtml({ lang, code, articles: n, base, langUrl, wikiLink, date = new Date() }: CoverPage): string {
  const tx = TEXT[lang];
  const sep = (x: number | string) => formatThousands(x).replace(/\./g, tx.sep);
  const answer = n ? tx.answerKnown.replace('{n}', sep(n)) : tx.answerUnknown;
  const canonical = langUrl(lang);
  const day = date.toLocaleDateString(tx.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: tx.name, url: canonical, inLanguage: lang },
      { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: tx.h1, acceptedAnswer: { '@type': 'Answer', text: answer } }] },
    ],
  };
  return fill(template('cover.html'), {
    ...brandVars(tx),
    LANG: lang,
    TITLE: esc(tx.title),
    DESCRIPTION: esc(tx.description),
    OG_DESCRIPTION: esc(tx.ogDescription),
    OG_LOCALE: tx.ogLocale,
    CANONICAL: esc(canonical),
    ALTERNATES: [...COVER_LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${esc(langUrl(l))}">`),
      `<link rel="alternate" hreflang="x-default" href="${esc(base)}/">`].join('\n'),
    NAME: esc(tx.name),
    WATERMARK: esc(WATERMARK),
    H1: esc(tx.h1),
    H2: esc(tx.h2),
    BEFORE: esc(tx.before),
    TOTAL: sep(code),
    AFTER: esc(tx.after.replace('{date}', day)),
    REFRESH: esc(tx.refresh),
    WORDS: tx.words,
    EDITION: n ? `<p class="edition">${tx.editionLine.replace('{n}', sep(n))}</p>` : '',
    WIKI_LINK: esc(wikiLink),
    LOGO_BIG: BOOK_SVG,
    VISIT: esc(tx.visit),
    MORE: esc(tx.more),
    FAQ: tx.faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('\n    '),
    SMALL1: esc(tx.small1),
    METHOD: esc(tx.method),
    PRIVACY: esc(tx.privacy),
    PRIVACY_URL: '/privacy',
    NOTE: esc(tx.note),
    LANGS_LABEL: esc(tx.langsLabel),
    LANGS: COVER_LANGS.map((l) => (l === lang
      ? `<a class="current" aria-current="page" href="/?lang=${l}">${LANG_NAMES[l]}</a>`
      : `<a href="/?lang=${l}" hreflang="${l}" lang="${l}">${LANG_NAMES[l]}</a>`)).join(''),
    JSONLD: jsonForScript(ld),
  });
}
