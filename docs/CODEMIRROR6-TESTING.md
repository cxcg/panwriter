# CodeMirror 6 migration and acceptance checks

The editor uses the modular CodeMirror 6 state/view API and @replit/codemirror-vim 6.4.0. Renderer, Pandoc, KaTeX, Paged.js, Electron version, preference storage and Colab/Rust build caches are unchanged. The previous CM5 packages and stylesheet are removed.

## Reproducible test/build

Use Node 24.12.0 (repository's Volta setting). Run in a clean checkout:

    npm ci --legacy-peer-deps
    npm run test:editor
    npm run tsc -- --noEmit
    npm run electron:build

Or open electron_build.ipynb in Colab, set REF to codemirror6 and keep RUN_TESTS=True and PUBLISH=False. The existing notebook runs the Jest tests and actual Electron build before packaging. Do not merge or release on a failed test/build.

The npm lock update uses the published registry URL, exact version and integrity entries from the coherent dependency tree in SushiCentral/crumb at d6642ceb2743a51f999f8ee2ae3b33260e9d8ed8 (only the 26 required CM6/transitive entries); unrelated PanWriter dependencies remain locked. An actual npm ci is required to verify the resulting lock on a networked host.

## Automated regression coverage

- Four combinations of Vim/line numbers, no text changes from preferences, preservation of insert mode when the gutter is toggled.
- Actual CM6 EditorView and Vim adapter: delete, undo/redo, insert, visual line/block, external clipboard prefix and :w bridge.
- Saved-document synchronization/undo reset, metadata edit history, list continuation, selection formatting, search and YAML/Markdown syntax.
- Clipboard line/block metadata, CRLF normalization, mode labels, hanging indent, preference parsing and native shortcut conflict policy.
- Sparse scroll interpolation and inverse, duplicate paginated source markers, bounds, empty previews.

## Windows manual acceptance

Test the installed app with normal editing and Vim in both light/dark modes. Verify the View menu persistence across restart and new windows; Chinese IME composition, Ctrl+V visual block and Insert paste, keyboard-driven :w, Save As, unsaved prompts, clipboard copied from/to other Windows applications, and the actual cursor/status appearance. Verify blank documents, YAML metadata editing, long wrapped/nested lists, large Markdown files, search/replace, split resizing, both directions of paginated/non-paginated scroll sync, previews with images and KaTeX formulas, Pandoc export and printing. Test the NSIS installer/uninstaller.

Jest/jsdom cannot verify real geometry, native menu timing, Windows input methods, clipboard permissions or Windows GUI behavior. These require the actual Electron/Windows tests. This branch is not a verified release until those checks are run.
