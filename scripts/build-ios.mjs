// One offline document so WKWebView never needs a localhost file server,
// cross-origin file access, an API key or a live deployment to launch.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateProgram } from '../src/main/reconstruction/validate.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = resolve(process.argv[2] || join(root,'ios/Web'))
const read = file => readFile(join(root,'mobile',file),'utf8')
const sample = JSON.parse(await read('example.json'))
const policyText = await readFile(join(root,'ios/Privacy.md'),'utf8')
if (!validateProgram(sample).ok) throw new Error('Invalid mobile example')
const bundle = await build({
  loader:{'.webp':'dataurl'},
  entryPoints:[join(root,'mobile/app.mjs')], bundle:true, platform:'browser', format:'iife',
  minify:true, legalComments:'inline', target:'safari17', write:false,
  define:{__ROOM_REPLAY__:'false',__IPHONE_EDITOR__:'true',__IPHONE_PRIVACY__:JSON.stringify(policyText)},
})
const js = bundle.outputFiles[0].text.replace(/\r\n?/g,'\n')
if (/\/api\/vision|SCENE_VISION_|<\/script[\s>]/i.test(js)) throw new Error('Unexpected remote adapter or unsafe script')
const digest = createHash('sha256').update(js).digest('base64')
const policy = "default-src 'none'; script-src 'sha256-" + digest +
  "'; style-src 'unsafe-inline'; img-src data: blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"
const css = (await read('style.css')) + '\n' + (await read('planner.css'))
const html = (await read('index.html'))
  .replace(/^\s*<link .*?>\s*$/gm,'')
  .replace(/<script type="module"[^>]*><\/script>/,'')
  .replace('<meta charset="utf-8">',()=>'<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="'+policy+'">')
  .replace('</head>',()=>'<style>'+css+'</style></head>')
  .replace('</body>',()=>'<script id="starter" type="application/json">'+JSON.stringify(sample).replaceAll('<','\\u003c')+
    '</script>\n<script>'+js+'</script>\n</body>')
if (/<(?:link|script)\b[^>]*\b(?:src|href)=/i.test(html) || !html.includes('id="starter"')) {
  throw new Error('iOS bundle must be self-contained')
}
await mkdir(out,{recursive:true})
await writeFile(join(out,'index.html'),html)
await copyFile(join(root,'node_modules/three/LICENSE'),join(out,'three-license.txt'))
console.log('Bundled iPhone editor in',out)
