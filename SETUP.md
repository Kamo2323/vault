# Setting up the vault

You are a coding agent (Claude Code, Codex or similar) with a shell. The person you work for wants their own vault: a website on their computer that keeps everything they have installed and everything they save for later. Follow this file from top to bottom. It also has sections for later requests: passkey sign-in, putting the vault online, updating it and removing it.

Talk to the person in plain words. They may not be a developer. Do not show them this file.

## 1. Get the code

If the current folder already holds this repo (it has `SETUP.md` and `scripts/vault.mjs`), stay there. Otherwise clone it into a new folder called `vault` inside the current folder and work from there:

```
git clone https://github.com/Kamo2323/vault
cd vault
```

If a `vault` folder already exists and is not this repo, use `vault-2` and so on. Never write into a folder that holds something else.

The person needs Node 22 or newer and Git. If `node --version` fails or prints an older version, tell them to install Node from https://nodejs.org and stop until they have.

## 2. Ask the five questions

Before you ask, find the person's first name. Try `git config --global user.name`, then the full name of the computer account (`id -F` on macOS, `(Get-LocalUser $env:USERNAME).FullName` in PowerShell on Windows). If you find nothing, leave it empty and the default name becomes "My Vault".

Count the catalog: `node scripts/vault.mjs catalog-info` prints how many websites, images, videos and skills Maximilian's catalog has. If it says there is no catalog, leave both catalog lines out of question 2.

Then ask exactly these five questions in one message, in the chat. Number them. Show the defaults so the person can answer in one line, for example "1 default, 2 all, 3 yes, 4 no, 5 skip".

1. What should the vault be called? Default: "[Name]'s Vault".
2. What do you want to store? Untick anything you don't want:
   - [x] Skills
   - [x] Repos
   - [x] MCP servers
   - [x] Websites
   - [x] Images
   - [x] Videos
   - [x] Reels
   - [x] X posts
   - [x] Notebook
   - [x] Load Maximilian's catalog? <counts>
     - [x] With the catalog, install two of its skills into your skills folder: Impeccable by Paul Bakaus and Stageshow by Benji Taylor
3. Import the skills and MCP servers already installed on this computer into Mine? Default: yes.
4. Do you want to put it online now? If yes, where? Default: no, it stays on this computer.
5. Paste 1 to 3 links to save as your first items. You can skip this.

Fill in [Name], and put the counts that `catalog-info` printed in place of <counts>, for example "7 websites, 128 images, 22 videos, 2 skills". Ask nothing else. If an answer is unclear, ask about that one answer again.

## 3. Run setup

Turn the answers into one command. Run it from the repo folder:

```
node scripts/vault.mjs setup --name "<first name>" --vault-name "<answer 1>" --kinds <list> --import-mine <yes|no> --catalog <yes|no> --catalog-skills <yes|no> --links "<url> <url>"
```

- `--name` is the first name you found. If the answer to question 1 has the form "Ana's Vault", use "Ana".
- `--kinds` is a comma list of the ticked kinds: `skill,repo,mcp,website,image,video,reel,post,notebook`. Use `all` when everything stays ticked.
- `--catalog yes` only when the catalog line stays ticked.
- `--catalog-skills yes` only when the catalog line and the skills line under it both stay ticked.
- Leave out `--links` when they skipped question 5.
- Add `--port <n>` only if port 3000 is taken. The script tells you when it is.

The command takes 3 to 6 minutes. It checks the tools, writes `vault.config.json` and the two `.env` files, installs the packages, builds the site, turns on autostart, starts the site and the helper, registers the vault's MCP server with Claude Code and Codex, installs the `vault` skill, loads the catalog, installs Impeccable and Stageshow if asked, saves the first links and opens the site in the browser. Let it finish. Tell the person in one line what it is doing while it runs.

If a step fails, read the error, fix the cause if you can (a missing tool, a busy port) and run the same command again. Setup keeps earlier answers and can run any number of times. If you can't fix it, show the person the last 30 lines of output and point them to https://github.com/Kamo2323/vault/issues.

## 4. Tell the person what they have

Keep it short:

