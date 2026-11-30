# IndexNow

`public/dfa7aa0d03af7f57fa873bc95bc951f7.txt` is the site's IndexNow key file, served at
`https://jawafdehi.org/dfa7aa0d03af7f57fa873bc95bc951f7.txt`. IndexNow lets us tell Bing (and
through it DuckDuckGo, Yahoo and Ecosia), Yandex, Seznam and Naver that a URL is new or changed,
instead of waiting for a crawl.

- The key is public by design: a search engine fetches this file to check that whoever pings
  for a jawafdehi.org URL controls the site. The file must contain the key and nothing else.
- Don't rename or delete it. Engines remember the key; a missing file makes every later ping fail
  verification (HTTP 403 from `api.indexnow.org`).
- Pings are a `POST https://api.indexnow.org/indexnow` with
  `{"host": "jawafdehi.org", "key": "<key>", "keyLocation": "https://jawafdehi.org/<key>.txt",
  "urlList": [...]}` (up to 10,000 URLs per call). They are sent by the daily search-indexing job
  for cases, series and news posts whose sitemap `<lastmod>` changed.
