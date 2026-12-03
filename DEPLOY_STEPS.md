# BazaarPulse: how to run, upload to GitHub, and deploy on Render

You need: a GitHub account, a Render account (sign up at render.com with GitHub), and about 20 minutes.

---

## Part 1: Install the tools (one time only)

1. **Node.js:** go to https://nodejs.org, download the **LTS** version, install with default options.
2. **Git** (only needed for Option B in Part 3): https://git-scm.com/downloads, install with default options.
3. **Close and reopen** any terminal, then check:
   ```
   node -v
   npm -v
   git --version
   ```
   Each should print a version number.
   On Windows, if PowerShell shows "running scripts is disabled", use **Command Prompt** instead.

---

## Part 2: Run it on your computer (to check it works)

1. **Unzip** `bazaarpulse.zip`. You get a folder called `bazaarpulse` containing `package.json`, `src`, `README.md`, etc.
2. Open a terminal **inside that folder**. In VS Code: *File → Open Folder → bazaarpulse*, then *Terminal → New Terminal*.
3. Run:
   ```
   npm install
   npm run dev
   ```
4. Open the link it prints (usually **http://localhost:5173**). Keep the terminal open while you use it.
5. Optional check: `npm run build` should finish without errors. This is exactly what Render will run.

Stop the server with **Ctrl + C**.

---

## Part 3: Put the code on GitHub

First, on **github.com**: click **+ → New repository**
- Repository name: `bazaarpulse`
- Visibility: **Public** (required by the hackathon)
- Do **NOT** tick "Add a README", ".gitignore" or "license". They are already in the folder.
- Click **Create repository**.

### Option A: Upload through the website (no Git needed)
1. On the new empty repo page, click **"uploading an existing file"**.
2. Open the `bazaarpulse` folder, select **everything inside it** (not the folder itself) and drag it into the browser.
   - Do **not** upload `node_modules` or `dist` if they exist (they are created by `npm install` / `npm run build`).
3. Commit message: `Round 1 static frontend prototype` → **Commit changes**.
4. Check that `package.json`, `index.html`, `src/` and `LICENSE` are visible at the top level of the repo.

### Option B: Upload with Git commands
Run these inside the `bazaarpulse` folder (replace `YOUR-USERNAME`):
```
git init
git add .
git commit -m "Round 1 static frontend prototype"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/bazaarpulse.git
git push -u origin main
```
If Git asks for a login, a browser window will open. Sign in to GitHub there.

---

## Part 4: Deploy on Render

1. Go to https://render.com → sign in **with GitHub**.
2. Click **New + → Static Site**.
3. Connect GitHub if asked, then pick the **bazaarpulse** repository.
4. Fill in:
   | Field | Value |
   |---|---|
   | Name | `bazaarpulse` (this becomes part of the URL) |
   | Branch | `main` |
   | Root Directory | *(leave empty)* |
   | Build Command | `npm install && npm run build` |
   | Publish Directory | `dist` |
5. Click **Create Static Site** and wait 1 to 3 minutes until the log says **"Your site is live"**.
6. Your link appears at the top, e.g. `https://bazaarpulse.onrender.com`. Open it, click through all 4 screens and the **EN / বাং** toggle.

Every later `git push` (or upload) to `main` redeploys automatically.

---

## Part 5: Final checks before submitting (deadline Dec 5)

- [ ] Open the **Render link** and the **GitHub link** in a **private/incognito window**. Both must open without logging in.
- [ ] GitHub repo is **Public** and shows the **MIT** licence.
- [ ] In `README.md`, fill in **team member names** under "Team Harbinger".
- [ ] Send both links to the team so they can go on **slide 5** of the deck and in the submission form.

## If something fails
- **Render build fails:** open the build log, copy the red error lines, and send them to Zubaer.
- **Page is blank on Render:** check that Publish Directory is exactly `dist`.
- **`npm` not recognized:** Node.js isn't installed, or the terminal was opened before installing it. Reopen the terminal.
