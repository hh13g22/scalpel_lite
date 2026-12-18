// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PluginTabIcon } from './PluginTabIcon'

describe('PluginTabIcon', () => {
  it('draws SVG wrapped in other markup inline, not as a broken image', () => {
    // Currency Exchange registers iconpark output: an <svg> inside a <span>.
    const icon = '<span class="i-icon"><svg viewBox="0 0 48 48"><path d="M4 4"/></svg></span>'
    const { container } = render(<PluginTabIcon icon={icon} size="fill" />)
    expect(container.querySelector('svg')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
  })

  it('still draws an image URL as an image', () => {
    const { container } = render(<PluginTabIcon icon="data:image/png;base64,AAAA" size="fill" />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA')
  })
})
