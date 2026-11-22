// QR code de l'adresse du partage, en image SVG (data URL) : un seul tracé, modules noirs sur
// fond blanc (les lecteurs de QR lisent mal l'inverse), marge de 4 modules (norme).
import qrcode from 'qrcode-generator'

export function qrDataUrl(text: string): string {
  const qr = qrcode(0, 'M') // taille automatique, correction moyenne (15 %)
  qr.addData(text)
  qr.make()
  const count = qr.getModuleCount()
  const size = count + 8
  let path = ''
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) path += `M${col + 4} ${row + 4}h1v1h-1z`
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}
