# Undersong

Seven nights at a listening station in the far north, in the winter it is being closed. Something below is singing. It sings in sentences, and you can learn to sing back.

**[Play it in your browser](https://zodly.github.io/undersong/)**. Headphones help. Best on a computer; tested in desktop Chrome.

![The station at night, in snow](docs/images/title.jpg)

A pen draws every word on chart paper as the exact shape of its sound. Tear shapes off, write down what you think they mean, and answer. The game never says whether you are right; what happens next usually does. It is meant to take 60 to 90 minutes, saves as you go, and has nine endings.

![The desk, with the recorder, notebook and keyer](docs/images/desk.jpg)

## Play offline

Download [`dist/undersong.html`](dist/undersong.html) and open it. It is one file and needs no connection.

## Spoilers

`docs/DESIGN.md`, `docs/GROUNDING.md`, `src/core/` and `test/` give away every word and the whole story. Play first.

## Build and test

Plain JavaScript, with no runtime dependencies. Pictures and sound are made in code.

```
npm install
npm run build   # writes dist/undersong.html
npm test
```

## Credits

Made with [Claude Code](https://claude.com/claude-code). Fonts: Vollkorn, Courier Prime and Kalam, under the SIL Open Font License (texts in `src/ui/fonts`).
