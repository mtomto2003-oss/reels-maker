'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseProduct,fetchProduct,validUrl}=require('../api/temu-product');
const {readShare,parse,isTemu,endpoint}=require('../share');
const short='https://temu.to/k/example';
const image='https://img.kwcdn.com/product/example.jpg';
const poster='https://commimg-eu.kwcdn.com/material/example.png';
const final=new URL('https://www.temu.com/kuiper/uk1.html?goods_id=123&g_share_poster_img='+encodeURIComponent(poster));
const page='<script>window.someState='+JSON.stringify({goodsDetailStore:{goodsDetail:{goodsId:123,goodsName:'جراب سماعات',goodsImg:image,priceInfo:{priceStr:'؜11.40 ر.س.'}}}})+'</script>';
test('Android text-only and URL-only shares',()=>{
  const input=readShare('?title=Temu&text='+encodeURIComponent('عرض ١١٫٤٠ ريال '+short));
  assert.equal(parse(input).link,short);
  assert.equal(parse(input).price,'11.40 ر.س');
  assert.equal(parse(readShare('?url='+encodeURIComponent(short))).link,short);
  assert.equal(readShare('?text='+encodeURIComponent(short)+'&url='+encodeURIComponent(short)),short);
});
test('prefer Temu over image and other links, preserve affiliate params',()=>{
  assert.equal(parse('https://example.com/a.png\n'+short+'?a=1&b=2،').link,short+'?a=1&b=2');
  assert.equal(isTemu('https://temu.com.evil.example/a'),false);
  assert.equal(endpoint(short,'https://example.org/reels-maker/index.html','https://api.example.org/api/temu-product'),'https://api.example.org/api/temu-product?url='+encodeURIComponent(short));
});
test('extract matching product photo + price, fall back to labeled official share poster',()=>{
  assert.deepEqual(parseProduct(page,final),{imageUrl:image,imageKind:'product',name:'جراب سماعات',price:'11.40 ر.س.',productId:'123'});
  assert.equal(parseProduct(page.replace('"goodsId":123','"goodsId":456'),final).imageKind,'share-poster');
  assert.equal(parseProduct('<html>no data</html>',final).imageUrl,poster);
  assert.equal(parseProduct('',new URL('https://temu.com/goods.html?goods_id=123')),null);
});
test('safe redirects and external URL rejection',async()=>{
  assert.equal(validUrl('https://temu.com@localhost/a'),null);
  assert.equal(validUrl('https://temu.com:8443/a'),null);
  let calls=0;
  const data=await fetchProduct(short,async ()=>++calls===1?new Response(null,{status:301,headers:{location:final.href}}):new Response(page,{headers:{'content-type':'text/html'}}));
  assert.equal(data.imageUrl,image);
  await assert.rejects(fetchProduct(short,async ()=>new Response(null,{status:302,headers:{location:'http://127.0.0.1:8080/'}})),/unsupported redirect/);
  await assert.rejects(fetchProduct('https://example.com',async ()=>{throw Error('must not fetch')}),/Only HTTPS Temu/);
});
