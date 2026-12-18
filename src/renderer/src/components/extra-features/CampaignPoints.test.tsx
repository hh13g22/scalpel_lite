// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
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

  it('reset clears every tick', () => {
    render(<CampaignPoints />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Crowbell/ }))
    fireEvent.click(screen.getByRole('button', { name: /new character/i }))
    expect(screen.getByTestId('campaign-points-total').textContent).toBe('0 / 24 points')
  })
})