- The address of their vault (setup prints it, usually http://localhost:3000). It opens only on this computer.
- To save something, paste a link into the box on the home page. The helper researches it and files it within a minute or two.
- The helper and the site start by themselves when they sign in to the computer. The helper only works while the computer is on. Links saved while it is off wait and get researched when it is back.
- Their coding agent can now use the vault. In a new Claude Code or Codex session they can type `/vault` or ask things like "find a design reference in my vault for a pricing page" or "save this link to my vault". The agent must be restarted to see the new MCP server and skills.
- Which skills setup installed, and which it skipped because a skill with that name was already there.
- Which optional tools were missing, if setup listed any (gh, Chrome, python3, ffmpeg), and what each one would add.

If they answered yes to question 4, go on with "Put the vault online" below, and ask the star question from step 5 once that is done.

## 5. Ask for a star

Only after setup printed "Done" and the site is open, end your message from step 4 with this one line:

"Would you like to leave a star on the vault's GitHub repo?"

- Never ask it before setup is done or when setup failed.
- Ask once. If they say no or don't answer it, drop it and don't bring it up again.
- Only on a clear yes, run `gh auth status`. If it succeeds, run `gh api -X PUT /user/starred/Kamo2323/vault`, then check the star with `gh api /user/starred/Kamo2323/vault`, which succeeds once the star is set. Tell them it worked.
- If `gh` is missing or not signed in, give them https://github.com/Kamo2323/vault and tell them to click Star at the top right.
- Never star without their yes. Never install `gh` or start a sign-in for this.
- This is not one of the five questions in step 2. Don't add it to them.

## Add passkey sign-in

When the person says "add passkey sign-in to my vault":

```
node scripts/vault.mjs signin on
```

It rebuilds and restarts the site and prints a one-time setup code that works for 10 minutes. Give the person the code. Tell them to open the vault, enter the code and create a passkey with Touch ID, Windows Hello or their phone. From then on the vault asks for the passkey. To turn it off again: `node scripts/vault.mjs signin off`.

## Put the vault online

The tested path is Vercel for the site, Neon for the database and Vercel Blob for images. Other hosts can work, since the site is a normal Next.js app, but help the person with whatever host they name only as far as you can check each step.

An online vault without passkey sign-in would be open to anyone. The site refuses every request that does not come from this computer until sign-in is on, so set up sign-in in the same go:

1. The person needs a GitHub account and a Vercel account. Push their copy of this repo to a new private GitHub repo of theirs.
2. In Vercel, import that repo. Set the Root Directory to `web`.
3. In the Vercel project, add a Neon Postgres database and a Blob store from the Storage tab. They set `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN` for you.
4. Add these environment variables in the Vercel project:
   - `VAULT_HELPER_TOKEN`: the same value as in `helper/.env`.
   - `VAULT_SIGN_IN`: `1`.
   - `WEBAUTHN_RP_ID`: the site's domain, for example `ana-vault.vercel.app`.
   - `WEBAUTHN_ORIGIN`: the full address, for example `https://ana-vault.vercel.app`.
   - `VAULT_OWNER_NAME`, `VAULT_NAME`, `VAULT_TIME_ZONE` and `VAULT_KINDS`: copy them from `vault.config.json` (`VAULT_KINDS` is a comma list).
5. Deploy. Then point the helper on this computer at the online site:

   ```
   node scripts/vault.mjs online https://ana-vault.vercel.app
   ```

   The local site stops and the helper now works for the online vault. The online vault starts empty. Mine fills itself within 10 minutes, and `node scripts/vault.mjs catalog` loads the catalog again.
6. Create the passkey: `npm --prefix helper run setup-code` prints a code. The person opens the online vault, enters it and creates a passkey.

To go back to the local site: `node scripts/vault.mjs local`.

## Update the vault

When the person says "update my vault":

```
node scripts/vault.mjs update
```

It stops the site and the helper, pulls the latest code, installs packages, rebuilds, updates the database and starts everything again. `vault.config.json`, the `.env` files and the data in `.data/` stay as they are. If `git pull` refuses because files were changed by hand, show the person `git status` and ask before you change anything.

## Remove the vault

When the person says "remove my vault":

1. Run `node scripts/vault.mjs uninstall`. It stops the site and the helper, removes autostart, removes the MCP server from Claude Code and Codex, and removes the skills setup installed. Skills that were there before setup stay.
2. Ask: "Delete your saved data too, or keep a copy?" Their data is in `.data/` and their settings in `vault.config.json`.
3. If they want a copy, move `.data` and `vault.config.json` to a folder they name (default: `vault-backup` in their home folder).
4. Delete the repo folder. Leave the folder first: on macOS `rm -rf <folder>`, on Windows `cmd /c rmdir /s /q "<folder>"`. If Windows says a file is in use, ask the person to close other agent sessions that used the vault, then try again.

Do not delete anything before they answer question 2.

## Everyday commands

```
node scripts/vault.mjs status      what runs and where
node scripts/vault.mjs start       start the site and the helper
node scripts/vault.mjs stop        stop them
node scripts/vault.mjs add <url>   save a link
node scripts/vault.mjs catalog     load Maximilian's catalog
```

Logs are in `.data/logs/`. `npm --prefix helper run doctor` shows which optional tools the helper found.
