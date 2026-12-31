# Connecting your Google Sheet

About ten minutes, once. Until it is done the site works as before; only **Leave a little piece of you** and **Send someone my world** answer "Sending isn't available right now".

You will end up with three values:

| Name | What it is |
| --- | --- |
| `GOOGLE_SCRIPT_URL` | The web app address, ending in `/exec` |
| `GOOGLE_SCRIPT_SECRET` | A long random password shared by the script and the website |
| `APP_BASE_URL` | Your site's address, for example `https://example.com` |

Keep the secret out of chats, screenshots and Git. None of the three may start with `VITE_`.

## 1. Paste the script

1. Create a new spreadsheet at <https://sheets.new>. Do not share it with anyone.
2. Open **Extensions > Apps Script**.
3. Delete everything in `Code.gs`, paste the whole of `apps-script/Code.gs`, and save. That file is kept on the owner's computer, not in this repository.

## 2. Run `setup` once

1. Choose **setup** in the function list at the top and press **Run**.
2. Google asks for permission, because the script edits this spreadsheet. Pick your account. For a script you wrote yourself it may say "Google hasn't verified this app": choose **Advanced**, then **Go to (project name)**, then **Allow**.
3. The spreadsheet now has two sheets with their headings: **Messages to me** for what visitors leave for you, and **Messages** for worlds sent to other people.

## 3. Copy the secret

Open **Project Settings** (the gear) and scroll to **Script Properties**. `setup` has made `GOOGLE_SCRIPT_SECRET` for you. Copy its value. You may replace it with your own long random text.

## 4. Deploy

1. **Deploy > New deployment**, then the gear > **Web app**.
2. **Execute as: Me**. **Who has access: Anyone**. Not "Anyone with Google account": the website has no Google account.
3. **Deploy**, and copy the **Web app URL** ending in `/exec`.
4. Open that address in a private window. It should say `A Little World is here.` If it asks you to sign in, access is not set to **Anyone**. A school or work account may not offer **Anyone**; use a personal Google account in that case.

"Anyone" means anyone can reach the address. Without the secret the script refuses to read or write anything.

## 5. Try it on your computer

Copy `.env.example` to `.env.local` and fill it in. Leave `APP_BASE_URL` empty here, so that links point at your computer. Git ignores `.env.local`.

```
npm install
npm run dev
```

Draw, choose **Leave a little piece of you**, and check that a row appears in **Messages to me**. Then choose **Share > Send someone my world**, send yourself a letter, check **Messages**, and open the link. `npx vercel dev` works too; it asks to link the folder to a Vercel project the first time.

## 6. Add the values to Vercel

**Project > Settings > Environment Variables**: add all three, with `APP_BASE_URL` set to your real address. Mark the secret as sensitive. They take effect from the next deployment.

If you also use preview deployments, leave `APP_BASE_URL` out of the Preview environment, so that preview links stay on the preview.

## Everyday use

- **Switch a link off:** change **Status** from `Active` to `Disabled`. Change it back to switch it on. It takes effect the next time the link is opened.
- **Delete a letter:** delete its row.
- Do not rename the two sheets or change their headings.
- Everyone you share the spreadsheet with can read every message.

## After editing the script, or when `Code.gs` has changed

Replace the script in **Extensions > Apps Script** with the new `Code.gs` first.
Saving is not enough. Use **Deploy > Manage deployments > pencil > Version: New version > Deploy**. That keeps the same address. **New deployment** would create a different one.

To change the secret, change it in Script Properties and in Vercel, then redeploy the site.

## If something is wrong

Vercel's function log names the kind of failure, never the contents of a letter.

| What you see | Likely cause |
| --- | --- |
| "Sending isn't available right now" | A variable is missing, or the address is not a `https://script.google.com/.../exec` one. Redeploy after adding variables |
| Log: `script answered unauthorized` | The two secrets differ |
| Log: `the script does not accept messages yet` | The deployed `Code.gs` is older than the site. See **After editing the script** |
| Log: `script answered not_configured` | The script has no `GOOGLE_SCRIPT_SECRET` property. Run `setup` |
| Log: `script answered sheet_layout` | The headings in one of the two sheets were changed. Restore them, or rename that sheet and run `setup` again |
| Log: `no JSON, status ...` | Google returned a sign-in or error page. Check access is **Anyone** and the address ends in `/exec` |
| "That's a lot of letters at once" | The limits: 10 letters per visitor in ten minutes, 300 from everyone in an hour. Change `RATE` in `Code.gs` |

Apps Script suits a personal card, not heavy traffic: it is slower than a database, often taking a second or more, and Google applies daily quotas. To move to a database later, replace `server/store.js` and keep its `save` and `find`.
