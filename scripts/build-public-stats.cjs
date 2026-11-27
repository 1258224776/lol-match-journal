// Download a pinned, checksum-verified public aggregate snapshot. No player data.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const base='https://raw.githubusercontent.com/czgreat/aramhex-data/';
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Public data HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());if(b.length>8e6)throw Error('Oversized public source');return b;}
(async()=>{
 const latest=JSON.parse(await get(base+'main/latest.json'));if(!/^patches\/[0-9]+\.[0-9]+\/normal$/.test(latest.path)||!Number.isSafeInteger(latest.seq))throw Error('Unexpected source manifest');
 const pinned=base+'data-v'+latest.seq+'/';const data={};
 for(const name of ['hero_augments.json','heroes.json','augments.json','meta.json']){
   const b=await get(pinned+latest.path+'/'+name);if(crypto.createHash('sha256').update(b).digest('hex')!==latest.files[name]?.sha256)throw Error('Source hash mismatch: '+name);data[name]=JSON.parse(b);
 }
 const rows=[];for(const [hero,augments] of Object.entries(data['hero_augments.json']))for(const [augment,v] of Object.entries(augments)){
   if(![Number(hero),Number(augment),v.games,v.wins].every(Number.isSafeInteger)||v.games<1||v.wins<0||v.wins>v.games)throw Error('Invalid public counts');
   rows.push([Number(hero),Number(augment),v.games,v.wins]);
 }
 const result={schema:1,source:'AramHex 国服样本统计（非官方）',source_url:'https://github.com/czgreat/aramhex-data',license:'CC BY-NC 4.0',license_url:'https://creativecommons.org/licenses/by-nc/4.0/',patch:latest.patch,mode:latest.mode,mode_label:latest.mode_label,snapshot_at:latest.snapshot_at,window:latest.window,matches:latest.matches,seq:latest.seq,heroes:data['heroes.json'],augments:data['augments.json'],rows,limitations:data['meta.json'].limitations||[],hashes:latest.files};
 const folder=path.join(__dirname,'../web/public-stats');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'snapshot.json'),JSON.stringify(result));
 fs.writeFileSync(path.join(folder,'SOURCE.md'),`# 外部统计来源\n\nAramHex 数据：https://github.com/czgreat/aramhex-data\nCC BY-NC 4.0，非商业使用，保留署名。\n固定数据标签 data-v${latest.seq}，版本 ${latest.patch}，规则 ${latest.mode}，截至 ${latest.snapshot_at}。\n经 SHA-256 验证后只保留汇总；不是官方或全服统计，不能与本人样本混算。\n`);
 console.log(JSON.stringify({patch:latest.patch,seq:latest.seq,rows:rows.length,matches:latest.matches,bytes:fs.statSync(path.join(folder,'snapshot.json')).size}));
})().catch(e=>{console.error(e.message);process.exit(1)});
