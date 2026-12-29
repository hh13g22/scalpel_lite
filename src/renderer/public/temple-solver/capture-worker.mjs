import { imageData, loadTemplates } from './capture-match.mjs'
import { readScreenshot } from './capture-read.mjs'

function scrambled(context) {
  context.fillStyle = 'rgb(60, 120, 180)'
  context.fillRect(0, 0, 4, 4)
  const { data } = context.getImageData(0, 0, 4, 4)
  return data.some((level, i) => Math.abs(level - [60, 120, 180, 255][i % 4]) > 12)
}

async function decode(blob) {
  const bitmap = await createImageBitmap(blob).catch(() => {
    throw 'picture'
  })
  try {
    const scale = Math.min(1, 2400 / bitmap.height, 5400 / bitmap.width)
    const w = Math.round(bitmap.width * scale),
      h = Math.round(bitmap.height * scale)
    const surface = new OffscreenCanvas(w, h)
    const context = surface.getContext('2d', { willReadFrequently: true })
    if (scrambled(context)) throw 'hidden'
    context.clearRect(0, 0, w, h)
    context.drawImage(bitmap, 0, 0, w, h)
    return imageData(context.getImageData(0, 0, w, h))
  } finally {
    bitmap.close()
  }
}

async function readAsset(path) {
  const response = await fetch(path).catch(() => null)
  if (!response?.ok) throw 'icons'
  return decode(await response.blob())
}

self.onmessage = async ({ data: file }) => {
  try {
    const [image, templates] = await Promise.all([decode(file), loadTemplates(readAsset)])
    self.postMessage(readScreenshot(image, templates))
  } catch (problem) {
    self.postMessage({ error: typeof problem === 'string' ? problem : 'unknown' })
  }
}
