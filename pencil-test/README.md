# Pencil wall test

One page that answers one question: does drawing walls with the Pencil feel good enough to keep going?

Open `index.html` in Safari on the iPad. On a computer, a mouse stands in for the Pencil.

| Input | Action |
|---|---|
| Pencil drag | Draws a straight wall in 15 degree steps |
| Pencil hover | Previews where the wall will start |
| Tap a wall or its length | Sets an exact length, or flips the outside face |
| One finger | Pans |
| Two fingers | Zoom. A two-finger tap undoes |
| Mouse | Drag draws, right-drag pans, scroll zooms, Ctrl Z undoes |

The wall and snap logic sits in its own `<script id="wall-logic">` block and never touches the screen code.

Tests, from the top of the repository. The browser tests need Playwright and run in Chromium, not Safari.

    node --test pencil-test/test/*.test.js

Controls follow Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/layout), in the project's own colors: 44 point targets, capsule buttons, one prominent button, and a length panel that points at its wall and saves when you tap away.
