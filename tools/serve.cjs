'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../api/temu-product.js');
const root = path.resolve(__dirname, '..');
const files = {'/':'index.html','/index.html':'index.html','/manifest.json':'manifest.json','/share.js':'share.js','/share-inbox.js':'share-inbox.js','/sw.js':'sw.js','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png'};
const types = {'.html':'text/html; charset=utf-8','.json':'application/manifest+json; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/api/temu-product') return api(req,res);
  const file=files[pathname];
  if(!file){res.statusCode=404;return res.end('Not found');}
  res.setHeader('Content-Type',types[path.extname(file)]);
  res.setHeader('Cache-Control','no-store');
  fs.createReadStream(path.join(root,file)).pipe(res);
});
const port=Number(process.env.PORT||18774);
server.listen(port,'127.0.0.1',()=>console.log('Reels Maker local: http://127.0.0.1:'+port));
