// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { deflateSync } from 'node:zlib'
import { CAMPAIGN_POINTS } from '@shared/passive/points'
import { CAMPAIGN_POINT_REWARDS, CampaignPoints } from './CampaignPoints'

beforeEach(() => localStorage.clear())

describe('CampaignPoints', () => {
  it('lists 12 rewards worth 24 points', () => {
    expect(CAMPAIGN_POINT_REWARDS).toHaveLength(12)
    expect(new Set(CAMPAIGN_POINT_REWARDS.map((r) => r.id)).size).toBe(12)
    render(<CampaignPoints />)
    expect(screen.getByTestId('campaign-points-total').textContent).toBe('0 / 24 points')
    expect(screen.getAllByRole('checkbox')).toHaveLength(12)
  })

  it('ticking a reward adds 2 points and is remembered', () => {
    const { unmount } = render(<CampaignPoints />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Crowbell/ }))
    expect(screen.getByTestId('campaign-points-total').textContent).toBe('2 / 24 points')
    unmount()
    render(<CampaignPoints />)
    expect(screen.getByRole('checkbox', { name: /Crowbell/ })).toBeChecked()
    expect(screen.getByTestId('campaign-points-total').textContent).toBe('2 / 24 points')
  })

  it('the list adds up to the campaign total the code check expects', () => {
    expect(CAMPAIGN_POINT_REWARDS.length * 2).toBe(CAMPAIGN_POINTS)
  })

  it('checks a pasted Path of Building code', async () => {
    const xml = `<PathOfBuilding2><Build level="10"/><Tree><Spec nodes="${Array.from({ length: 31 }, (_, i) => 5001 + i).join(',')}"></Spec></Tree></PathOfBuilding2>`
    const code = deflateSync(xml).toString('base64')
    render(<CampaignPoints />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: code } })
    const result = await screen.findByTestId('campaign-code-result')
    expect(result.textContent).toContain('Level 10 · 31 / 33 passive points')
    expect(result.textContent).toContain('2 short')
  })

  it('says so when the pasted text is not a code', async () => {
    render(<CampaignPoints />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'not a code!' } })
    expect((await screen.findByTestId('campaign-code-result')).textContent).toMatch(/isn't a Path of Building code/)
  })

  it('reset clears every tick', () => {
    render(<CampaignPoints />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Crowbell/ }))
    fireEvent.click(screen.getByRole('button', { name: /new character/i }))
    expect(screen.getByTestId('campaign-points-total').textContent).toBe('0 / 24 points')
  })
})
