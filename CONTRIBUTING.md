# Contributing to Markmix PDF Suite

Thanks for helping! Bug reports, tool ideas, translations and code are all welcome.

## Ground rules

1. **Files never leave the device.** Tools must process files in the browser. No uploading user files to any server.
2. **Keep it light.** Load big libraries with `import()` inside the tool that needs them, never at the top of shared code.
   If a tool needs a large download (an AI model, an engine), tell the user its size before it starts.
3. **Free means free.** No paywalls, sign-up walls or usage limits.
4. **Plain words.** Messages should be short and clear for people who aren't technical.

## Getting started

```bash
npm install
npm run dev
```

## Making a change

1. Fork the repo and create a branch: `git checkout -b my-change`.
2. Make your change. Run `npm run build` to make sure it type-checks and builds.
3. Test the tool with a few real files, on a phone-sized screen too.
4. Open a pull request describing what you changed and how you tested it.

## Translations

Shared interface text lives in `src/i18n/index.ts`. To add a language, copy the `en` dictionary, translate the values and register it in the same file.

## Reporting bugs

Use the [feedback form](https://markmixpdf.vercel.app/feedback) or open a GitHub issue. Include the tool name, what you did, what you expected and what happened. Please don't attach private documents.

By contributing, you agree that your work is released under the project's AGPL-3.0 license.
