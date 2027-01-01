import type { Ref } from 'react'
import { PageStack, Paragraph, SettingsPage, type StackHandle } from 'metroweb'
import type { AppDef } from '../start/apps'

export function PlaceholderApp({ app, onExit, handle }: { app: AppDef; onExit: () => void; handle: Ref<StackHandle> }) {
  // WVGA 8.1: Office and Games open as hubs. Office staggers its rows
  // on exit. Whole-page motion for IE and Store is estimated.
  const hub = app.id === 'games' || app.id === 'office'
  const feather = app.id === 'office'
  return (
    <PageStack
      enter
      initialRoute="main"
      onExit={onExit}
      handle={handle}
      render={() => (
        <div className="app-page" data-page-turn={!feather || undefined} data-intro={hub ? 'content' : undefined}>
          <SettingsPage app={app.title} title={app.title.toLowerCase()}>
            <Paragraph subtle>This app is a placeholder. Press Back or Start to return.</Paragraph>
          </SettingsPage>
        </div>
      )}
    />
  )
}
