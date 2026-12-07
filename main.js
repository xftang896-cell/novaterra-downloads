const $=s=>document.querySelector(s);
const sites=['https://www.novaterra.cn/downloads/','https://xftang896-cell.github.io/novaterra-downloads/'];
const api=window.__TAURI__,mirror=location.hostname==='xftang896-cell.github.io';
const line=$('#line'),statusBox=$('#status'),cards=$('#cards');
let platform=/Windows/i.test(navigator.userAgent)?'windows':'mac',config,busy=false,active;
const requested=new URLSearchParams(location.search).get('os');
if(['mac','windows'].includes(requested))platform=requested;
line.value=mirror?'1':'0';
function render(){

 cards.replaceChildren();
 if(config)statusBox.textContent='';
 document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.os===platform)));
 if(!api){
 const file='NovaTerra-1.0.0-'+(platform==='mac'?'macos-arm64.dmg':'windows-x64.exe');
 $('#getclient').href=(line.value==='1'?'https://github.com/xftang896-cell/novaterra-downloads/releases/download/client-v1.0.0/':sites[0]+'files/')+file;
 $('#getclient').textContent='获取新陆下载器 ↓';
 $('#other').href=sites[mirror?0:1]+'?os='+platform;
 }
 if(!config)return;
 const apps=catalog.select(config,platform);
 if(!apps.length)statusBox.textContent='该系统暂无可下载的应用';
 for(const app of apps){
 const row=$('#card').content.cloneNode(true),q=s=>row.querySelector(s);
 const mac=platform==='mac',ext=app.filename.split('.').pop().toUpperCase();
 const shudao=app.id.startsWith('shudao-');
 q('img').src=shudao?'./shudao.png':'./logo.svg';
 q('.art').hidden=!shudao;
 q('h2').textContent=app.name;
 q('.desc').textContent=app.remark||'';
 q('.meta').textContent=['v'+app.version,mac?'仅 '+app.arch:app.arch,(app.size/1048576).toFixed(1)+' MB'].join(' · ');
 q('.help').textContent=app.instructions||(mac?'适用于搭载 Apple 芯片的 Mac。打开 DMG，将薯道拖入「应用程序」。此内测版未经 Apple 公证，系统可能阻止打开。':'适用于 Windows 10 / 11 x64。打开 EXE，按提示安装。此内测版尚未签名，系统可能提示未知发布者。');
 q('.hash').textContent=app.filename+' ｜ SHA-256　'+app.sha256;
 const go=q('.go'),bar=q('progress');
 go.textContent='下载 '+(mac?'Mac':'Windows')+' 版 · '+ext+' ↓';
 if(api){
 go.onclick=()=>start(app,go,bar);
 go.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();go.click()}};
 }else{
 go.href=app.urls[+line.value];go.download=app.filename;
 go.onclick=()=>{statusBox.textContent='若下载没有开始，请切换下载线路后重试。'};
 }
 cards.append(row);
 }

}
function lock(value){
 busy=value;
 document.querySelectorAll('nav button,#line').forEach(b=>b.disabled=value);
 document.querySelectorAll('.go').forEach(a=>a.setAttribute('aria-disabled',String(value)));
}
async function start(pkg,go,bar){
 if(busy)return;
 lock(true);active={pkg,bar,go};
 bar.hidden=false;
 const original=go.textContent;
 try{
 const path=await catalog.attempt(pkg.urls,+line.value,async(url,i)=>{
 statusBox.textContent=+line.value===i?'正在连接…':'当前线路不可用，正在切换到'+line.options[i].text+'…';
 line.value=String(i);bar.value=0;go.textContent='正在下载…';
 return api.core.invoke('download_file',{url,pkg});
 });
 statusBox.textContent='校验通过，已保存到 '+path;go.textContent='重新下载 ↓';
 }catch(err){statusBox.textContent='下载失败，请检查网络和可用空间后重试。'+String(err);go.textContent=original}
 finally{bar.hidden=true;active=null;lock(false)}
}
async function init(){
 if(api){
 $('#folder').hidden=false;
 $('#folder').onclick=()=>api.core.invoke('show_downloads').catch(()=>statusBox.textContent='请在系统文件管理器中打开下载目录');
 $('#hint').textContent='自动切换线路 · 下载后校验文件';
 try{await api.event.listen('download-progress',({payload})=>{
 if(!active)return;
 const {pkg,bar,go}=active;
 bar.value=Math.floor(payload*100/pkg.size);
 go.textContent=bar.value===100?'正在校验…':'下载中　'+bar.value+'%';
 statusBox.textContent=line.selectedOptions[0].text+'　'+(payload/1048576).toFixed(1)+' / '+(pkg.size/1048576).toFixed(1)+' MB';
 })}catch{console.warn('进度监听不可用')}
 }else{
 $('#other').hidden=false;$('#other').href=sites[mirror?0:1];
 $('#other').textContent=mirror?'打开主站网页 ↗':'打开备用网页 ↗';
 $('#hint').textContent=/Windows|Macintosh/.test(navigator.userAgent)?'下载失败时，可在上方切换线路。':'请先选择目标电脑的系统。';
 $('#client').hidden=false;render();
 }
 try{
 if(api)config=await catalog.attempt(sites,0,async(base,i)=>{
 const data=catalog.validate(JSON.parse(await api.core.invoke('fetch_config',{url:base+'config.json'})));
 line.value=String(i);return data;
 });
 else config=catalog.validate(await (await fetch('./config.json',{cache:'no-store'})).json());
 render();
 }catch{
 statusBox.textContent='应用列表加载失败。';
 const retry=document.createElement('button');retry.textContent='重新加载';retry.onclick=()=>location.reload();statusBox.append(retry);
 }
}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{platform=b.dataset.os;render()});
line.onchange=render;
init();
