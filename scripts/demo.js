import {readFile,writeFile} from 'node:fs/promises';
const read=n=>readFile('public/'+n,'utf8');
const [html,model,app,css,mark]=await Promise.all(['index.html','model.js','app.js','style.css','mark.svg'].map(read));
const logo='data:image/svg+xml;base64,'+Buffer.from(mark).toString('base64');
const js=model.replace(/^export /gm,'')+'\n'+app.replace(/^import [^\n]*\n/,'').replace("cfg=await api('config');","cfg={configured:false,demoAllowed:true,ai:false};");
const out=html.replaceAll('/mark.svg',logo).replace('<link rel="stylesheet" href="/style.css">',()=>'<style>'+css+'</style>').replace('<script type="module" src="/app.js"></script>',()=>'<script type="module">'+js+'</script>');
await writeFile(process.argv[2]||'Tandem-Demo.html',out);

