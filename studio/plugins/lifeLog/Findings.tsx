import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {CloseIcon} from '@sanity/icons/Close'
import {Button, Card, Flex, Stack, Text, TextArea} from '@sanity/ui'
import {useState} from 'react'
import {type ArrayOfObjectsInputProps, set, unset, useFormValue} from 'sanity'

interface Finding {
  _key: string
  kind?: string
  text?: string
  detail?: string
  verdict?: string
  correction?: string
}

const GROUPS = [
  {kind: 'work', title: 'What you did or mentioned'},
  {kind: 'person', title: 'People'},
  {kind: 'place', title: 'Places'},
  {kind: 'assumption', title: 'Transcription assumptions'},
]

/** What the AI understood, as a checklist. A tick hides an item, an X asks what you meant. */
export function Findings({value, onChange, readOnly}: ArrayOfObjectsInputProps) {
  const status = useFormValue(['status'])
  const [showAll, setShowAll] = useState(false)
  const findings = (value ?? []) as unknown as Finding[]
  const accepted = findings.filter(({verdict}) => verdict === 'right').length
  const disabled = !!readOnly || (status !== 'check' && status !== 'error')

  const judge = ({_key, verdict}: Finding, next: string) => {
    const path = [{_key}, 'verdict']
    onChange(verdict === next ? unset(path) : set(next, path))
  }

  return (
    <Stack gap={4}>
      {GROUPS.map(({kind, title}) => {
        const shown = findings.filter(
          (each) => each.kind === kind && (showAll || each.verdict !== 'right'),
        )
        return shown.length ? (
          <Stack key={kind} gap={2}>
            <Text size={1} weight="medium">
              {title}
            </Text>
            {shown.map((each) => (
              <Item key={each._key} finding={each} disabled={disabled} judge={judge}>
                <TextArea
                  rows={2}
                  value={each.correction ?? ''}
                  disabled={disabled}
                  aria-label={`What you meant, instead of: ${each.text}`}
                  placeholder={
                    kind === 'assumption'
                      ? 'What did you mean?'
                      : 'What did you mean? Leave empty to leave it out.'
                  }
                  onChange={(event) => {
                    const typed = event.currentTarget.value
                    const path = [{_key: each._key}, 'correction']
                    onChange(typed ? set(typed, path) : unset(path))
                  }}
                />
              </Item>
            ))}
          </Stack>
        ) : null
      })}
      {accepted > 0 && (
        <Flex>
          <Button
            mode="bleed"
            fontSize={1}
            padding={2}
            text={showAll ? 'Hide what you ticked' : `Show the ${accepted} you ticked`}
            onClick={() => setShowAll(!showAll)}
          />
        </Flex>
      )}
    </Stack>
  )
}

function Item(props: {
  finding: Finding
  disabled: boolean
  judge: (finding: Finding, verdict: string) => void
  children: React.ReactNode
}) {
  const {finding, disabled, judge, children} = props
  const {text, detail, verdict} = finding
  const wrong = verdict === 'wrong'
  return (
    <Card border radius={2} padding={2} tone={wrong ? 'caution' : 'default'}>
      <Stack gap={2}>
        <Flex align="center" gap={1}>
          <Stack gap={2} flex={1} padding={1}>
            <Text size={1}>{text}</Text>
            {detail && (
              <Text size={0} muted>
                {detail}
              </Text>
            )}
          </Stack>
          <Button
            icon={CheckmarkIcon}
            mode="bleed"
            tone="positive"
            padding={2}
            selected={verdict === 'right'}
            disabled={disabled}
            aria-label={`Right: ${text}`}
            title="Right"
            onClick={() => judge(finding, 'right')}
          />
          <Button
            icon={CloseIcon}
            mode="bleed"
            tone="critical"
            padding={2}
            selected={wrong}
            disabled={disabled}
            aria-label={`Wrong: ${text}`}
            title="Wrong"
            onClick={() => judge(finding, 'wrong')}
          />
        </Flex>
        {wrong && children}
      </Stack>
    </Card>
  )
}
