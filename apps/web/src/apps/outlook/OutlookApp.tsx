import { useEffect, useRef, useState } from 'react'
import { AppBar, PageStack, Paragraph, PhIcon, Pivot, TextBox, formatShortDate, ph, useNavigation } from 'metroweb'
import { contactsStore, displayName, type Contact } from '../../data/contacts'
import { folderOf, folders, mailStore, setUnread, updateMail, type Folder, type Mail } from '../../data/mail'
import { useStore } from '../../data/persist'
import { listTime, timeOfDay } from '../messaging/format'
import { useTap } from '../people/useTap'
import type { AppProps } from '../types'
import { Compose } from './Compose'
import { MailPicker } from './MailPicker'
import './outlook.css'

function senderName(mail: Mail, contacts: Contact[]) {
  const contact = contacts.find((c) => c.email?.toLowerCase() === mail.address.toLowerCase())
  return (contact && displayName(contact)) || mail.sender || mail.address || '(no recipient)'
}

function MailRow({ mail, name, open }: { mail: Mail; name: string; open: () => void }) {
  const tap = useTap<HTMLButtonElement>(open)
  return (
    <button type="button" {...tap} className="mail-row" data-feather data-unread={mail.unread || undefined}>
      <span className="mail-name" data-continuum>{name}</span>
      <span className="mail-time">
        {mail.flagged && <span aria-label="flagged" role="img"><PhIcon name="flag" size={20} /></span>}
        {listTime(mail.time)}
      </span>
      <span className="mail-subject">{mail.subject || '(no subject)'}</span>
      <span className="mail-preview">{mail.body.split('\n')[0]}</span>
    </button>
  )
}

function Inbox({ search }: { search?: Folder }) {
  const mailbox = useStore(mailStore)
  const [folder, setFolder] = useState<Folder>(search ?? 'inbox')
  const [picking, setPicking] = useState(false)
  const [query, setQuery] = useState('')
  const messages = mailbox.filter((m) => folderOf(m) === folder)
  const contacts = useStore(contactsStore)
  const { navigate } = useNavigation()
  const inbox = useRef<HTMLDivElement>(null)
  const returnIndex = useRef<number | null>(null)

  // The pivot stays mounted. The original button can disappear from unread.
  useEffect(() => {
    const root = inbox.current!
    const host = root.closest('.page-host')!
    const observer = new MutationObserver(() => {
      if (host.getAttribute('data-active') !== 'true' || returnIndex.current === null) return
      const rows = root.querySelectorAll<HTMLButtonElement>('.pivot-item:not([inert]) .mail-row, .mail-results .mail-row')
      const target = rows[Math.min(returnIndex.current, rows.length - 1)] ??
        root.querySelector<HTMLElement>('[aria-selected="true"], .textbox')
      target?.focus({ preventScroll: true })
      returnIndex.current = null
    })
    observer.observe(host, { attributeFilter: ['data-active'] })
    return () => observer.disconnect()
  }, [])

  function list(items: Mail[], empty = 'No messages.') {
    if (!items.length) return <Paragraph subtle>{empty}</Paragraph>
    return items.map((mail, index) => (
      <MailRow key={mail.id} mail={mail} name={senderName(mail, contacts)} open={() => {
        returnIndex.current = index
        navigate(folder === 'drafts' ? 'draft:' + mail.id : mail.id)
      }} />
    ))
  }

  if (search) {
    const term = query.trim().toLowerCase()
    const results = messages.filter((m) => [senderName(m, contacts), m.address, m.subject, m.body]
      .some((value) => value.toLowerCase().includes(term)))
    return (
      <div className="app-page" ref={inbox}>
        <div className="mail-search" data-feather>
          <TextBox header={'search ' + folder} value={query} onChange={setQuery} autoFocus blurOnEnter />
        </div>
        <div className="mail-results">{list(results, 'No results.')}</div>
      </div>
    )
  }

  return (
    <div className="app-page" ref={inbox}>
      <div className="mail-main">
        <Pivot key={folder} title="Outlook" items={[
          { key: 'all', header: folder === 'inbox' ? 'all' : folder, content: list(messages) },
          ...(folder === 'inbox' ? [
            { key: 'unread', header: 'unread', content: list(messages.filter((m) => m.unread), 'No unread messages.') },
            { key: 'flagged', header: 'flagged', content: list(messages.filter((m) => m.flagged), 'No flagged messages.') },
          ] : []),
        ]} />
      </div>
      <AppBar buttons={[
        { icon: 'add', label: 'new', onTap: () => navigate('new') },
        { icon: ph('folder'), label: 'folders', onTap: () => setPicking(true) },
        { icon: 'search', label: 'search', onTap: () => navigate('search:' + folder) },
      ]} />
      {picking && <MailPicker title="folders" dismiss={() => setPicking(false)}
        choices={folders.map((id) => {
          const count = mailbox.filter((m) => folderOf(m) === id).length
          return { id, label: id, detail: count === 1 ? '1 message' : count + ' messages', select: () => setFolder(id) }
        })} />}
    </div>
  )
}

function Reader({ id }: { id: string }) {
  const mail = useStore(mailStore).find((m) => m.id === id)
  const contacts = useStore(contactsStore)
  const { back, navigate } = useNavigation()
  useEffect(() => {
    if (!mailStore.get().find((m) => m.id === id)?.deleted) setUnread(id, false)
  }, [id])
  if (!mail) return <Paragraph subtle>Message unavailable.</Paragraph>

  function move(changes: { unread?: boolean; deleted?: boolean }) {
    updateMail(id, changes)
    // Let AppBar remove its Back handler when the menu closes.
    requestAnimationFrame(back)
  }

  return (
    <div className="app-page">
      <article className="mail-reader">
        <header data-feather>
          <div className="mail-name" data-continuum-target>
            {mail.folder && mail.folder !== 'inbox' ? 'to: ' : ''}{senderName(mail, contacts)}
          </div>
          <div>{mail.address}</div>
          <div>{formatShortDate(new Date(mail.time))} {timeOfDay(mail.time)}</div>
        </header>
        <h1 data-feather>{mail.subject || '(no subject)'}</h1>
        <div data-feather>{mail.body}</div>
      </article>
      {mail.deleted ? (
        <AppBar buttons={[{ icon: ph('arrow-u-up-left'), label: 'restore', onTap: () => move({ deleted: false }) }]} />
      ) : (
        <AppBar buttons={[
          { icon: ph('arrow-bend-up-left'), label: 'reply', onTap: () => navigate('reply:' + id) },
          { icon: 'delete', label: 'delete', onTap: () => move({ deleted: true }) },
          { icon: ph(mail.flagged ? 'flag' : 'flag-regular'), label: mail.flagged ? 'unflag' : 'flag',
            onTap: () => updateMail(id, { flagged: !mail.flagged }) },
        ]} menu={folderOf(mail) === 'inbox' ? [{ label: 'mark unread', onTap: () => move({ unread: true }) }] : []} />
      )}
    </div>
  )
}

export function OutlookApp({ handle, onExit }: AppProps) {
  return <PageStack enter initialRoute="inbox" handle={handle} onExit={onExit}
    render={(route) => {
      if (route === 'inbox') return <Inbox />
      if (route.startsWith('search:')) return <Inbox search={route.slice(7) as Folder} />
      if (route === 'new') return <Compose />
      if (route.startsWith('draft:')) return <Compose draft={route.slice(6)} />
      if (route.startsWith('reply:')) return <Compose reply={route.slice(6)} />
      return <Reader id={route} />
    }} />
}
