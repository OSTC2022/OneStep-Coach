/**
 * 홈/PWA 아이콘 생성.
 * 원본은 public/brand-pulse-icon.png (하트비트 원스텝 심볼) 고정.
 * SVG density 재렌더는 쓰지 않는다 — 심볼이 뭉개지거나 바뀌는 원인.
 */
import sharp from 'sharp'
import { copyFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const source = path.join(root, 'public/brand-pulse-icon.png')
const iconsDir = path.join(root, 'public/icons')
const appDir = path.join(root, 'app')
const APP_BG = '#070d18'

const symbolBuffer = await sharp(source).png().toBuffer()

async function renderHomeIcon(size, logoScale) {
  const logoSize = Math.round(size * logoScale)
  const logo = await sharp(symbolBuffer)
    .resize(logoSize, logoSize, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer()

  const left = Math.round((size - logoSize) / 2)
  const top = left

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 3,
      background: APP_BG,
    },
  })
    .composite([{ input: logo, left, top }])
    .png({ compressionLevel: 9 })
    .toBuffer()
}

const homeIcons = [
  { name: 'icon-32.png', size: 32, scale: 0.9 },
  { name: 'icon-48.png', size: 48, scale: 0.9 },
  { name: 'icon-96.png', size: 96, scale: 0.88 },
  { name: 'icon-180.png', size: 180, scale: 0.88 },
  { name: 'apple-icon.png', size: 180, scale: 0.88 },
  { name: 'icon-192.png', size: 192, scale: 0.88 },
  { name: 'icon-512.png', size: 512, scale: 0.88 },
  { name: 'icon-512-maskable.png', size: 512, scale: 0.72 },
]

for (const { name, size, scale } of homeIcons) {
  await sharp(await renderHomeIcon(size, scale)).toFile(path.join(iconsDir, name))
}

await copyFile(path.join(iconsDir, 'icon-512.png'), path.join(appDir, 'icon.png'))
await copyFile(path.join(iconsDir, 'apple-icon.png'), path.join(appDir, 'apple-icon.png'))

/**
 * 다중 크기 favicon.ico(16·32·48) — PNG 항목을 담은 표준 ICO 컨테이너.
 * sharp 는 ICO 출력을 지원하지 않아 PNG 버퍼를 ICO 헤더·디렉터리와 이어 붙인다.
 */
function pngBuffersToIco(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type: 1 = icon
  header.writeUInt16LE(images.length, 4)

  const entries = []
  let offset = 6 + 16 * images.length
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(size >= 256 ? 0 : size, 0) // width
    entry.writeUInt8(size >= 256 ? 0 : size, 1) // height
    entry.writeUInt8(0, 2) // palette colors
    entry.writeUInt8(0, 3) // reserved
    entry.writeUInt16LE(1, 4) // color planes
    entry.writeUInt16LE(32, 6) // bits per pixel
    entry.writeUInt32LE(data.length, 8) // image bytes
    entry.writeUInt32LE(offset, 12) // image offset
    entries.push(entry)
    offset += data.length
  }

  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)])
}

const icoSizes = [16, 32, 48]
const icoImages = []
for (const size of icoSizes) {
  const data = await sharp(await renderHomeIcon(size, 0.9))
    .png({ compressionLevel: 9 })
    .toBuffer()
  icoImages.push({ size, data })
}
await writeFile(path.join(root, 'public/favicon.ico'), pngBuffersToIco(icoImages))

console.log('Generated PWA icons from brand-pulse-icon.png (heartbeat symbol preserved)')
