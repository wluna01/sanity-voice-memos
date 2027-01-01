import {Card, Stack, Text} from '@sanity/ui'
import type {ArrayOfPrimitivesInputProps, StringInputProps} from 'sanity'

const Lines = ({lines}: {lines: string[]}) => (
  <Card tone="caution" border radius={2} padding={3}>
    <Stack gap={3}>
      {lines.map((note) => (
        <Text key={note} size={1}>
          {note}
        </Text>
      ))}
    </Stack>
  </Card>
)

/** A list of short notes to read, without the handles and buttons of an editable list. */
export const Notes = ({value}: ArrayOfPrimitivesInputProps) => (
  <Lines lines={(value ?? []).map(String)} />
)

/** A single note to read, in full, unlike in a text box. */
export const Note = ({value}: StringInputProps) => <Lines lines={value ? [value] : []} />
