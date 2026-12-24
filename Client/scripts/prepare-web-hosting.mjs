import { copyFile, mkdir, readdir, readFile } from 'node:fs/promises'

const licenses = new URL('../dist-web/licenses/', import.meta.url)
await mkdir(licenses, { recursive: true })
await copyFile(new URL('../src/assets/reports/LICENSE-DejaVu.txt', import.meta.url), new URL('LICENSE-DejaVu.txt', licenses))
const assets=new URL('../dist-web/assets/',import.meta.url)
const scripts=(await readdir(assets)).filter(f=>f.endsWith('.js'))
const content=(await Promise.all(scripts.map(f=>readFile(new URL(f,assets),'utf8')))).join('\n')
for(const marker of ['armstrong-demo-auth','arm123','armstrong-gym-data-v1','Browser prototype — demo data','Member saved in browser demo'])if(content.includes(marker))throw new Error('Website output includes a browser-demo marker: '+marker)
if(!content.includes('/v3/web/')||!content.includes('armstrong-web-auth-v1'))throw new Error('Website output is missing the live API/login integration.')
console.log('Website ready in dist-web/ with the bundled report font license.')
