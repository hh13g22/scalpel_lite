import type { Meta, StoryObj } from '@storybook/react-vite'
import { CampaignPoints } from './CampaignPoints'

/** The checklist inside an Extras card, at the overlay's width. Ticks live in localStorage. */
const meta: Meta<typeof CampaignPoints> = {
  title: 'Extras / CampaignPoints',
  component: CampaignPoints,
  render: () => (
    <div className="w-[540px] p-3 bg-bg">
      <div className="bg-white/[0.04] rounded p-3">
        <CampaignPoints />
      </div>
    </div>
  ),
}
export default meta

export const Default: StoryObj<typeof CampaignPoints> = {}
