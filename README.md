# Grill Me Assistant

A local-only Electron desktop app for running ChatGPT-style “grill me before coding” sessions without using the OpenAI API.

The app does **not** call ChatGPT, scrape ChatGPT, or use any paid API. It is a local UI that:

- gives you a prompt template to paste into ChatGPT,
- parses the questions ChatGPT gives back,
- presents them one at a time,
- lets you answer yes/no, true/false, either/or, multiple-choice, and fill-in questions,
- builds a numbered answer sheet,
- copies a final response back to ChatGPT.

## Requirements

Install Node.js first if you do not already have it:

- Recommended: Node.js 20 LTS or newer
- npm comes bundled with Node.js

Check from a terminal:

```bash
node -v
npm -v
```

## Fast start on Windows

Double-click:

```text
Launch Grill Me Assistant.bat
```

The first run installs Electron dependencies, so it may take a bit longer. Later launches should be faster.

## Fast start on Linux/macOS

From this folder:

```bash
chmod +x launch-grill-me.sh
./launch-grill-me.sh
```

## Manual start

```bash
npm install
npm start
```

## Optional: build a portable app

Windows portable build:

```bash
npm install
npm run package:win
```

The output will appear in the `dist` folder.

Linux AppImage:

```bash
npm install
npm run package:linux
```

macOS DMG:

```bash
npm install
npm run package:mac
```

## Expected ChatGPT question format

Use the built-in prompt from the app, or follow this structure:

```text
Should the app be keyboard-first?
What should the app title be?
Should the UI feel minimal or game-like?
Which output format should the final answer sheet use?
a) Numbered answers only
b) Questions and answers
c) JSON
Should fill-in responses allow multiple lines?
```

Numbered questions are also supported:

```text
1. Should the app be keyboard-first?
2. What should the app title be?
3. Should the UI feel minimal or game-like?
4. Which output format should the final answer sheet use?
a) Numbered answers only
b) Questions and answers
c) JSON
5. Should fill-in responses allow multiple lines?
```

Rules:

- Each non-empty, non-option line becomes a question.
- Numbering is optional. If ChatGPT omits numbers, the app treats the first question line as `1.`, the second as `2.`, and so on.
- Either/or questions should contain exactly two clear options joined by `or`, such as `Should the UI feel minimal or game-like?`. If the parser detects `or` but the question should be open-ended, use the on-card switch to answer it as fill-in instead.
- Multiple-choice options go directly below the question as `a)`, `b)`, `c)`, etc.
- Do not include answers in the pasted question list.
- Do not include headings, explanations, tables, or markdown bullet lists.
- Final output never wraps answers in quotation marks. If you type `"not now"`, the answer sheet prints `not now`.

## Keyboard controls

- Manual override:
  - Use the Override button on any question to type a custom answer without changing the detected question type.
  - Enter = submit the override
  - Shift+Enter = new line
- Yes/No, True/False, or Either/Or:
  - Left arrow = No / False / left option
  - Right arrow = Yes / True / right option
  - Detected either/or questions can be switched to fill-in from the question card
- Multiple choice:
  - Up/down arrows = move selection
  - Enter = submit selected option
  - Letter keys = submit matching option, such as A, B, C
  - Number keys = submit matching option, such as 1, 2, 3
- Fill-in:
  - Enter = submit
  - Shift+Enter = new line

## Notes

- Data is temporary per session.
- Pasting and parsing a new question set clears the previous answer state.
- The app does not grade answers. It only collects design choices and sends them back to ChatGPT.
- The Override button submits a custom fill-in answer for the current question, regardless of whether the question was detected as yes/no, either/or, multiple choice, or fill-in.
- The Undecided button submits: `Undecided, you can pick what you think is best in terms of user experience.` and advances to the next question.


## Clipboard behavior

The copy buttons use Electron's desktop clipboard API. If a copy button ever fails because the app was opened outside Electron, select the output text manually and press `Ctrl+C`.
