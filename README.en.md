# Mes mots (My words)

An augmentative and alternative communication (AAC) app for a child who doesn't speak and
can't read yet. They touch a cell, the tablet says the word.

It is a **free, open source alternative to Proloquo2Go, TouchChat or LAMP Words for Life**, for
a family who needs a simple grid. Those apps cost $250 to $300 on iPad. Mes mots costs nothing:
no purchase, no subscription, no ads, and the code is open.

It works offline, installs from a link, and **nothing ever leaves the device**: no account,
no server, no data sent anywhere.

**[Try it in your browser](https://ohugonnot.github.io/mes-mots/)** · [Français](README.md)

The app is in English and in French. It follows the language of the device on first launch, and
parents can switch at any time in the parent area. In English the words are read by the voice of
the tablet; the recorded voices and the parent handbook are in French for now.

| | |
|:--|:--|
| <img src="docs/captures/en/a1-child-screen.png" alt="The child's screen: a grid of cells, each with a picture and a word" width="380"> | <img src="docs/captures/en/i1-it-hurts.png" alt="The &quot;it hurts&quot; screen: one cell per body part" width="380"> |
| The child's screen. One cell, one word, one voice. | "It hurts", one cell per body part. |
| <img src="docs/captures/en/d1-cell-editor.png" alt="The cell editor in the parent area" width="380"> | <img src="docs/captures/en/h1-paper-board.png" alt="A board laid out for printing" width="380"> |
| The parent area: what the child sees, what they hear. | The same board on paper, ready to print. |

The parent handbook, twenty-four illustrated chapters, is here:
**[docs/notice-famille.pdf](docs/notice-famille.pdf)** (French).

## What it does

A grid of cells, each with a picture and a word. One press, one voice. Below it, a few
worlds: home, outside, "it hurts". A bar of essential words that never moves.

The parent gets in through a long press in a corner, then an arithmetic question. That's
where they add a word, take a photo, record their own voice, rearrange cells, print the
boards on paper, back up and restore.

- **Family photos** replace the symbols when a face speaks better than a drawing.
- **The voices of people close to the child** are recorded cell by cell. A child recognises
  their mother's voice long before they recognise a word.
- **"It hurts"** shows one cell per body part, or two drawn bodies to touch, whichever the
  parent picks.
- **Boards print on paper**: a tablet breaks, paper doesn't.
- **Backups** are `.obz` files in [Open Board Format](https://www.openboardformat.org/),
  readable by other AAC apps.
- **A daily log** tells the parent what the child asked for, with the time, and clears at
  midnight. No statistics, no counting.

## A free alternative to Proloquo2Go, TouchChat and LAMP

| App | Price on iPad, US App Store |
|:--|:--|
| **Mes mots** | **$0, no in-app purchase** |
| [Proloquo2Go](https://apps.apple.com/us/app/id308368164) | $249.99 |
| [TouchChat HD with WordPower](https://apps.apple.com/us/app/id412351574) | $299.99 |
| [LAMP Words for Life](https://apps.apple.com/us/app/id551215116) | $299.99 |
| [Avaz AAC, Lifetime Edition](https://apps.apple.com/us/app/id558161781) | $299.99 |
| [TD Snap](https://apps.apple.com/us/app/id1072799231) | free download, paid monthly options |

Prices read on the US App Store on 16 December 2026. The names are trademarks of their
publishers, with which this project has no connection.

Mes mots does not replace everything those apps do: they carry thousands of words and years of
work by speech therapists. It covers the starting point: one finger, one cell, one word. It also
lets you try with the child before spending $300.

## What makes it different

Free and open AAC apps already exist, and good ones:
[Cboard](https://www.cboard.io) (backed by UNICEF) and
[AsTeRICS Grid](https://grid.asterics.eu/) (University of Applied Sciences Technikum Wien). Against those, free is not the promise.
This is.

**Nothing leaves the device.** No account to create, no server to talk to, no sync. The
words, photos and recorded voices stay in the tablet's browser storage. That's also the
trade-off: you back up yourself, and the app reminds you to.

**A cell never moves.** A child who can't read learns by where their finger goes. That
promise isn't an intention, it's held by tests, and a mutation bench checks that those tests
actually bite.

**It's small.** A grid, words, voices. No smart home, no YouTube, no dashboard. A family who
only wants a finger to make a word has nothing to wade through.

## What it doesn't do

Worth saying up front, because it decides whether this is for you.

No eye tracking and no switch access: it's used with a finger. No vocabulary of several
thousand words built by speech therapists over years, of the kind Proloquo2Go, TouchChat or
LAMP Words for Life carry. No grammar and no conjugation: you place words, you don't build
complex sentences. No sync across devices, by choice.

If your child needs what those apps do, they're worth their price. This one is for the other
case: a simple grid, right now, with nothing paid up front.

## Install on a tablet

Open the link in Chrome or Edge, then "Install app" from the address bar or the menu. It then
opens like an app, with no browser chrome, and works in airplane mode.

On iPad, use Share, then "Add to Home Screen". Do it before adding your own words: the
installed app opens empty, and iPad erases the data of websites that stay closed for a week.

Once installed it never asks for the network again, except to update itself.

## Development

```bash
npm install --ignore-scripts
npm run dev          # http://localhost:5173
npm run build        # the real build, service worker included
npm run preview      # http://localhost:4173, the only one where installing can be tested
```

Vue 3 and TypeScript, with no UI library: the CSS is written by hand, component by component.
Data follows [Open Board Format](https://www.openboardformat.org/) and lives in IndexedDB.

### Tests

```bash
npm run typecheck
npx vitest run                 # pure logic
npx playwright test            # browser journeys
npm run recette                # offline, updates, backups: Chromium and WebKit
./mutation.sh                  # proof that the tests bite
```

The last one deserves a word. A green suite proves less than it looks: it proves nothing
broke, not that anything is checked. `mutation.sh` breaks the code on purpose, one pattern at
a time, and checks that a test turns red each time. A pattern that survives points at a
decorative test. That's what lets the claim above, that a cell never moves, be more than a
sentence.

## Symbols

The drawings come from **Mulberry Symbols** by Steve Lee, under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). They are redistributed here
unchanged, only renamed after the French word of the cell they illustrate. Details in
[CREDITS.md](CREDITS.md).

Two symbols, the tick and the cross, were drawn for this app and follow its licence.

## Licence

Code under [AGPL-3.0](LICENSE). You may use, modify and redistribute it. If you host a
modified version, you must publish your changes.

Mulberry symbols keep their own CC BY-SA 4.0 licence, which does not extend to the code.

## A word of caution

This is not a medical device, and it is not a treatment. An alternative communication tool is
chosen and set up with a speech and language therapist, who knows the child and can say
whether a picture grid suits them, and which pictures.

This app was written for one child, from the needs one family described. It is published
because it may help elsewhere, not because it would suit everyone.

There is no guaranteed support, no promised roadmap, and no commitment to reply. Development
follows one family's needs and nothing else. Plenty of assistive-tech projects die of that
weight rather than of a lack of interest, so it is better said plainly than quietly hoped for.
Issues stay open, contributions are welcome, and the licence lets you take the project over if
I stop.
