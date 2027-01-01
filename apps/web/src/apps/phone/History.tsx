import { useEffect, useState } from 'react'
import { AppBar, MessageBox, Paragraph, Pivot, formatShortDate, formatTimeOfDay, ph, TextBox, useNavigation } from 'metroweb'
import { callsStore, clearCalls, markMissedSeen, missedCallCount, type Call } from '../../data/calls'
import { contactForNumber, contactsStore, digits, type Contact } from '../../data/contacts'
import { persistentStore, useStore } from '../../data/persist'
import { ContactList, ContactRow } from '../people/ContactList'
import { PEOPLE_GLYPHS } from '../people/glyphs'
import { useTap } from '../people/useTap'
import { nameOf, numberKind, route } from '../people/util'
import { voicemailStore } from './voicemail'
import '../people/people.css'
import './phone.css'

const speedDialStore = persistentStore<string[]>('speed-dial', () => [])

interface Entry {
  call: Call
  count: number
}

// Back-to-back calls with the same number and outcome on the same day show as one row with a count.
function collapse(calls: Call[]): Entry[] {
  const entries: Entry[] = []
  for (const call of [...calls].sort((a, b) => b.time - a.time)) {
    const last = entries[entries.length - 1]
    if (
      last &&
      last.call.kind === call.kind &&
      digits(last.call.number) === digits(call.number) &&
      new Date(last.call.time).toDateString() === new Date(call.time).toDateString()
    ) {
      last.count++
    } else {
      entries.push({ call, count: 1 })
    }
  }
  return entries
}

const DIRECTION_NAMES: Record<Call['kind'], string> = { incoming: 'Incoming', outgoing: 'Outgoing', missed: 'Missed' }

// Estimated from the 8.1 WVGA history row. Older calls need a date to disambiguate weeks.
function callTime(time: number) {
  const date = new Date(time)
  const cutoff = new Date()
  cutoff.setHours(0, 0, 0, 0)
  cutoff.setDate(cutoff.getDate() - 6)
  const day = date < cutoff ? formatShortDate(date) : date.toLocaleDateString('en-US', { weekday: 'short' })
  const clock = formatTimeOfDay(date.getHours(), date.getMinutes()).replace(/ ([AP])M$/, (_, period: string) => period.toLowerCase())
  return day + ' ' + clock
}

function HistoryRow({ entry, contacts }: { entry: Entry; contacts: Contact[] }) {
  const { navigate } = useNavigation()
  const { call, count } = entry
  const contact = contactForNumber(contacts, call.number)
  const title = contact ? nameOf(contact) : call.number
  const kind = numberKind(contact, call.number)
  const detail = [DIRECTION_NAMES[call.kind], kind === 'mobile' ? 'Mobile' : kind === 'work' ? 'Work' : '', callTime(call.time)]
    .filter(Boolean)
    .join(', ')
  const main = useTap<HTMLButtonElement>(() => navigate(route('call', call.number)))
  const more = useTap<HTMLButtonElement>(() =>
    navigate(contact ? route('contact', contact.id) : route('new', call.number)),
  )
  return (
    <div className="phone-row" data-feather data-missed={call.kind === 'missed' || undefined}>
      <button type="button" className="phone-row-main" {...main}>
        <span className="phone-row-title">
          {title}
          {count > 1 && <span className="phone-row-count"> ({count})</span>}
        </span>
        <span className="phone-row-detail">{detail}</span>
      </button>
      <button
        type="button"
        className="phone-row-more"
        {...more}
        aria-label={contact ? `View ${nameOf(contact)}` : `Save ${call.number}`}
      >
        <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden>
          <circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" strokeWidth="3" />
          {contact ? PEOPLE_GLYPHS.person : PEOPLE_GLYPHS.addPerson}
        </svg>
      </button>
    </div>
  )
}

