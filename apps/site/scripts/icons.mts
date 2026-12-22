import sharp from 'sharp'
import { readFileSync, writeFileSync } from 'node:fs'
const mark = readFileSync('public/brand/mark.svg')
function logo(px: number) {
  return sharp(mark, { density: 600 }).resize(px, px)
}
export async function icons() {
  await logo(146)
    .extend({ top: 17, bottom: 17, left: 17, right: 17, background: '#fff' })
    .flatten({ background: '#fff' })
    .png()
    .toFile('public/apple-touch-icon.png')
  // The ICO directory points at high-DPI PNG entries.
  const sizes = [16, 32, 48]
  const head = Buffer.alloc(6 + sizes.length * 16)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  const images = []
  let offset = head.length
  for (const [index, size] of sizes.entries()) {
    const image = await logo(size).png().toBuffer()
    const pos = 6 + index * 16
    head[pos] = head[pos + 1] = size
    head.writeUInt16LE(1, pos + 4)
    head.writeUInt16LE(32, pos + 6)
    head.writeUInt32LE(image.length, pos + 8)
    head.writeUInt32LE(offset, pos + 12)
    offset += image.length
    images.push(image)
  }
  writeFileSync('public/favicon.ico', Buffer.concat([head, ...images]))
}
