import {CheckmarkIcon} from '@sanity/icons/Checkmark'
import {CloseIcon} from '@sanity/icons/Close'
import {EditIcon} from '@sanity/icons/Edit'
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

const CHOICES = [
  {verdict: 'right', tone: 'positive', icon: CheckmarkIcon, title: 'Right'},
  {verdict: 'fix', tone: 'caution', icon: EditIcon, title: 'Change something'},
  {verdict: 'wrong', tone: 'critical', icon: CloseIcon, title: 'Leave it out'},
] as const

/** What the AI understood, as a checklist. Every item stays listed, in the color of your answer. */
export function Findings({value, onChange, readOnly}: ArrayOfObjectsInputProps) {
  const status = useFormValue(['status'])
  const findings = (value ?? []) as unknown as Finding[]
  const disabled = !!readOnly || (status !== 'check' && status !== 'error')

  const write = (key: string, field: 'verdict' | 'correction', next: string | undefined) => {
    const path = [{_key: key}, field]
    onChange(next ? set(next, path) : unset(path))
  }

  return (
    <Stack gap={4}>
      {GROUPS.map(({kind, title}) => {
        const shown = findings.filter((each) => each.kind === kind)
        return shown.length ? (
          <Stack key={kind} gap={2}>
            <Text size={1} weight="medium">
              {title}
            </Text>
            {shown.map((each) => (
              <Item key={each._key} finding={each} disabled={disabled} write={write} />
            ))}
          </Stack>
        ) : null
      })}
    </Stack>
  )
}

function Item(props: {
  finding: Finding
  disabled: boolean
  write: (key: string, field: 'verdict' | 'correction', next: string | undefined) => void
}) {
  const {finding, disabled, write} = props
  const {_key, text, detail, verdict, correction} = finding
  // Only a click puts the cursor in the box, not opening the page.
  const [clicked, setClicked] = useState(false)
  const chosen = CHOICES.find((choice) => choice.verdict === verdict)
  return (
    <Card border radius={2} padding={2} tone={chosen?.tone ?? 'default'}>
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
          {CHOICES.map((choice) => (
            <Button
              key={choice.verdict}
              icon={choice.icon}
              mode="bleed"
              tone={choice.tone}
              padding={2}
              selected={choice === chosen}
              aria-pressed={choice === chosen}
              disabled={disabled}
              aria-label={`${choice.title}: ${text}`}
              title={choice.title}
              onClick={() => {
                setClicked(true)
                write(_key, 'verdict', choice === chosen ? undefined : choice.verdict)
              }}
            />
          ))}
        </Flex>
        {verdict === 'fix' && (
          <TextArea
            rows={2}
            autoFocus={clicked}
            value={correction ?? ''}
            disabled={disabled}
            aria-label={`What should change about: ${text}`}
            placeholder="What should change? Left empty, it counts as right."
            onChange={(event) => write(_key, 'correction', event.currentTarget.value)}
          />
        )}
      </Stack>
    </Card>
  )
}
