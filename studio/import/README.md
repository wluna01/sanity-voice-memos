# Importing the old studio

Copies everything published in the old studio into this one, once. The old project is only read.

This repository is public, so the export, the converted file and `cleanup.json` all stay in
`import/private`, which git ignores. `cleanup.json` holds the decisions about particular documents,
such as which duplicates to merge. Replace `OLD_PROJECT_ID` below with the old project's ID.

Run everything from `studio/`, signed in (`npx sanity login`) with an account that can open both
projects.

## 1. Export and convert

Nothing is sent to Sanity in this step.

```sh
mkdir -p import/private/old
mv ~/Downloads/cleanup.json import/private/
npx sanity datasets export production import/private/old.tar.gz --project OLD_PROJECT_ID
tar -xzf import/private/old.tar.gz -C import/private/old --strip-components=1
node import/convert.mjs import/private/old import/private/cleanup.json
```

It prints how many documents of each type it made, and any old drafts it left out. It stops without
writing anything if an activity has no category or a link would be broken.

## 2. Trial, in a separate dataset

```sh
npx sanity datasets create import-test --visibility public
npx sanity datasets import startingCategories.ndjson --dataset import-test
npx sanity datasets import import/private/old/converted.ndjson --dataset import-test
npx sanity documents validate --dataset import-test
SANITY_STUDIO_DATASET=import-test npm run dev
```

The last command opens the studio on the trial data. Stop it with Ctrl+C.

If something is wrong, delete the trial with `npx sanity datasets delete import-test` and start this
step again. Check the name before confirming, because deleting a dataset can't be undone.

## 3. The real import

The first lines make a backup of what is already in the new project, and compare it with the old data
so that nothing is added twice. Drafts are included.

```sh
mkdir -p import/private/current
npx sanity datasets export production import/private/before-import.tar.gz
tar -xzf import/private/before-import.tar.gz -C import/private/current --strip-components=1
node import/match.mjs import/private/old import/private/current
```

It lists activities, people, creators, places and categories that are already there. Imported entries
will point to those, and nothing in them is overwritten or deleted. For each uncertain one, say what
it is in `import/private/old/decisions.json`, then run the last line again:

```json
{"<old ID>": "<existing ID>", "<another old ID>": "separate"}
```

Then import, and fill any empty fields of the documents that were already there:

```sh
npx sanity datasets import import/private/old/to-import.ndjson --dataset production
npx sanity exec import/fill.ts --with-user-token -- production import/private/old
npx sanity documents validate --dataset production
```

The import refuses to overwrite a document that already exists. If it stops partway, don't edit
anything in the studio, and run the import line again with `--replace` added.

To rehearse this step, put a copy of the real dataset in `import-test` first, and use `import-test`
in place of `production` in the import and fill lines.
