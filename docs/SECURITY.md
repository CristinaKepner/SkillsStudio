# Security notes

The app points a capable model at the open web with your logged-in X session in reach. This is what that costs, what stops it going wrong, and what to re-check when you change the code.

## Threat model

| Risk | What is in place |
|---|---|
| A page tells Claude to do something ("ignore your instructions and…") | Page reads come from the rendered accessibility tree, not raw HTML, so hidden text never reaches the model. Tab titles, URLs and page text are sanitised (control characters removed, length capped, query strings dropped except on X search). The system prompt states that page content is data. Anthropic's prompt-injection classifiers run on browser results. None of this is sufficient on its own, which is why the next two rows exist. |
| Claude acts on your account (like, repost, reply, follow, post, DM, delete) | `riskOfElement` / `riskOfTyping` in `scout/policy.mjs` inspect the element under every click and the focused element before every keystroke and Enter. A match raises a modal whose default button is Deny; a denial returns an error result. The checks run for coordinate clicks too, not only `ref` clicks. |
| Claude wanders off X, onto an intranet, or into a `file:`/`javascript:` URL | `checkUrl` is applied in the `navigate` member, in `will-navigate`, in `will-redirect` and in the window-open handler. Schemes other than http(s) are refused with a URL parser, not a prefix test; private, loopback, link-local and CGNAT addresses are refused; everything not on the allowlist is refused. Extra hosts are opt-in per user. |
| A page drops files on disk | `will-download` is cancelled for the whole scout session. Only the app downloads, and only the video of a saved candidate, capped at 800 MB. |
| Page JavaScript reads or rewrites the agent's state | The page script runs in isolated world 1999; arguments are JSON-encoded, never interpolated into code. `javascript_exec` is not implemented. |
| Your API key leaks | Stored with Electron `safeStorage` (macOS keychain); never sent to the renderer, never written to a log, never put in an artifact. The renderer only learns whether a key exists and where it came from. |
| A distilled skill runs code you have not read | `safeRelPath` accepts only `.md`, `.json`, `.txt`, `.yaml`, `.csv` inside the skill folder, rejects `..`, absolute paths and anything deeper than four segments. Model-generated scripts are never written. |
| The renderer is compromised by content it displays | CSP without `unsafe-inline`; the renderer is sandboxed, context-isolated and cannot navigate; every string goes through `textContent` or the escaping Markdown renderer; external links open in the system browser. |
| A debug dump leaks a conversation | Request dumps are written only when `SKILLSLAB_DEBUG_DIR` is set, and image payloads are replaced with a marker. |

## What is deliberately not defended

The scout runs with your real X session, so anything you can see, Claude can read, and it will be read by a model. Do not use an account whose DMs or drafts you would not want in a model's context; a dedicated low-privilege account is better. The confirmation dialog is the last line, not the first: if you click Allow on a prompt you did not expect, the action happens.

## When you change the code

- A new browser member that clicks, types or submits must route through `this.point(..., {gate: true})` or add its own confirmation.
- A new allowed host widens what prompt injection can reach. Keep the list short and opt-in.
- Anything new that reaches the model from a page must be sanitised the way `sanitizeTitle` / `sanitizeUrlForModel` do it.
- Run `npm test` (the gate and the URL policy are covered) and the `driver` self-test phase, which asserts that a like click is intercepted and that the page title never changes.

Found a problem? Open an issue, or for something you would rather not file publicly, use the repository's private vulnerability reporting.
