import type {BlockDecoratorProps} from 'sanity'

export function QuoteDecorator(props: BlockDecoratorProps) {
  return (
    <span style={{borderBottom: '2px solid currentColor', fontStyle: 'italic'}}>
      “{props.children}”
    </span>
  )
}
