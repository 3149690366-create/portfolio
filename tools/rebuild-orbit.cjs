const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
async function rebuild() {
  const root = path.join(__dirname, '..')
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  const items = JSON.parse(html.match(/var PH = (.*?);$/m)[1]).flatMap(g => g.items)
  if (items.length !== 56) throw Error('Update the atlas dimensions and CSS for the new photo count.')
  const tiles = []
  for (const [i, item] of items.entries()) {
    const input = await sharp(path.join(root, item.s)).resize(240, 180).png().toBuffer()
    tiles.push({left: i%8*240, top: Math.floor(i/8)*180, input})
  }
  await sharp({create:{width:1920,height:1260,channels:3,background:'#111'}})
    .composite(tiles).webp({quality:79}).toFile(path.join(root, 'media/ph/orbit.webp'))
}
rebuild().catch(error=>{console.error(error);process.exitCode=1})
