import {Card, Stack, Text} from '@sanity/ui'
import type {ArrayOfPrimitivesInputProps} from 'sanity'

/** A list of short notes to read, without the handles and buttons of an editable list. */
export const Notes = ({value}: ArrayOfPrimitivesInputProps) => (
  <Card tone="caution" border radius={2} padding={3}>
    <Stack gap={3}>
      {(value ?? []).map(String).map((note) => (
        <Text key={note} size={1}>
          {note}
        </Text>
      ))}
    </Stack>
  </Card>
)
