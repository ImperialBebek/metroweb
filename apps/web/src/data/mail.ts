import { persistentStore } from './persist'

export const folders = ['inbox', 'drafts', 'sent', 'deleted'] as const
export type Folder = typeof folders[number]

export interface Mail {
  id: string
  address: string
  sender: string
  time: number
  subject: string
  body: string
  unread: boolean
  flagged?: boolean
  // A missing folder is an inbox message from the original local mailbox.
  folder?: Exclude<Folder, 'deleted'>
  deleted?: boolean
}

function sampleInbox(): Mail[] {
  const now = Date.now()
  function letter(id: string, minutes: number, sender: string, subject: string, body: string, unread = true): Mail {
    const address = sender.toLowerCase().replaceAll(' ', '.') + '@example.com'
    return { id, address, sender, subject, body, unread, time: now - minutes * 60_000 }
  }
  return [
    letter('lunch', 7, 'Anna Lindqvist', 'Lunch by the lake?', 'I found a little place with tables right on the water. Can you meet me there at noon?\n\nI’ll grab a table outside.\n\nAnna'),
    letter('prints', 34, 'Ben Okafor', 'The photos are ready', 'The prints came back this morning. The one of the boats is my favorite.\n\nI made an extra copy for you!'),
    letter('keys', 82, 'Chloe Martin', 'Re: Studio keys', 'I left the spare set with reception. Ask for Sam when you get there.'),
    letter('books', 150, 'City Library', 'Your hold is available', 'We’ve set aside The Wind in the Willows for you. Bring your library card to the front desk this week.', false),
    letter('train', 260, 'Dev Patel', 'Saturday train', 'Let’s take the 9:15 so we have time to walk to the market. Meet you under the clock.'),
    letter('soup', 960, 'Elena Rossi', 'Tomato soup', 'The secret is roasting the tomatoes first. Add the basil just before serving.', false),
    letter('rehearsal', 1410, 'Grace Kim', 'New rehearsal time', 'We have the room from six until eight on Thursday. I’ll bring the sheet music.'),
    letter('hike', 2900, 'Hiro Tanaka', 'North trail', 'The bridge is open again. We can do the full loop next time.', false),
    letter('poster', 5200, 'Felix Wagner', 'Re: Festival poster', 'The blue version gets my vote. Thanks for making the date bigger!', false),
  ]
}

export const mailStore = persistentStore<Mail[]>('mail', sampleInbox)

export function folderOf(mail: Mail): Folder {
  return mail.deleted ? 'deleted' : mail.folder ?? 'inbox'
}

export function updateMail(id: string, changes: Partial<Pick<Mail, 'flagged' | 'deleted' | 'unread'>>) {
  mailStore.set((messages) => messages.map((m) => m.id === id ? { ...m, ...changes } : m))
}

export function storeLetter(letter: Mail, folder: 'drafts' | 'sent') {
  const saved = { ...letter, folder, time: Date.now(), unread: false }
  mailStore.set((messages) => [saved, ...messages.filter((m) => m.id !== saved.id)])
}

export function setUnread(id: string, unread: boolean) {
  const mail = mailStore.get()
  if (mail.some((m) => m.id === id && m.unread !== unread)) {
    updateMail(id, { unread })
  }
}
