#!/bin/sh
# SPDX-License-Identifier: LicenseRef-Hippocratic-3.0
# Fill in this server's addresses. Runs from the nginx image's entrypoint, before nginx starts.
set -eu
for v in "${API_ORIGIN:?set API_ORIGIN}" "${AUTH_ORIGIN:?set AUTH_ORIGIN}"; do
  # Origins only: these go into scripts and into a response header.
  printf '%s' "$v" | grep -qxE 'https?://[a-zA-Z0-9.-]+(:[0-9]+)?' && [ "$(printf '%s' "$v" | wc -l)" -eq 0 ] \
    || { echo "not an origin like https://api.example.org: $v" >&2; exit 1; }
done
rm -rf /tmp/site && cp -r /site /tmp/site && cp /site.conf /tmp/site.conf
{ echo /tmp/site.conf; grep -rlE '(api|auth)-origin\.invalid' /tmp/site; } \
  | xargs sed -i "s#https://api-origin\.invalid#$API_ORIGIN#g; s#https://auth-origin\.invalid#$AUTH_ORIGIN#g"
