import {Button, Card, Flex, Stack, Text} from '@sanity/ui'
import {type SanityDocument, type StringInputProps, useFormValue} from 'sanity'
import {shortDate} from './shortDate'
import {useMarkReady} from './useMarkReady'

/** Offers the date said in the memo when it is not the recording date that was filled in. */
export function StatedDate({value}: StringInputProps) {
  const document = useFormValue([]) as SanityDocument
  const {send, busy} = useMarkReady(document)
  const recordedOn = document.recordedOn as string | undefined
  if (!value) return null

  return (
    <Card tone="caution" border radius={2} padding={3}>
      <Stack gap={3}>
        <Text size={1}>
          You say it is {shortDate(value)} in the memo
          {recordedOn && `, but the dates below are worked out from ${shortDate(recordedOn)}`}.
        </Text>
        <Flex>
          <Button
            fontSize={1}
            padding={2}
            mode="ghost"
            text={busy ? 'Saving…' : `Use ${shortDate(value)} and redo the list`}
            disabled={busy !== null}
            onClick={() => send('read', {recordedOn: value})}
          />
        </Flex>
      </Stack>
    </Card>
  )
}
