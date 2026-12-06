# Blind-sample checks (GCLI-174; DEC-303 (a36) item 4, (a104))

Two independent reviewer units labelled a seeded 20% sample of each repository's drawn
sites, given only their own enumeration and the check conventions — never the worker's
labels and never any analyzer output. Their complete results are `check-a.md` and
`check-b.md`, committed verbatim.

## Sample

- Drawn sites (draw seed `gcli143-blind-draw-1`, stopping at the 62nd true site per repo):
  attrs 1–69, pydantic 1–100, luigi 1–87.
- Check seeds: `gcli143-blind-check-a-1` (unit A), `gcli143-blind-check-b-1` (unit B).
- Sampling rule (DEC-303 (a104)): within a repository take the drawn sites 1..stop, order
  by `sha256(checkSeed + file + ":" + line + ":" + column)` ascending, take the first
  `ceil(0.20 * drawn)`.
- Samples: attrs 14 per unit, pydantic 20 per unit, luigi 18 per unit.

## Agreement (recomputed by the worker from the units' tables against the frozen labels)

Agreement is **true-or-not** per sampled site. The worker re-checked that each unit's
answered drawIndex set equals its sample file's set, then compared every verdict with the
frozen label at that drawIndex.

| repository | unit A | unit B |
|---|---|---|
| attrs | 14/14 | 14/14 |
| pydantic | 20/20 | 20/20 |
| luigi | 18/18 | 18/18 |

Every figure is 100%; there are zero disagreements and no (a3) resolutions were needed.
The 90% gate (attrs allows 1 disagreement in 14, pydantic 2 in 20, luigi 1 in 18, per unit)
is passed in every repository, both units.

## Frozen labels

Labels were frozen before either unit was spawned, by sha256 recorded on GCLI-174:

- `attrs-labels.json`    sha256 `fb3d7552a63b2a2d249f6168d07e53e5de197d7aab14de46b29f3f4525ebb3eb`
- `pydantic-labels.json` sha256 `7bf5f6c34cd224414cb630df800192f3bc5e98e14d77e4cf5d244384d8660d4b`
- `luigi-labels.json`    sha256 `94839f75bbadad8342e93118fedc63045fb1c3051018dc5eeb54188e2d8e66c9`

The committed files are byte-identical to those frozen bytes.

## Close calls recorded by the units

- **attrs 55** (`_lazy_is_generator.is_gen`): true in both units and in the worker's label;
  no category code fits a closure returned through a tuple (A used N, B used K).
- **luigi 23** (`DbTaskHistory.find_task_by_task_id`): true in unit B and in the frozen
  label; unit A did not sample it. The receiver is value-dependent but the name is defined
  only once in the package, so it is not excluded under the conventions.
