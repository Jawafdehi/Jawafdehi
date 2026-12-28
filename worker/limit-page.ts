// SPDX-License-Identifier: Hippocratic-3.0
// The page a visitor gets at a limit (worker/visitor-limits.ts). Self-contained:
// one response, no site bundle, because it must be cheap and must work when
// little else does. Without JavaScript it shows both languages and a plain form.

import { escapeHtml } from '../src/utils/seo';

/** What went wrong on the last try. */
export type Notice = 'check' | 'sign-in';

export interface LimitPageOptions {
  /** Turnstile site key; null = no check to offer. */
  siteKey: string | null;
  signIn: boolean;
  /** The level whose limit was reached. */
  level: 'anonymous' | 'few' | 'checked' | 'member';
  /** Seconds, or null when this page was opened directly and nothing is known. */
  retryAfter: number | null;
  /** Path on this site to go back to. Must already be checked by the caller. */
  next: string;
  notice?: Notice;
  /** This page type asks for the check before its first page; nothing was exceeded. */
  first?: boolean;
  /** Only the hourly number of court cases is used up; other pages still open. */
  courtCases?: boolean;
}

/** One text in both languages. The page shows one at a time. */
const both = (ne: string, en: string) => `<span lang="ne">${ne}</span><span lang="en">${en}</span>`;
const nepaliDigits = (value: number) => String(value).replace(/\d/g, (digit) => '०१२३४५६७८९'[Number(digit)]);

