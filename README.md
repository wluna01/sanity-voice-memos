# Voice memos to Sanity

Paste a voice memo transcript into the studio and choose Read transcript. It lists what it understood for you to check. Create entries then drafts the entries from that list.

- `studio/`: the Sanity Studio. Types and the review list are in `studio/plugins/lifeLog`.
- `functions/process-transcript/`: the Sanity Function that reads a transcript and writes draft entries.
  It also fills in release dates, makers, lengths and places: first the AI, then Open Library, TVmaze and Wikidata for what is still empty. Books and shows get a cover from Open Library and TVmaze.
- `sanity.blueprint.ts`: how that function is deployed.

## Run the studio

    cd studio
    npm install
    npm run categories   # first time only: loads the starting categories
    npm run dev

## Deploy the function

From this folder, the first time:

    npm install
    npx sanity@latest blueprints init . --project-id dkayagnk --stack-name production

Then, and after every change to the function:

    npx sanity@latest blueprints deploy

To see what it did: `npx sanity@latest functions logs process-transcript`

## Test

    npm test
    npm run typecheck   # needs `npm install` in studio/ as well
