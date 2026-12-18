import type { NodePlatform } from '@shared/contracts/settings'
import { GITHUB_RELEASES_PAGE, GITHUB_REPO_URL } from '@shared/endpoints'
import { m } from '@shared/paraglide/messages.js'

/** Yellow "update available" notice. This build carries local changes, so it never
 *  downloads or installs upstream releases (that would overwrite them); it only
 *  says a new version is out. The download/restart props stay so callers match upstream. */
export function UpdateAvailableBanner({
  version,
}: {
  version: string
  platform?: NodePlatform
  progress: number | null
  ready: boolean
  onDownload: () => void
  onRestart: () => void
}): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2 text-[11px] shrink-0 bg-[rgba(255,183,77,0.24)]">
      <div className="text-text">
        <div className="font-semibold">{m.banner_update_available({ version })}</div>
        <div>{m.banner_update_custom_build()}</div>
      </div>
      <button
        onClick={() => window.api.openExternal(`${GITHUB_REPO_URL}/releases/tag/v${encodeURIComponent(version)}`)}
        className="px-3 py-1 text-[11px] font-semibold bg-accent text-bg-solid border-none rounded cursor-pointer shrink-0"
      >
        {m.banner_view_release()}
      </button>
    </div>
  )
}

/** Green post-update confirmation. */
export function JustUpdatedBanner({ version }: { version: string }): JSX.Element {
  return (
    <div className="flex items-center justify-center px-3.5 py-1.5 text-[11px] shrink-0 bg-[rgba(76,175,80,0.2)]">
      <span className="text-text font-semibold">{m.banner_updated_to({ version })}</span>
    </div>
  )
}

/** Red "version bricked, fresh install required" advisory. */
export function BrickedReleaseBanner({ version, message }: { version: string; message: string | null }): JSX.Element {
  return (
    <div className="flex items-center justify-between px-3.5 py-1.5 text-[11px] shrink-0 gap-2 bg-[rgba(239,83,80,0.15)]">
      <span className="font-semibold text-[#ef5350]">{message ?? m.banner_bricked({ version })}</span>
      <button
        onClick={() => window.api.openExternal(GITHUB_RELEASES_PAGE)}
        className="px-3 py-1 text-[11px] font-semibold bg-[#ef5350] text-white border-none rounded cursor-pointer shrink-0"
      >
        {m.common_download()}
      </button>
    </div>
  )
}
