# Valix — Free Fire & BGMI tournament website

A static website for Valix tournaments. Players register, verify their email with a code, pay through Cashfree, and follow the live board.

## Folder layout

```
index.html              the website (all pages are sections; the menu switches them)
assets/css/style.css    all styling
assets/js/app.js        all behaviour: games, registration, rules pop-up, live board, accounts
assets/img/             logo files
backend/Code.gs         Google Apps Script backend (paste into script.google.com)
CNAME                   your custom domain for GitHub Pages
```

## Settings to change before going live

Open `assets/js/app.js` and check the settings at the top:

| Setting | What it does |
|---|---|
| `SHEET_URL` | Your Apps Script web app link (ends in `/exec`). Required for email codes, registrations, accounts and the live board. |
| `valix.tournament@gmail.com` | Your Gmail address, shown in the footer and contact cards. |
| `INSTAGRAM_URL` | Your Instagram page. |
| `ORGANIZER_NAME` | Shown on the payment area. |
| `MATCH_TIME` | Start time for the countdown, for example `"20:00"` (IST, 24-hour). |
| `CASHFREE_ON` | `true` when players pay through Cashfree. |

Fees are set on the server in `backend/Code.gs` (the `FEES` list), not in the website.

**Never put secrets in this repository.** Cashfree keys belong in the Apps Script **Script properties**.

## Run it on your computer

Open `index.html` in a browser. Everything except the server features (email codes, registrations, accounts, live board, payments) works offline.

## Put it on GitHub Pages

1. Create a new **public** repository on GitHub, for example `valix-website`.
2. Upload the contents of this folder to the repository root (`index.html`, `assets/`, `CNAME`, and so on). Keep `backend/` too, so you have the script in one place.
3. Go to **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, then save.
4. In the same page, set **Custom domain** to `valix.online` and save. The `CNAME` file keeps it set.
5. At your domain registrar, point `valix.online` to GitHub Pages. GitHub shows the exact records under **Settings → Pages**, and they usually look like four `A` records for `@` plus a `CNAME` for `www`.
6. When the domain shows as verified, tick **Enforce HTTPS**.

## Update the live site

Edit the files, commit them, and GitHub Pages publishes the new version within a minute or two.

## Backend (Google Apps Script)

1. Open your Google Sheet, then **Extensions → Apps Script**.
2. Paste `backend/Code.gs` in place of the old code.
3. Add these Script properties: `CF_APP_ID`, `CF_SECRET`, `CF_ENV` (`sandbox` or `production`), `SITE_URL` (`https://valix.online`) and `GROUP_LINK`.
4. **Deploy → Manage deployments → edit → New version → Deploy.** Keep the same link, or update `SHEET_URL` if it changes.

Sheet tabs used: `Registrations`, `Payments`, `Leaderboard`, `Players`. The `Valix Payments` Drive folder holds payment screenshots.

## Notes

- Free Fire and BGMI are trademarks of their owners. This site is an unofficial community tournament page.
- Real-money tournaments can fall under India's online gaming law. Get legal advice before taking entry fees.
