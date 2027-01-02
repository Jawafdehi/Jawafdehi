// SPDX-License-Identifier: Hippocratic-3.0
// The page a visitor gets at a limit (worker/visitor-limits.ts). Self-contained:
// one response, no site bundle, because it must be cheap and must work when
// little else does. Without JavaScript it shows both languages and a plain form.
//
// Look and wording of the three screens were approved by the site owner on 28 Dec
// 2026. Keep additions to one short line.

import { escapeHtml } from '../src/utils/seo';

/** What went wrong on the last try. */
export type Notice = 'check' | 'sign-in';

export interface LimitPageOptions {
  /** check: do the check. documents: the visitor's documents of the day are used up,
   *  sign in. address: the same for everyone on this address. stop: wait.
   *  sign-in: not a limit, original files need an account. no-token: signed in, but
   *  the sign-in could not be kept for the API.
   *  no-access: not a limit, the account may not open /admin. */
  screen: 'check' | 'documents' | 'address' | 'stop' | 'sign-in' | 'no-token' | 'no-access';
  /** Turnstile site key; needed for the check screen. */
  siteKey: string | null;
  /** Offer signing in. */
  signIn: boolean;
  /** Seconds, or null when there is nothing to wait for. */
  retryAfter: number | null;
  /** Path on this site to go back to. Must already be checked by the caller. */
  next: string;
  notice?: Notice;
  /** The check comes before the first page here; nothing was exceeded. */
  first?: boolean;
  /** Files a day without signing in, for the documents screen. */
  documents?: number;
}

/** One text in both languages. The page shows one at a time. */
const both = (ne: string, en: string) => `<span lang="ne">${ne}</span><span lang="en">${en}</span>`;
const nepaliDigits = (value: number) => String(value).replace(/\d/g, (digit) => '०१२३४५६७८९'[Number(digit)]);

