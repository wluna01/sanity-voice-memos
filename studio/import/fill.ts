/**
 * Fills gaps in documents that were already in the studio before the import, from the old data.
 * A field that has anything in it is never changed.
 *
 *     npx sanity exec import/fill.ts --with-user-token -- <dataset> <old export folder>
 */
import {createReadStream, readFileSync} from 'node:fs'
import {join} from 'node:path'

import {getCliClient} from 'sanity/cli'

import {missingFields} from './missingFields.mjs'

interface Fill {
  id: string
  name: string
  fields: Record<string, unknown>
}

async function fillGaps() {
  const [dataset, folder] = process.argv.slice(-2)
  const fills: Fill[] = JSON.parse(readFileSync(join(folder, 'fill.json'), 'utf8'))
  const client = getCliClient({apiVersion: '2025-02-19'}).withConfig({dataset})
  console.log(`Filling gaps in ${dataset}`)

  for (const {id, name, fields} of fills) {
    const versions = await client.fetch<{_id: string; _rev: string}[]>(
      '*[_id in [$id, "drafts." + $id]]',
      {id},
      {perspective: 'raw'},
    )
    for (const document of versions) {
      const missing = missingFields(document, fields)
      const cover = missing.cover as {_sanityAsset?: string} | undefined
      if (cover?._sanityAsset) {
        const file = join(folder, cover._sanityAsset.replace(/^image@file:\/\/\.\//, ''))
        const asset = await client.assets.upload('image', createReadStream(file))
        missing.cover = {_type: 'image', asset: {_type: 'reference', _ref: asset._id}}
      }
      if (!Object.keys(missing).length) continue
      // Fails, rather than overwrites, if the document was edited in the meantime.
      await client.patch(document._id).ifRevisionId(document._rev).set(missing).commit()
      console.log(`  ${name} (${document._id}): ${Object.keys(missing).join(', ')}`)
    }
  }
}

fillGaps().catch((error: Error) => {
  console.error(`\n${error.message}`)
  process.exitCode = 1
})
