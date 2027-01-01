import { persistentStore } from '../../data/persist'

export const voicemailStore = persistentStore('voicemail', () => '(425) 555-0100')
