# Migrate callers then delete legacy APIs

Apply when introducing a new internal API while old callers still exist. Migrate the callers and
delete the old API in the same wave, instead of preserving compatibility layers.

## The rule

When a new internal API replaces an old one, move every caller to the new one and delete the old one
in the same change. No shims, no adapters that keep the old signature alive, no parallel paths.

- Find every caller first, with a search that you show, not one you assume.
- Move them all. Where there are many, build the codemod (**Build the Lever**,
  `principles/build-the-lever.md`).
- Delete the old API, its types, its docs and its examples in the same change.
- Update tests to assert the new contract, and delete tests that only protect pre-refactor
  implementation details (**Test Behaviour, Not Implementation**,
  `principles/test-behavior-not-implementation.md`).

## When this applies

- No external users depend on backward compatibility.
- The project can absorb coordinated breaking changes.
- The new API is part of a simplification or refactor.

## The exception: stored data

Code can move in one wave; data already written cannot. A persisted format (a file on disk, a
database row, a saved document, a message another version of the app may read) changes only by an
additive, versioned migration. The reader accepts the old version and the new one, the writer
writes the new one, and the old reader is deleted only when no stored copy of the old format can
still reach it. A public API with outside users follows its own deprecation policy, which
`project.md` names.

## How to tell you skipped it

- A function named `foo` next to `fooV2` or `newFoo`.
- An adapter whose only caller is the old call site.
- A deprecation comment with no date and no tracking item.

Source: adapted from pstack skills/principle-migrate-callers-then-delete-legacy-apis, MIT, with jstack 1.0's rule on stored data; changed for jstack.
