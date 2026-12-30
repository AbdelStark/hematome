# hematome branding kit

![Let it run. Keep it under the skin.](social/card.png)

A capability-safe, deterministic WebAssembly sandbox written in Blood, checked against an executable Lean 4 model. This folder holds its visual identity: guidelines (this file), [instructions for coding agents](AGENTS.md), [prompts](PROMPTS.md) and the assets.

## The idea: contained damage

A hematoma is blood that has left its vessel but is still held by the body. That is a sandboxed guest: it can press against the wall, and the wall stays closed. A bruise also changes colour as it ages, which gives a natural scale for fuel being used up.

## The family

hematome is one of five sibling projects: sanguine, bloodline, bloodtorch, hemoterm and hematome. The Blood language owns the red drop, so the siblings are the laboratory: each shows something you learn from blood once it has been drawn. They share five rules.

1. **No drops.** No drips, splatter, fangs, hearts, needles or gore either. The drop means the language. It appears only as the official Blood logo, unmodified, in a "written in Blood" credit.
2. **Red is what is live.** One red thing per composition. Never use red for decoration, backgrounds or body text.
3. **Structure wears the tube colour.** Laboratories colour-code tube caps by what is inside. Each project has one, and it colours everything that is neither red nor neutral.
4. **The picture must be true.** Every shape comes from the real mechanism. If a drawing would suit a sibling just as well, reject it.
5. **Say the limits at the same volume.** No "unbreakable", no "provably safe".

## Logo

A closed lavender ring, the skin. Inside, three nested discs crowd towards the lower right without touching the ring. The innermost, in red, is the running guest.

| File | Use |
|---|---|
| [mark-dark.svg](logo/mark-dark.svg), [mark-light.svg](logo/mark-light.svg) | The mark on ink and on paper |
| [mark-mono.svg](logo/mark-mono.svg) | One colour, taken from `currentColor` |
| [lockup-dark.svg](logo/lockup-dark.svg), [lockup-light.svg](logo/lockup-light.svg), [lockup-mono.svg](logo/lockup-mono.svg) | Mark and name; the name is stored as paths |

- `dark` files go on dark backgrounds and `light` files on light ones.
- Keep clear space of a quarter of the mark's height on every side.
- Use the full mark from 24 px up. Below that, use the [favicon](icons/favicon.svg): the ring and the red disc only.
- Do not recolour, rotate, outline, add effects, or change the number of elements.
- The name is always lowercase, also at the start of a sentence.

## Colour

| Role | On ink | On paper | Contrast on ink / paper |
|---|---|---|---|
| Ground | `#090909` (ink) | `#F3EEE6` (paper) | |
| Text | `#F3EEE6` | `#090909` | 17.2 / 17.2 |
| Structure: edta lavender | `#A98BE0` | `#6A45AE` | 7.1 / 5.9 |
| Live red | `#EC2239` | `#C20F25` | 4.6 / 5.4 |

The lavender laboratory tube is used for whole-blood tests, and it is the colour of a bruise. The default ground is **ink**. Every text pair passes WCAG AA (4.5). Colour is never the only signal: the live element also differs in position, shape or fill.

The bruise scale, from fresh to old, is `#A98BE0`, `#7A4DB0`, `#4B2F7E`, `#5C7F5A`, `#B9A23C`. Use it for fuel and for large drawings, not for text.

[tokens.css](tokens.css) and [tokens.json](tokens.json) hold these values.

## Type

- **Archivo** for the name and headlines: weight 700, width 112%, tracking -2%.
- **JetBrains Mono** for labels, captions, code and numbers.

Both are in `fonts/` (Latin subset) under the SIL Open Font License; keep the licence files next to them.

## Art direction

The one kit with a full colour range, because a bruise has one. Flat contour bands like a relief map, large and cropped. Beautiful first, uncomfortable second.

**Avoid:** cages, prison bars, shields, biohazard signs, photographs of injuries. Also avoid the red cross, red crescent and red crystal, which are protected emblems, and glossy 3D red cells.

[hero.png](art/hero.png) is the main drawing without text, at 2560 x 1280, with [its SVG source](art/hero.svg). [card.png](social/card.png) is the 1280 x 640 social card.

## Voice

Short declarative sentences. Name the mechanism, then the limit. At most one blood pun per page, never explained.

> Let it run. Keep it under the skin.

- Nothing leaves unless you granted it.
- Try to escape. (demo page only)

**Limit to state:** hematome is not a security boundary: do not use it to isolate hostile code. Any page or image that uses the tagline or the escape line says so too.

These lines describe what version 0.1 is meant to do. Before publishing one, check it against the current state of the project.

## Motion and sound

- **Motion:** the red disc pushes towards the ring and springs back. The ring never moves. One movement, under 600 ms, only the red element, off under `prefers-reduced-motion`. See [mark-dark.svg](motion/mark-dark.svg) and [mark-light.svg](motion/mark-light.svg).
- **Sound:** a low, muffled thud, as if heard through a wall. [cue.wav](sound/cue.wav) is mono, 48 kHz and under a second. Play it only after a click.

## Specimen label

The shared signature for site footers and release images: a thin ruled box in JetBrains Mono, like the label on a tube. Every field is a real value from the build.

```
SPECIMEN   hematome <version>
DRAWN      <commit>   <date>
TOOLCHAIN  blood <version>
STATUS     <status from the README>
```
