# Escapes

Attacks on the design. [RFC-0015](../docs/rfcs/RFC-0015-escape-suite-and-refusal-tests.md) has the list of cases.

## Refusal cases

`refusals/` holds misuse of the API that the compiler must refuse. Run the cases with `blood` on the `PATH`:

```sh
node --test escapes/refusals.test.mjs
```

Each case is a directory with three files:

| File | Contents |
|---|---|
| `misuse.blood` | The misuse, in the namespace `hematome.refusal` |
| `ok.blood` | The same function without the misuse. It must compile |
| `expect` | The code of the diagnostic and its line in `misuse.blood` |

All cases use `refusals/package.blood`, which has no capabilities. The harness copies one source at a time into a temporary workspace with the packages `taint` and `cap`, and runs `blood --json check --all-errors`. A case passes only if the compiler refuses it with that code at that line and reports nothing else.

To add a case:

1. Write `ok.blood` first, and change as little as possible for `misuse.blood`. Only the misuse may explain the refusal.
2. Write the code and the line that you expect to `expect`, and run the harness.
3. Add the case to the table in RFC-0015.

If a new compiler renames a code or moves a line, check that the refusal still has the same reason before you change `expect`.
