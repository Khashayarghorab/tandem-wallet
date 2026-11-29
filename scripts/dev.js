import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import handler from '../api/wallet.js';
process.env.WALLET_LOCAL_PREVIEW='1';
const base=path.resolve('public');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/api/wallet'){
      const parts=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>4000000){res.writeHead(413);return res.end();}parts.push(chunk);}
      req.body=Buffer.concat(parts).toString()||'{}';
      return await handler(req,res);
    }
    const file=path.resolve(base,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
    if(!file.startsWith(base+path.sep)){res.writeHead(403);return res.end();}
    const bytes=await readFile(file);res.setHeader('Content-Type',(mime[path.extname(file)]||'application/octet-stream')+'; charset=utf-8');res.end(bytes);
  }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>console.log('Tandem available at http://127.0.0.1:'+server.address().port));