function waitText(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  const [n, ne, en] = minutes < 90 ? [minutes, 'मिनेट', 'minute'] : [Math.ceil(minutes / 60), 'घण्टा', 'hour'];
  return both(`करिब ${nepaliDigits(n)} ${ne}`, `about ${n} ${en}${n === 1 ? '' : 's'}`);
}

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#fafaf7;color:#1f2937;font:1.0625rem/1.65 "Mukta","Noto Sans Devanagari",system-ui,sans-serif}
[hidden],html[data-lang=ne] [lang=en]:not(html),html[data-lang=en] [lang=ne]:not(html){display:none!important}
html:not([data-lang]) span[lang=en]{display:block}
html:not([data-lang]) .button{flex-direction:column}
#status{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%)}
form+.small{margin-top:.5rem}
header{display:flex;align-items:center;justify-content:space-between;gap:1rem;max-width:34rem;margin:0 auto;padding:1rem}
header img{display:block;height:2.25rem;width:auto}
main{max-width:34rem;margin:0 auto;padding:0 1rem 3rem}
.card{background:#fff;border:1px solid #dbe0e6;border-radius:.75rem;padding:1.5rem 1.25rem}
h1{margin:0 0 .75rem;color:#0e1f3b;font-size:1.6rem;line-height:1.3}
h2{margin:0 0 .25rem;color:#0e1f3b;font-size:1.1rem}
p{margin:0 0 .75rem}
section{border-top:1px solid #dbe0e6;margin-top:1.25rem;padding-top:1.25rem}
.small{color:#545f6e;font-size:.95rem}
.notice{border-left:4px solid #b5242c;background:#fdf3f3;padding:.75rem 1rem;border-radius:.25rem}
.button{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.5rem 1.25rem;border:1px solid #0e1f3b;border-radius:999px;background:#fff;color:#0e1f3b;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.button.main{background:#0e1f3b;color:#fff}
.button:hover{text-decoration:underline}
:focus-visible{outline:3px solid #b5242c;outline-offset:3px}
a{color:#0e1f3b}
#widget{min-height:65px}
#time{font-weight:600;font-variant-numeric:tabular-nums}
@media (max-width:22rem){.card{padding:1.25rem .5rem}}
`;

// Runs in the visitor's browser. Everything it changes has a working plain
// version underneath, so any failure here leaves a usable page.
const SCRIPT = `
(function(){
var root=document.documentElement,$=function(id){return document.getElementById(id)};
var store=function(kind){try{return window[kind]}catch(e){return null}},local=store('localStorage');
function show(id,on){var el=$(id);if(el)el.hidden=!on}
function say(id){var from=$(id),to=$('status');if(from&&to)to.innerHTML=from.innerHTML}
function language(lang){root.dataset.lang=root.lang=lang;document.title=root.dataset[lang]}
var saved=null;try{saved=local&&local.getItem('i18nextLng')}catch(e){}
language(/^en/.test(saved||'')?'en':'ne');
show('language',true);
$('language').onclick=function(){var lang=root.lang==='ne'?'en':'ne';language(lang);try{local.setItem('i18nextLng',lang)}catch(e){}};

// The part of the address after # never reaches the server.
var next=root.dataset.next;
if(location.hash&&next.indexOf('#')<0){next+=location.hash;
document.querySelectorAll('input[name=next]').forEach(function(el){el.value=next});
var again=$('again');if(again)again.href=next;
var link=$('sign-in');if(link)link.href='/sign-in?next='+encodeURIComponent(next)}

var wait=Number(root.dataset.wait);
if(wait){var end=Date.now()+wait*1000,time=$('time');
var tick=function(){var left=Math.ceil((end-Date.now())/1000);
if(left<=0){show('waiting',false);show('ready',true);say('ready-text');$('again').classList.add('main');return}
if(left<3600){var text=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
time.innerHTML='<span lang="en"></span><span lang="ne"></span>';time.firstChild.textContent=text;
time.lastChild.textContent=text.replace(/\\d/g,function(d){return '०१२३४५६७८९'[d]})}
setTimeout(tick,1000)};tick()}

var key=root.dataset.key;if(!key)return;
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
  const { siteKey, signIn, level, retryAfter, next, notice, first, courtCases } = options;
  // A solved check does not raise its own limit, so it is offered below it only.
  const check = (level === 'anonymous' || level === 'few') && siteKey;
  const offerSignIn = signIn && level !== 'member';
  const [titleNe, titleEn] = check
    ? ['यो पृष्ठ खोल्नुअघि एउटा छोटो जाँच', 'One quick check before this page']
    : ['अहिलेलाई पृष्ठ खोल्ने सीमा पुग्यो', 'You have reached the page limit for now'];

  const why = first
    ? both(
        'अदालती मुद्दा जस्ता केही पृष्ठ खोल्नुअघि हामी सबैलाई एउटा छोटो जाँच गराउँछौँ। एकपटक गरेपछि यो ब्राउजरमा एक दिनसम्म फेरि गर्नुपर्दैन।',
        'We ask everyone for a short check before opening some pages, such as court cases. Once done, this browser is not asked again for a day.',
      )
    : courtCases
      ? both(
          'एक घण्टामा खोल्न मिल्ने अदालती मुद्दाको सङ्ख्या पुग्यो। वेबसाइटका अरू पृष्ठ भने अझै खोल्न सकिन्छ।',
          'You have opened as many court cases as one hour allows. You can still open other pages on the site.',
        )
      : level === 'member' || level === 'checked'
      ? both(
          'छोटो समयमा धेरै पृष्ठ खोलिएकाले हामीले केही बेरका लागि रोकेका छौँ।',
          'Many pages were opened in a short time, so we have paused for a while.',
        )
      : both(
          'तपाईंको इन्टरनेट ठेगानाबाट छोटो समयमा धेरै पृष्ठ खोलिए। मोबाइल डाटामा धेरै जनाको ठेगाना एउटै हुन सक्छ, त्यसैले ती पृष्ठ अरूले नै खोलेका पनि हुन सक्छन्।',
          'Many pages were opened from your internet address in a short time. On mobile data many people can share one address, so it may not have been you.',
        );

  const notices: Record<Notice, string> = {
    check: both('जाँच पूरा हुन सकेन। कृपया फेरि प्रयास गर्नुहोस्।', 'The check did not go through. Please try again.'),
    'sign-in': both(
      'साइन इन पूरा भएन। फेरि प्रयास गर्नुहोस् वा तलको अर्को उपाय रोज्नुहोस्।',
      'Sign-in was not completed. Try again, or use another way below.',
    ),
  };

  const nextField = `<input type="hidden" name="next" value="${escapeHtml(next)}">`;
  // The way on when the check cannot load. `without-check` is all the server needs.
  // Not where the check comes first: there, signing in is the other way.
  const withoutCheck = first
    ? `<p>${both('जाँच नखुले तल साइन इन गरेर पनि यो पृष्ठ खोल्न सक्नुहुन्छ।', 'If the check will not open, you can sign in below to open this page.')}</p>
<a class="button" href="${escapeHtml(next)}">${both('जाँच फेरि खोल्नुहोस्', 'Try the check again')}</a>`
    : `<form method="post" action="/human-check">${nextField}
<button class="button" name="without-check" value="1">${both('जाँचबिना अगाडि बढ्नुहोस्', 'Continue without the check')}</button></form>
<p class="small">${both('यसरी एक घण्टामा केही पृष्ठ मात्र खुल्छन्।', 'This opens only a few pages an hour.')}</p>`;

  const checkSection = check
    ? `<form id="check" method="post" action="/human-check" hidden>${nextField}
<p>${both(
        'तपाईं रोबोट होइन भन्ने जाँच पूरा भएपछि तपाईंले खोज्नुभएको पृष्ठ आफैँ खुल्छ।',
        'Once the check shows you are not a robot, the page you wanted opens by itself.',
      )}</p>
<div id="widget"></div>
<p id="go" hidden><span id="go-text">${both('जाँच पूरा भयो। पृष्ठ खुल्दैछ…', 'Check passed. Opening the page…')}</span><br><button class="button main">${both('पृष्ठ खोल्नुहोस्', 'Open the page')}</button></p>
</form>
<div id="no-check" hidden><p class="notice" id="no-check-text">${both(
        'जाँच खुलेन। इन्टरनेट ढिलो भएर वा ब्राउजरको कुनै सेटिङले रोकेर यस्तो हुन सक्छ।',
        'The check did not open. A slow connection or a browser setting may be blocking it.',
      )}</p>${withoutCheck}</div>
<noscript><p class="notice">${both(
        'यो जाँचका लागि JavaScript चाहिन्छ, तर तपाईंको ब्राउजरमा त्यो बन्द छ।',
        'The check needs JavaScript, which is off in your browser.',
      )}</p>${withoutCheck}</noscript>`
    : '';

  const signInSection = offerSignIn
    ? `<section><h2>${both('साइन इन गर्नुहोस्', 'Sign in')}</h2>
<p>${
        first
          ? both(
              'जाँचको सट्टा साइन इन गरे पनि पृष्ठ खुल्छ। Google खाता भए पुग्छ।',
              'You can sign in instead of doing the check. A Google account is enough.',
            )
          : both(
              'साइन इन गरेपछि अझ धेरै पृष्ठ खोल्न सकिन्छ। Google खाता भए पुग्छ।',
              'You can open more pages when signed in. A Google account is enough.',
            )
      }</p>
<a class="button${check ? '' : ' main'}" id="sign-in" href="/sign-in?next=${encodeURIComponent(next)}">${both('साइन इन गर्नुहोस्', 'Sign in')}</a></section>`
    : '';

  const [waitNe, waitEn] =
    check || offerSignIn ? ['वा केही बेर पर्खनुहोस्', 'Or wait a little'] : ['केही बेर पर्खनुहोस्', 'Wait a little'];
  // Nothing to wait for when the check comes first.
  const waitSection = first
    ? ''
    : `<section><h2>${both(waitNe, waitEn)}</h2>
${
  retryAfter
    ? `<p id="waiting">${both('फेरि खोल्न मिल्ने समय:', 'You can try again in')} <span id="time">${waitText(retryAfter)}</span></p>
<p id="ready" hidden><span id="ready-text">${both('अब फेरि खोल्न सक्नुहुन्छ।', 'You can try again now.')}</span></p>`
    : ''
}<a class="button" id="again" href="${escapeHtml(next)}">${both('पृष्ठ फेरि खोल्नुहोस्', 'Try the page again')}</a></section>`;

  const help =
    level === 'member' || level === 'checked'
      ? `<p class="small">${both(
          'अनुसन्धान वा समाचारका लागि धेरै अभिलेख चाहिए हामीलाई लेख्नुहोस्:',
          'Need many records for research or reporting? Write to us:',
        )} <a href="mailto:inquiry@jawafdehi.org">inquiry@jawafdehi.org</a></p>`
      : '';

  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const data = Object.entries({
    ne: `${titleNe} | जवाफदेही`,
    en: `${titleEn} | Jawafdehi`,
    next,
    wait: retryAfter ?? '',
    key: check || '',
  })
    .map(([name, value]) => ` data-${name}="${escapeHtml(String(value))}"`)
    .join('');

  const html = `<!doctype html>
<html lang="ne"${data}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${titleNe} · ${titleEn} | Jawafdehi</title><style>${STYLE}</style></head><body>
<header><a href="/"><img src="/assets/logo.svg" alt="जवाफदेही · Jawafdehi" height="36"></a>
<button class="button" id="language" type="button" hidden><span lang="ne"><span lang="en-US">English</span></span><span lang="en"><span lang="ne-NP">नेपाली</span></span></button></header>
<main><div class="card">
<h1>${both(titleNe, titleEn)}</h1>
${notice ? `<p class="notice" role="alert">${notices[notice]}</p>` : ''}
<p>${why}</p>
<p id="status" role="status"></p>
${checkSection}
${signInSection}
${waitSection}
</div>
<p class="small" style="margin-top:1rem">${both(
    `कम्प्युटर प्रोग्रामले एकैचोटि हजारौँ पृष्ठ तान्दा साइट सबैका लागि ढिलो हुन्छ। त्यसैले यो ${first ? 'जाँच' : 'सीमा'} राखिएको हो।`,
    `When computer programs copy thousands of pages at once, the site slows down for everyone. That is why there is a ${first ? 'check' : 'limit'}.`,
  )}</p>${help}
</main><script nonce="${nonce}">${SCRIPT}</script></body></html>`;

  const turnstile = check ? ' https://challenges.cloudflare.com' : '';
  return new Response(html, {
    // Opened directly (/human-check), nothing has been refused. 403 as Cloudflare's own check answers.
    status: retryAfter !== null ? 429 : first && !notice ? 403 : 200,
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
