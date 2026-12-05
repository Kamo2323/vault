import sharp from 'sharp'
export const MAX_BODY = 4 * 1024 * 1024
// Leave room for JSON escaping and transport metadata.
export const BODY_BUDGET = MAX_BODY - 32 * 1024
export function fitItemsPayload<T extends { items: { body_md?: string }[] }>(payload: T): T {
  const body = structuredClone(payload)
  while (Buffer.byteLength(JSON.stringify(body)) >= BODY_BUDGET) {
    let shrunk = false
    for (const item of body.items) if (item.body_md?.length) { item.body_md = item.body_md.slice(0,Math.floor(item.body_md.length/2)); shrunk = true }
    if (!shrunk) throw new Error('This snapshot cannot fit below the 4 MB vault limit.')
  }
  return body
}
export async function uploadImage(bytes: Uint8Array, name: string, contentType: string): Promise<{ bytes: Buffer; name: string; contentType: string }> {
  if (bytes.byteLength < BODY_BUDGET) return { bytes: Buffer.from(bytes), name, contentType }
  for (const size of [2400,1600,1000]) {
    const jpeg = await sharp(bytes, { limitInputPixels: 80_000_000 }).rotate().resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 75 }).toBuffer()
    if (jpeg.byteLength < BODY_BUDGET) return { bytes: jpeg, name: name.replace(/\.[^.]+$/, '') + '.jpg', contentType: 'image/jpeg' }
  }
  throw new Error('This image could not be reduced below the 4 MB upload limit.')
}
