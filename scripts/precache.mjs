import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

async function filesWithin(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  return (await Promise.all(entries.map((entry) => entry.isDirectory()
    ? filesWithin(join(dir, entry.name))
    : [join(dir, entry.name)]))).flat()
}

const files = (await filesWithin('dist')).filter((file) => !/[\\/]sw\.js$/.test(file)).sort()
const template = await readFile(new URL('./worker.js', import.meta.url), 'utf8')
const revision = createHash('sha256').update(template)
for (const file of files) revision.update(file).update(await readFile(file))
const assets = files.map((file) => './' + file.slice(5).replaceAll('\\', '/'))
await writeFile('dist/sw.js', template.replace('__REVISION__', revision.digest('hex').slice(0, 16))
  .replace('__ASSETS__', JSON.stringify(assets)))
console.log(`Modo offline: ${assets.length} arquivos no cache do service worker.`)
