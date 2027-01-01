import { useEffect, useRef, useState } from 'react'
import { AppBar, MessageBox, TextBox, ph, useNavigation } from 'metroweb'
import { contactsStore, displayName } from '../../data/contacts'
import { mailStore, storeLetter, updateMail, type Mail } from '../../data/mail'
import { newId, useStore } from '../../data/persist'
import { useTap } from '../people/useTap'
import { MailPicker } from './MailPicker'

function initialLetter(draft?: string, reply?: string): Mail {
  const original = mailStore.get().find((m) => m.id === (draft ?? reply))
  if (draft && original) return original
  const subject = original?.subject ?? ''
  return {
    id: newId(),
    address: original?.address ?? '',
    sender: '',
    subject: original && !/^re:/i.test(subject) ? 'Re: ' + subject : subject,
    body: '',
    time: Date.now(),
    unread: false,
  }
}

export function Compose({ draft, reply }: { draft?: string; reply?: string }) {
  const { back, registerBackHandler } = useNavigation()
  const contacts = useStore(contactsStore)
  const [initial] = useState(() => initialLetter(draft, reply))
  const [letter, setLetter] = useState(initial)
  const [picking, setPicking] = useState(false)
  const [prompt, setPrompt] = useState(false)
  const choose = useTap<HTMLButtonElement>(() => setPicking(true))
  const pending = useRef<Mail | null>(null)

  function changed(value: Mail) {
    return value.address !== initial.address || value.subject !== initial.subject || value.body !== initial.body
  }

  function edit(field: 'address' | 'subject' | 'body', value: string) {
    const next = { ...letter, [field]: value }
    pending.current = changed(next) ? next : null
    setLetter(next)
  }

  useEffect(() => registerBackHandler(() => {
    if (!pending.current) return false
    setPrompt(true)
    return true
  }), [registerBackHandler])

  // Start unmounts the stack without Back. Reload can skip React cleanup.
  useEffect(() => {
    const recover = () => {
      if (pending.current) storeLetter(pending.current, 'drafts')
    }
    window.addEventListener('pagehide', recover)
    return () => {
      window.removeEventListener('pagehide', recover)
      recover()
    }
  }, [])

  function finish(action: 'drafts' | 'sent' | 'discard' | 'delete') {
    pending.current = null
    if (action === 'delete') updateMail(letter.id, { deleted: true })
    if (action === 'drafts' || action === 'sent') {
      storeLetter({ ...letter, address: letter.address.trim() }, action)
    }
    back()
  }

  const valid = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(letter.address.trim())
  return (
    <div className="app-page">
      <div className="mail-compose">
        <div className="mail-caption" data-feather>{reply ? 'reply' : draft ? 'draft' : 'new message'}</div>
        <div className="mail-to" data-feather>
          <TextBox header="to" type="email" value={letter.address} onChange={(value) => edit('address', value)} />
          <button type="button" aria-label="choose a contact" {...choose}>
            <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden>
              <circle className="appbar-ring" cx="24" cy="24" r="21.5" />
              {ph('plus')}
            </svg>
          </button>
        </div>
        <div data-feather>
          <TextBox header="subject" value={letter.subject} onChange={(value) => edit('subject', value)} />
          <TextBox multiline header="message" rows={6} value={letter.body} onChange={(value) => edit('body', value)} />
        </div>
      </div>
      <div className="mail-notice" data-feather role="status">
        {letter.address.trim() && !valid && <div>Enter one email address.</div>}
        Send saves a copy in sent on this device. No email is delivered.
      </div>
      <AppBar buttons={[
        { icon: 'send', label: 'send', disabled: !valid || !letter.body.trim(), onTap: () => finish('sent') },
        { icon: 'save', label: 'save', disabled: !changed(letter), onTap: () => finish('drafts') },
        ...(draft ? [{ icon: 'delete', label: 'delete', onTap: () => finish('delete') }] : []),
      ]} />
      {picking && <MailPicker title="choose a contact" dismiss={() => setPicking(false)}
        choices={contacts.filter((c) => c.email).map((c) => ({
          id: c.id, label: displayName(c), detail: c.email!, select: () => edit('address', c.email!),
        }))} />}
      {prompt && <MessageBox caption="Save draft?"
        message={<span className="mail-prompt">Save your changes to drafts?</span>}
        buttons={[
          { label: 'save', onTap: () => finish('drafts') },
          { label: 'discard', onTap: () => finish('discard') },
          { label: 'cancel' },
        ]}
        onDismissed={() => setPrompt(false)} />}
    </div>
  )
}
