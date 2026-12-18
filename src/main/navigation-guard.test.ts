import { describe, expect, it, vi } from 'vitest'
import { guardAppPage, isAppPage } from './navigation-guard'

function fakeContents(url: string) {
  const handlers: Record<string, (event: { preventDefault: () => void }, url: string) => void> = {}
  let openHandler: (d: { url: string }) => { action: string } = () => ({ action: 'allow' })
  const contents = {
    getURL: () => url,
    on: (name: string, fn: (event: { preventDefault: () => void }, url: string) => void) => {
      handlers[name] = fn
    },
    setWindowOpenHandler: (fn: typeof openHandler) => {
      openHandler = fn
    },
  }
  return {
    contents,
    navigate: () => handlers['will-navigate'],
    open: (to: string) => openHandler({ url: to }),
  }
}

describe('navigation guard', () => {
  it('knows the app pages', () => {
    expect(isAppPage('file:///C:/app/resources/app.asar/out/renderer/index.html', undefined)).toBe(true)
    expect(isAppPage('http://localhost:5173/app.html', 'http://localhost:5173')).toBe(true)
    expect(isAppPage('https://poe2.re/', 'http://localhost:5173')).toBe(false)
  })

  it('sends https links from app pages to the browser and opens no window', () => {
    const shell = { openExternal: vi.fn() }
    const f = fakeContents('file:///app/index.html')
    guardAppPage(f.contents as never, shell as never)
    expect(f.open('https://poe2.re/').action).toBe('deny')
    expect(f.open('file:///C:/Windows/evil.html').action).toBe('deny')
    expect(shell.openExternal).toHaveBeenCalledTimes(1)
    expect(shell.openExternal).toHaveBeenCalledWith('https://poe2.re/')
  })

  it('keeps app pages from navigating to a website', () => {
    const shell = { openExternal: vi.fn() }
    const f = fakeContents('file:///app/index.html')
    guardAppPage(f.contents as never, shell as never)
    const preventDefault = vi.fn()
    f.navigate()!({ preventDefault }, 'https://example.com/')
    expect(preventDefault).toHaveBeenCalled()
    expect(shell.openExternal).toHaveBeenCalledWith('https://example.com/')
    const local = vi.fn()
    f.navigate()!({ preventDefault: local }, 'file:///app/app.html')
    expect(local).not.toHaveBeenCalled()
  })

  it('leaves the pathofexile.com login window alone', () => {
    const shell = { openExternal: vi.fn() }
    const f = fakeContents('https://www.pathofexile.com/login')
    guardAppPage(f.contents as never, shell as never)
    const preventDefault = vi.fn()
    f.navigate()!({ preventDefault }, 'https://www.pathofexile.com/my-account')
    expect(preventDefault).not.toHaveBeenCalled()
    expect(f.open('https://www.pathofexile.com/x').action).toBe('allow')
  })
})
