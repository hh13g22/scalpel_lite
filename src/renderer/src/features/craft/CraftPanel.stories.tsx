import type { Meta, StoryObj } from '@storybook/react-vite'
import rareCrossbow from '@shared/crafting/__fixtures__/rare-crossbow.txt?raw'
import rareGloves from '@shared/crafting/__fixtures__/rare-gloves.txt?raw'
import rareHelmet from '@shared/crafting/__fixtures__/rare-helmet.txt?raw'
import magicSword from '@shared/crafting/__fixtures__/magic-sword.txt?raw'
import uniqueBelt from '@shared/crafting/__fixtures__/unique-belt.txt?raw'
import type { PoeItem } from '@shared/types'
import { CraftPanel } from './CraftPanel'

/** The Craft view at the overlay's width, with LazyPoe2's test items. The currency pick
 *  is kept in localStorage, so it carries between stories as it does between items. */
const meta: Meta<typeof CraftPanel> = {
  title: 'Craft / CraftPanel',
  component: CraftPanel,
  render: (args) => (
    <div className="w-[540px] h-[760px] flex flex-col bg-bg border border-border rounded-[10px] overflow-hidden">
      <CraftPanel {...args} />
    </div>
  ),
}
export default meta

type Story = StoryObj<typeof CraftPanel>
const item = (text: string) => ({ originalItemText: text, baseType: '' }) as PoeItem

export const RareWithRoom: Story = { args: { item: item(rareCrossbow) } }
export const RareFull: Story = { args: { item: item(rareGloves) } }
/** Pick Reforging, then click a modifier line. */
export const RareHelmet: Story = { args: { item: item(rareHelmet) } }
export const Magic: Story = { args: { item: item(magicSword) } }
export const Unique: Story = { args: { item: item(uniqueBelt) } }
export const NothingCopied: Story = { args: { item: null } }
