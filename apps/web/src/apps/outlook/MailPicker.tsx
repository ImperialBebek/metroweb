import { FullScreenPopup, usePopupClose } from 'metroweb'
import { useTap } from '../people/useTap'

interface Choice {
  id: string
  label: string
  detail: string
  select: () => void
}

function Option({ choice }: { choice: Choice }) {
  const close = usePopupClose()
  const tap = useTap<HTMLButtonElement>(() => {
    choice.select()
    close()
  })
  return (
    <button type="button" className="mail-option" {...tap}>
      {choice.label}
      <span>{choice.detail}</span>
    </button>
  )
}

export function MailPicker({ title, choices, dismiss }: {
  title: string
  choices: Choice[]
  dismiss: () => void
}) {
  return (
    <FullScreenPopup label={title} onClosed={dismiss}>
      <div className="mail-picker">
        <div className="mail-caption">{title}</div>
        {choices.map((choice) => <Option key={choice.id} choice={choice} />)}
        {!choices.length && <p>No contacts with email addresses.</p>}
      </div>
    </FullScreenPopup>
  )
}
