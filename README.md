# vibeappsllc.github.io

The public website for Vibe Apps LLC at https://vibeappsllc.com/, served free by GitHub Pages from this repo.
Plain static files: no build step, no cookies, no scripts.

## What's here

| Path | Page |
| --- | --- |
| `index.html`, `style.css`, `favicon.svg` | Company page: what Vibe Apps does, the app list, contact and company details |
| `after-hours/` | After Hours support + FAQ (`index.html`), `privacy.html` and `terms.html`, with their own fonts and style |
| `CNAME` | The custom domain (vibeappsllc.com). GitHub Pages reads it; don't delete it |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are |

The After Hours app links to these addresses, so don't rename or move them:

- Support: `https://vibeappsllc.com/after-hours/`
- Privacy Policy: `https://vibeappsllc.com/after-hours/privacy.html`
- Terms of Use: `https://vibeappsllc.com/after-hours/terms.html`

## Publishing

Commit and push to `main`. GitHub Pages republishes within a minute or two (Settings > Pages shows the status).
Commits in this repo use the account's private no-reply address (`git config user.email` is set locally), so no
personal email shows in the history. Push while signed in to the vibeappsllc GitHub account, then switch back.

## Domain and email

`vibeappsllc.com` is registered at Cloudflare (renews yearly; WHOIS details are redacted). Its DNS lives there too:

- Four `A` records for `@`: 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153 (GitHub Pages)
- `CNAME` `www` to `vibeappsllc.github.io`
- All set to **DNS only** (gray cloud). Proxying through Cloudflare breaks GitHub's HTTPS certificate.
- Email Routing forwards `hello@vibeappsllc.com` to the business Gmail (its MX and TXT records were added by
  Cloudflare). Use `hello@` as the company's work email, for Apple and Google enrollment.

GitHub Pages serves the site on the domain with HTTPS enforced, and the old `vibeappsllc.github.io` links redirect
here automatically.

## Changes to make later

- **When an app goes live:** replace its "Coming soon" pill on `index.html` with App Store and Google Play links,
  and do the same in that app's own `index.html`.
- **A new app:** copy the `after-hours/` folder pattern into a new folder and add a card to the "Our apps" section.
- **Privacy:** if any app adds analytics, crash reporting, ads, accounts or anything that sends data, update that
  app's `privacy.html` (and the store privacy labels) first, and the "no accounts, no ads and no tracking" line here.
- **A custom domain:** buy the domain, add it under Settings > Pages > Custom domain, and point its DNS at GitHub
  (A records 185.199.108.153, .109.153, .110.153, .111.153 and a `www` CNAME to `vibeappsllc.github.io`).
  The old `github.io` links keep working because GitHub redirects them to the new domain.
- **Legal:** the privacy policy and terms are written to match what After Hours actually does but aren't legal
  advice. Have a lawyer read them when you can.
