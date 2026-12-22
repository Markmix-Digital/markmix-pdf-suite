# Getting the apps to people: signing, stores and updates

Everything here can be done from a phone browser. The build machine (GitHub Actions) runs every
command, so you never need a computer or a terminal.

## Already working

| What | How |
|---|---|
| Update check in every app | Built in. The apps check GitHub once a day and show "new version available". |
| Android signing | Done with your key (secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_PASSWORD`, `ANDROID_KEY_ALIAS`). |
| Android automatic updates (free) | People install [Obtainium](https://obtainium.imranr.dev) and add `https://github.com/Markmix-Digital/markmix-pdf-suite`. |
| Mac | Self-signed ("ad-hoc"), so macOS shows "unidentified developer" instead of "damaged". First open: right-click → **Open**. |
| iPhone / iPad | Unsigned `.ipa` for [SideStore](https://sidestore.io) or [AltStore](https://altstore.io) (free Apple ID, refreshed every 7 days by the store app), or the website: Safari → Share → **Add to Home Screen** (works offline). |

## Windows code signing: free with SignPath Foundation

Signed installers stop the "Windows protected your PC" screen over time. SignPath Foundation signs
open-source projects for free (AGPL qualifies).

1. Apply: <https://signpath.org/apply>. Project: *Markmix PDF Suite*; repository:
   `https://github.com/Markmix-Digital/markmix-pdf-suite`; licence AGPL-3.0; build system GitHub Actions.
2. When approved, SignPath gives you an organization ID, a project slug and a signing policy slug,
   and you create an API token in their web app (Profile → API tokens; the token needs the
   "submitter" role on the project).
3. In GitHub → the repo → **Settings → Secrets and variables → Actions**:
   - **Secrets** tab → New repository secret: `SIGNPATH_API_TOKEN` = the token.
   - **Variables** tab → New repository variable (three times):
     `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG` (e.g. `markmix-pdf-suite`),
     `SIGNPATH_SIGNING_POLICY_SLUG` (usually `release-signing`).
4. That's all: the next release is signed automatically (the workflow checks for these and
   switches signing on by itself). In SignPath, set the artifact configuration to sign the
   `.exe` and `.msi` files inside the uploaded ZIP.

## Windows Package Manager (winget): free

Lets people install and update with `winget install MarkmixDigital.MarkmixPDFSuite`.

1. Make a GitHub token: <https://github.com/settings/tokens/new?scopes=public_repo&description=winget>
   (classic token, only the **public_repo** box ticked, expiry 1 year). Copy it.
2. Add it as the secret `WINGET_TOKEN` (same Secrets page as above).
3. On every release, the "Submit to winget" step sends the new version to Microsoft's catalogue
   (a pull request on github.com/microsoft/winget-pkgs). Microsoft's checks usually take 1–3 days.
   GitHub will email you if a reviewer asks a question.

## Mac: the paid route (optional)

Removing the Mac warning completely needs an Apple Developer account ($99/year):
<https://developer.apple.com/programs/enroll/>. With it the build can sign and notarize the Mac
app, and also sign the iPhone app for TestFlight / the App Store. There is no free alternative.
Until then, the release notes tell Mac users the one-time step, or the Terminal command:

```bash
xattr -dr com.apple.quarantine "/Applications/Markmix PDF Suite.app"
```

## Google Play (optional, $25 one time)

1. Create a developer account: <https://play.google.com/console/signup> ($25 once; for a personal
   account Google asks for ID and a test with 12 testers for 14 days before going public).
2. Play only accepts **.aab** files, and the first download may be at most 200 MB. Our app with all
   the AI models and engines is about 295 MB, so the Play version needs the large files moved into
   "asset packs". Ask Claude to "make the Google Play build" and it will add that and an `.aab`
   to the workflow, signed with the same key.
3. Free alternatives that already work: the APK on GitHub Releases plus Obtainium for updates.
   (F-Droid and IzzyOnDroid don't accept apps this large.)