/** Always names its unit: "42 seconds", "5 minutes", "2 hours". Sent to the browser as source too. */
export function waitText(seconds: number, nepali: boolean): string {
  const minutes = Math.ceil(seconds / 60);
  const [n, ne, en] =
    seconds < 60
      ? [seconds, 'सेकेन्ड', 'second']
      : minutes < 60
        ? [minutes, 'मिनेट', 'minute']
        : [Math.ceil(seconds / 3600), 'घण्टा', 'hour'];
  return nepali
    ? `${String(n).replace(/\d/g, (digit) => '०१२३४५६७८९'[Number(digit)])} ${ne}`
    : `${n} ${en}${n === 1 ? '' : 's'}`;
}

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#fafaf7;color:#1f2937;font:17px/1.6 Mukta,"Noto Sans Devanagari",system-ui,sans-serif}
[hidden],html[data-lang=ne] [lang=en]:not(html),html[data-lang=en] [lang=ne]:not(html){display:none!important}
html:not([data-lang]) span[lang]{display:block}
.page{max-width:390px;margin:0 auto;padding:1rem 1.25rem}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:3rem}
header img{display:block;height:34px;width:auto}
header a,#language{display:inline-flex;align-items:center;min-height:44px}
#language{padding:0 .25rem;border:0;background:none;color:#0e1f3b;font:inherit;font-size:1rem;text-decoration:underline;cursor:pointer}
h1{margin:0 0 .5rem;color:#0e1f3b;font-size:1.7rem;line-height:1.3}
p{margin:0 0 1.5rem}
a{color:#0e1f3b}
p a{padding:.8rem 0}
.b{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;width:100%;min-height:48px;margin:0 0 1.5rem;padding:.4rem 1.25rem;border:0;border-radius:999px;background:#0e1f3b;color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
html:not([data-lang]) .b{flex-direction:column}
.s{color:#545f6e;font-size:1rem}
.why{border-top:1px solid #dbe0e6;padding-top:1rem}
.notice{border-left:4px solid #b5242c;padding-left:.75rem}
#widget{min-height:65px;margin-bottom:1.5rem}
#status{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%)}
:focus-visible{outline:3px solid #b5242c;outline-offset:3px}
`;

// Runs in the visitor's browser. Everything it changes has a working plain
// version underneath, so any failure here leaves a usable page.
const SCRIPT = `
(function(){
var root=document.documentElement,$=function(id){return document.getElementById(id)};
var each=function(css,fn){document.querySelectorAll(css).forEach(fn)};
function show(id,on){var el=$(id);if(el)el.hidden=!on}
function say(id){var from=$(id),to=$('status');if(from&&to)to.innerHTML=from.innerHTML.replace(/<\\/?a[^>]*>/g,'')}
function language(lang){root.dataset.lang=root.lang=lang;document.title=root.dataset[lang]}
var saved=null;try{saved=localStorage.getItem('i18nextLng')}catch(e){}
language(/^en/.test(saved||'')?'en':'ne');
show('language',true);
$('language').onclick=function(){var lang=root.lang==='ne'?'en':'ne';language(lang);try{localStorage.setItem('i18nextLng',lang)}catch(e){}};

// The part of the address after # never reaches the server.
var next=root.dataset.next;
if(location.hash&&next.indexOf('#')<0){next+=location.hash;
each('input[name=next]',function(el){el.value=next});
each('a.again',function(el){el.href=next});
each('a.sign-in',function(el){el.href='/sign-in?next='+encodeURIComponent(next)})}

var waitText=WAIT_TEXT;
var wait=Number(root.dataset.wait);
if(wait){var end=Date.now()+wait*1000;
var tick=function(){var left=Math.ceil((end-Date.now())/1000);
if(left<=0){show('waiting',false);show('ready',true);say('ready');return}
each('.time',function(el){el.textContent=waitText(left,!!el.closest('span[lang=ne]'))});
setTimeout(tick,1000)};tick()}

var key=root.dataset.key;if(!key)return;
if(!navigator.cookieEnabled){show('no-cookies',true);say('no-cookies');return}
show('check',true);
var done=false;
function failed(){if(done)return;show('check',!!window.turnstile);show('no-check',true);say('no-check-text')}
var slow=setTimeout(failed,12000);
window.onCheckReady=function(){show('check',true);
window.turnstile.render('#widget',{sitekey:key,size:$('widget').offsetWidth<300?'compact':'flexible',theme:'light',
callback:function(){done=true;clearTimeout(slow);show('no-check',false);show('go',true);say('go-text');$('check').submit()},
'before-interactive-callback':function(){clearTimeout(slow)},
'error-callback':function(){failed();return true},'unsupported-callback':failed,'timeout-callback':failed})};
var s=document.createElement('script');
s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onCheckReady';
s.onerror=failed;document.head.appendChild(s);
})();
`;

export function limitPage(options: LimitPageOptions): Response {
  const { screen, siteKey, signIn, retryAfter, next, notice, first, documents = 0 } = options;
  const href = escapeHtml(next);
  const signInHref = `/sign-in?next=${encodeURIComponent(next)}`;
  const link = (text: string) => `<a class="sign-in" href="${signInHref}">${text}</a>`;

  const [titleNe, titleEn] = {
    check: ['एउटा छोटो जाँच', 'One quick check'],
    documents: [
      `आजका ${nepaliDigits(documents)} कागजात हेरिसक्नुभयो`,
      `You've opened today's ${documents} document${documents === 1 ? '' : 's'}`,
    ],
    address: ['आजको कागजात सीमा पुग्यो। थप हेर्न साइन इन गर्नुहोस्।', 'Daily document limit reached. Sign in to open more.'],
    stop: ['अहिलेको सीमा पुग्यो', "You've reached the limit for now"],
    'sign-in': ['कागजात खोल्न साइन इन गर्नुहोस्', 'Sign in to open this document'],
    'no-token': ['तपाईंको साइन इनबाट यो कागजात खोल्न मिल्दैन', "Your sign-in can't open this document"],
    'no-access': ['कर्मचारीका लागि मात्र', 'Staff access only'],
  }[screen];

  const time = (nepali: boolean) => `<b class="time">${waitText(retryAfter ?? 0, nepali)}</b>`;
  const again = `<a class="again" href="${href}">${both('पृष्ठ फेरि खोल्नुहोस्', 'Open the page again')}</a>`;
  const retry = retryAfter
    ? `<p id="waiting"${screen === 'check' ? ' class="s"' : ''}>${
        signIn
          ? both(
              `${time(true)}पछि फेरि प्रयास गर्नुहोस्, वा ${link('साइन इन गर्नुहोस्')}।`,
              `Please retry in ${time(false)}, or ${link('sign in')}.`,
            )
          : both(`${time(true)}पछि फेरि प्रयास गर्नुहोस्।`, `Please retry in ${time(false)}.`)
      }</p><p id="ready" hidden>${again}</p>`
    : screen === 'check'
      ? signIn
        ? `<p class="s">${both(`जाँचको सट्टा ${link('साइन इन')} गर्न पनि सकिन्छ।`, `You can also ${link('sign in')} instead.`)}</p>`
        : ''
      : `<p>${again}</p>`;

  const nextField = `<input type="hidden" name="next" value="${href}">`;
  // The way on when the check cannot load. Not where the check comes first:
  // there it is signing in, offered just below.
  const onward = first
    ? ''
    : `<form method="post" action="/human-check">${nextField}<button class="b" name="without-check" value="1">${both('जाँचबिना अगाडि बढ्नुहोस्', 'Continue without the check')}</button></form>`;
  const few = first ? ['', ''] : [' जाँचबिना एक घण्टामा केही पृष्ठ मात्र खुल्छन्।', ' Without it, only a few pages open each hour.'];

  const signInButton = `<a class="b sign-in" href="${signInHref}">${both('साइन इन गर्नुहोस्', 'Sign in')}</a>`;

  const body = {
    check: () => `<p>${both(
      `${first ? '' : 'छोटो समयमा धेरै पृष्ठ खुले। '}जाँच पूरा भएपछि तपाईंको पृष्ठ आफैँ खुल्छ।`,
      `${first ? '' : 'A lot of pages were opened in a short time. '}Your page opens once the check is done.`,
    )}</p>
<form id="check" method="post" action="/human-check" hidden>${nextField}<div id="widget"></div>
<div id="go" hidden><p id="go-text">${both('जाँच पूरा भयो। पृष्ठ खुल्दैछ…', 'Check passed. Opening your page…')}</p><button class="b">${both('पृष्ठ खोल्नुहोस्', 'Open the page')}</button></div></form>
<div id="no-check" hidden><p id="no-check-text" class="notice">${both(`जाँच खुलेन।${few[0]}`, `The check did not open.${few[1]}`)}</p>${onward}</div>
<p id="no-cookies" class="notice" hidden>${both('यो पृष्ठ खोल्न ब्राउजरमा कुकी चलाउन दिनुहोस्।', 'Please allow cookies in your browser to open this page.')}</p>
<noscript><p class="notice">${both(`जाँचका लागि JavaScript चाहिन्छ।${few[0]}`, `The check needs JavaScript.${few[1]}`)}</p>${onward}</noscript>
${retry}`,
    address: () => `<p>${both(
      'यो सीमा तपाईंको इन्टरनेट जडान चलाउने सबैका लागि साझा हो।',
      'This limit is shared by everyone on your internet connection.',
    )}</p>
${signInButton}`,
    documents: () => `<p>${both('थप कागजात हेर्न साइन इन गर्नुहोस्। Google खाता भए पुग्छ।', 'Sign in to open more. A Google account is enough.')}</p>
${signInButton}
<p class="s">${both(
      `साइन इन नगरे भोलि फेरि ${nepaliDigits(documents)} वटा हेर्न सकिन्छ।`,
      `Without signing in, you can open ${documents} more tomorrow.`,
    )}</p>`,
    stop: () => `${retry}
<p class="s">${both(
      'अनुसन्धान वा समाचारका लागि धेरै अभिलेख चाहिए <a href="mailto:inquiry@jawafdehi.org">हामीलाई लेख्नुहोस्</a>।',
      'Need a lot of records for research or reporting? <a href="mailto:inquiry@jawafdehi.org">Write to us</a>.',
    )}</p>`,
    'sign-in': () => `<p>${both('Google खाता भए पुग्छ।', 'A Google account is enough.')}</p>\n${signInButton}`,
    'no-token': () => `<p>${both('हाम्रो साइटले तपाईंको साइन इन राख्न सकेन, त्यसैले फेरि साइन इन गरे पनि खुल्दैन। हामीलाई लेख्नुहोस्:', 'Our site could not keep your sign-in, so signing in again will not help. Please write to us:')} <a href="mailto:inquiry@jawafdehi.org">inquiry@jawafdehi.org</a></p>`,
    'no-access': () => `<a class="b" href="/sign-in?choose=1&amp;next=${encodeURIComponent(next)}">${both('अर्को खाता प्रयोग गर्नुहोस्', 'Use another account')}</a>
<p><a href="/">${both('गृहपृष्ठमा जानुहोस्', 'Go to the home page')}</a></p>`,
  }[screen]();

  const notices: Record<Notice, string> = {
    check: both('जाँच पूरा भएन। फेरि प्रयास गर्नुहोस्।', 'The check did not go through. Please try again.'),
    'sign-in': both('साइन इन पूरा भएन। फेरि प्रयास गर्नुहोस्।', 'Sign-in was not completed. Please try again.'),
  };

  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const data = Object.entries({
    ne: `${titleNe} | जवाफदेही`,
    en: `${titleEn} | Jawafdehi`,
    next,
    wait: ((screen === 'check' || screen === 'stop') && retryAfter) || '',
    key: (screen === 'check' && siteKey) || '',
  })
    .map(([name, value]) => ` data-${name}="${escapeHtml(String(value))}"`)
    .join('');

  const html = `<!doctype html>
<html lang="ne"${data}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${titleNe} · ${titleEn} | Jawafdehi</title><style>${STYLE}</style></head><body><div class="page">
<header><a href="/"><img src="/assets/logo.svg" alt="जवाफदेही · Jawafdehi" height="34"></a>
<button id="language" type="button" hidden><span lang="ne"><span lang="en-US">English</span></span><span lang="en"><span lang="ne-NP">नेपाली</span></span></button></header>
<main><h1>${both(titleNe, titleEn)}</h1>
<p id="status" role="status"></p>
${notice ? `<p class="notice" role="alert">${notices[notice]}</p>` : ''}
${body}
${['no-access', 'sign-in', 'no-token'].includes(screen) ? '' : `<p class="s why">${both('सूचनाको दुरुपयोग रोक्न यो सीमा राखिएको हो।', 'This limit is here to prevent the misuse of information.')}</p>`}
</main></div><script nonce="${nonce}">${SCRIPT.replace('WAIT_TEXT', () => waitText.toString())}</script></body></html>`;

  const turnstile = screen === 'check' ? ' https://challenges.cloudflare.com' : '';
  return new Response(html, {
    // Opened directly (/human-check), nothing has been refused. 403 as Cloudflare's own check answers.
    status: retryAfter !== null ? 429 : ['no-access', 'sign-in', 'no-token'].includes(screen) || (first && !notice) ? 403 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      ...(retryAfter === null ? {} : { 'Retry-After': String(retryAfter) }),
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      // This page's own policy; the site-wide one does not change.
      'Content-Security-Policy': `default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'${turnstile}; frame-src${turnstile || " 'none'"}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}