export function HistoryPage() {
  const calls = useStore(callsStore)
  const contacts = useStore(contactsStore)
  const { navigate } = useNavigation()
  const [tab, setTab] = useState(0)
  const voicemail = useStore(voicemailStore)
  const [confirming, setConfirming] = useState(false)
  // Opening the history is what clears the missed-call count on the Phone tile.
  const unseen = missedCallCount(calls) > 0
  useEffect(() => {
    if (unseen) markMissedSeen()
  }, [unseen])
  const entries = collapse(calls)
  const saved = useStore(speedDialStore)
  const shortcuts = saved.flatMap((id) => contacts.filter((c) => c.id === id && (c.mobile || c.work)))
  const history = entries.length ? (
    <div className="phone-history">
      {entries.map((entry) => (
        <HistoryRow key={entry.call.id} entry={entry} contacts={contacts} />
      ))}
    </div>
  ) : (
    <Paragraph subtle>No calls yet. Tap keypad to make one.</Paragraph>
  )
  const speedDial = shortcuts.length ? (
    shortcuts.map((contact) => (
      <ContactRow
        key={contact.id}
        contact={contact}
        detail={contact.mobile || contact.work}
        onTap={() => navigate(route('call', contact.mobile || contact.work))}
      />
    ))
  ) : (
    <Paragraph subtle>Tap add to put a contact on speed dial.</Paragraph>
  )
  return (
    <div className="app-page phone-page phone-hub">
      <Pivot
        // metro-ignore lowercase: the 8.1 emulator displays the carrier name in mixed case.
        title="Fake GSM Network"
        selected={tab}
        onSelectedChange={setTab}
        items={[
          { key: 'history', header: 'history', content: history },
          { key: 'speed', header: 'speed dial', content: speedDial },
        ]}
      />
      <AppBar
        buttons={tab === 1 ? [
          { icon: 'add', label: 'add', onTap: () => navigate('speed-add') },
          { icon: 'delete', label: 'remove', disabled: !shortcuts.length, onTap: () => navigate('speed-remove') },
        ] : [
          {
            icon: ph('voicemail', 30),
            label: 'voicemail',
            disabled: !digits(voicemail),
            onTap: () => navigate(route('call', voicemail)),
          },
          { icon: 'keypad', label: 'keypad', onTap: () => navigate('keypad', { sheet: true }) },
          { icon: PEOPLE_GLYPHS.person, label: 'people', onTap: () => navigate('pick') },
          { icon: 'search', label: 'search', onTap: () => navigate('search') },
        ]}
        menu={[
          ...(tab === 0 ? [{ label: 'delete all', onTap: () => setConfirming(true), disabled: calls.length === 0 }] : []),
          { label: 'call settings', onTap: () => navigate('settings') },
        ]}
      />
      {confirming && (
        <MessageBox
          caption="Delete call history"
          message="Are you sure you want to delete the entire call history list?"
          buttons={[{ label: 'delete', onTap: clearCalls }, { label: 'cancel' }]}
          onDismissed={() => setConfirming(false)}
        />
      )}
    </div>
  )
}

export function PhoneSearchPage() {
  const calls = useStore(callsStore)
  const contacts = useStore(contactsStore)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const d = digits(q)
  const entries = q
    ? collapse(calls).filter(({ call }) => {
        const contact = contactForNumber(contacts, call.number)
        return (contact && nameOf(contact).toLowerCase().includes(q)) || (d && digits(call.number).includes(d))
      })
    : []
  return (
    <div className="app-page phone-page">
      <div className="people-small-title">phone</div>
      <div className="people-search-box">
        <TextBox type="search" aria-label="Search history" autoFocus value={query} onChange={setQuery} />
      </div>
      <div className="people-scroll">
        <div className="phone-history">
          {entries.map((entry) => (
            <HistoryRow key={entry.call.id} entry={entry} contacts={contacts} />
          ))}
        </div>
        {!q && <p className="people-empty">Search your call history by name or number.</p>}
        {q && entries.length === 0 && <p className="people-empty">No results.</p>}
      </div>
    </div>
  )
}

export function PickPage({ mode = 'view' }: { mode?: 'view' | 'add' | 'remove' }) {
  const contacts = useStore(contactsStore)
  const saved = useStore(speedDialStore)
  const { navigate, back } = useNavigation()
  const choices = mode === 'view' ? contacts : contacts.filter(
    (c) => (c.mobile || c.work) && saved.includes(c.id) === (mode === 'remove'),
  )
  function pick(contact: Contact) {
    if (mode === 'view') return navigate(route('contact', contact.id))
    speedDialStore.set((ids) => mode === 'add' ? [...ids, contact.id] : ids.filter((id) => id !== contact.id))
    back()
  }
  return (
    <div className="app-page phone-page">
      <div className="people-small-title">
        {mode === 'view' ? 'choose a contact' : mode === 'add' ? 'add to speed dial' : 'remove from speed dial'}
      </div>
      <div className="people-scroll">
        {choices.length ? <ContactList contacts={choices} onPick={pick} /> : <Paragraph subtle>No contacts available.</Paragraph>}
      </div>
    </div>
  )
}
