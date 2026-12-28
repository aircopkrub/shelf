#!/bin/bash
# Runs the built app in a simulator with sample books; screenshots and results go to bookbao/shots.
set -e
cd "$(dirname "$0")/.."
APP=build/Build/Products/Debug-iphonesimulator/Bookbao.app
ID=com.aircopkrub.bookbao
mkdir -p shots
DEV=$(xcrun simctl list devices available -j | python3 -c "
import json,sys
d=[x for k,v in json.load(sys.stdin)['devices'].items() if 'iOS' in k for x in v if x['name'] in ('iPhone 17 Pro','iPhone 17')]
print(d[-1]['udid'])")
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b >/dev/null
xcrun simctl status_bar "$DEV" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4
xcrun simctl install "$DEV" "$APP"
python3 tools/samples.py /tmp/books
shot() { # name, usual seconds, script
  xcrun simctl terminate "$DEV" $ID 2>/dev/null || true
  if [ -z "$FREE" ]; then export SIMCTL_CHILD_BAO_PLUS=1; else unset SIMCTL_CHILD_BAO_PLUS; fi # the other checks use more than 5 books
  SIMCTL_CHILD_BAO_JS="$3" xcrun simctl launch --console-pty "$DEV" $ID > "shots/$1.log" 2>&1 &
  local n=0; while [ $n -lt $(($2 * 3)) ] && ! grep -q BAO_JS "shots/$1.log"; do sleep 1; n=$((n + 1)); done # the Macs at GitHub differ in speed
  sleep 1
  xcrun simctl io "$DEV" screenshot "shots/$1.png" >/dev/null 2>&1
  xcrun simctl spawn "$DEV" launchctl list 2>/dev/null | grep -q "$ID" || echo "$1: the app is not running"
  grep BAO_JS "shots/$1.log" || echo "$1: no result from the page"
}
H='const $=s=>document.querySelector(s),w=ms=>new Promise(r=>setTimeout(r,ms));const card=t=>[...document.querySelectorAll(".card")].find(c=>c.textContent.includes(t)).querySelector(".open").click();'
shot 1-empty 14 "$H await w(1500);return 'empty '+document.querySelectorAll('.card').length+' secure '+isSecureContext"
DOCS=$(xcrun simctl get_app_container "$DEV" $ID data)/Documents
cp /tmp/books/* "$DOCS/"
shot 2-imported 10 "$H for(let i=0;i<60&&document.querySelectorAll('.card').length<8;i++)await w(300);return 'books '+document.querySelectorAll('.card').length+' search all '+(await(await fetch('index.html')).status)"
ls "$DOCS" | sed 's/^/left in folder: /'
shot 3-chapter-end 17 "$H await w(1500);card('Lighthouse');await w(1500);for(let i=0;i<4;i++){const s=\$('#r-scroll');s.scrollTop=s.scrollHeight;await w(i<3?900:4500);if(i<3){\$('.pg-next').click();await w(900)}}return \$('#toast').textContent"
shot 4-reading 9 "$H await w(1000);card('ร้านซาลาเปา');await w(1500);\$('#r-content p').click();await w(300);return \$('#r-title').textContent+' font '+getComputedStyle(document.body).fontFamily+' loaded '+document.fonts.check('16px Mitr')"
shot 5-look 9 "$H await w(1000);card('ร้านซาลาเปา');await w(1200);\$('#r-content p').click();\$('.acts [data-action=settings]').click();await w(500);return \$('#s-voice').textContent"
shot 6-listen 16 "$H await w(1000);card('ร้านซาลาเปา');await w(1500);\$('.acts [data-action=listen]').click();const a=document.querySelector('.speaking')?.textContent.slice(0,20);await w(9000);return a+' -> '+document.querySelector('.speaking')?.textContent.slice(0,20)"
shot 7-notes 12 "$H await w(1000);card('ร้านซาลาเปา');await w(1500);const t=\$('#r-content p').firstChild,r=document.createRange();r.setStart(t,0);r.setEnd(t,25);const s=getSelection();s.removeAllRanges();s.addRange(r);await w(600);\$('#sel-bar [data-color=yellow]').click();await w(300);\$('.notes-btn').click();await w(500);return document.querySelectorAll('.note-item').length"
shot 8-library 9 "$H await w(1500);return document.querySelectorAll('.card').length"
shot 9-dark 9 "$H await w(1000);card('ร้านซาลาเปา');await w(1000);const n=JSON.parse(await webkit.messageHandlers.bao.postMessage({name:'allMeta'})).find(m=>m.notes?.length);\$('#s-theme [data-v=dark]').click();\$('#r-top [data-action=close]').click();await w(700);return 'saved note: '+n?.notes[0].text"
shot 10-pdf 11 "$H await w(1000);\$('.tab[data-tab=pdf]').click();await w(200);const cover=!!\$('.card img')?.naturalWidth;\$('.card .open').click();await w(2500);return 'pdf cover '+cover+' drawn '+document.querySelectorAll('.p-page canvas').length+' '+\$('#p-pageno').textContent"
shot 11-word 14 "$H await w(1000);card('ต้นฉบับ');await w(1500);const t=\$('#r-content p:not([data-head])').firstChild,r=document.createRange();r.setStart(t,0);r.setEnd(t,25);const s=getSelection();s.removeAllRanges();s.addRange(r);await w(600);\$('#sel-bar [data-act=comment]').click();await w(300);\$('#ae-comment').value='test';\$('#anno-edit [data-act=save]').click();\$('.notes-btn').click();await w(300);\$('[data-nact=word]').click();await w(3500);return 'word: '+\$('#toast').textContent"
shot 12-languages 14 "$H const out=[];await w(1000);card('Lighthouse');await w(900);\$('#s-theme [data-v=light]').click();\$('#r-top [data-action=close]').click();await w(400);for(const t of ['La casa azul','雨の町','Lighthouse']){card(t);await w(1100);\$('#r-content p').click();\$('.acts [data-action=settings]').click();const c=__baoCurrent();out.push(c.lang+' '+c.toc.length+' chapters, '+\$('#s-voice-label').textContent+': '+[...\$('#s-voice').options].map(o=>o.text).slice(1,4).join('/'));\$('.scrim').click();\$('#r-top [data-action=close]').click();await w(400)}return out.join(' | ')"
shot 13-cover-finish 13 "$H await w(1000);const c=document.createElement('canvas');c.width=900;c.height=1200;const x=c.getContext('2d');x.fillStyle='#2f6f62';x.fillRect(0,0,900,1200);x.fillStyle='#ffd98a';x.beginPath();x.arc(450,760,260,0,7);x.fill();x.font='600 110px Mitr';x.fillText('La casa azul',110,260);const f=new File([await new Promise(r=>c.toBlob(r))],'c.png',{type:'image/png'});[...document.querySelectorAll('.card')].find(c=>c.textContent.includes('La casa azul')).querySelector('.more').click();const i=\$('#cover-input');i.click=()=>{};\$('[data-a=cover]').click();const d=new DataTransfer();d.items.add(f);i.files=d.files;i.dispatchEvent(new Event('change'));await w(1500);const src=\$('.card img')?.src;card('La casa azul');await w(1200);for(let k=0;k<2;k++){const s=\$('#r-scroll');s.scrollTop=s.scrollHeight;await w(1300);if(!k){\$('.pg-next').click();await w(900)}}await w(2200);return 'cover '+src+' finish '+!!\$('#finish')+' '+(\$('.fin-line')?.textContent)"
shot 14-write 22 "$H await w(1000);\$('#btn-write').click();await w(700);const set=(q,v)=>{\$(q).value=v;\$(q).dispatchEvent(new Event('input'))};set('#w-title','ฝนแรกของเรา');set('#w-author','ตัวอย่าง');const T='เช้าวันนั้นฝนตกเบา ๆ มะลิเปิดหน้าต่างร้านแล้วสูดกลิ่นดินเปียกเข้าเต็มปอด ก่อนจะยกเข่งซาลาเปาใบแรกขึ้นตั้งไฟ';for(let k=0;k<3;k++){k?\$('[data-wact=next]').click():\$('[data-wact=add]').click();await w(300);const g=getSelection();if(!g.rangeCount||!\$('#w-text').contains(g.anchorNode))throw Error('no cursor');const t0=performance.now();for(let j=0;j<14;j++){document.execCommand('insertText',false,T);if(j===1){document.execCommand('insertParagraph');document.execCommand('bold');document.execCommand('insertText',false,'ตัวหนา');document.execCommand('bold')}document.execCommand('insertParagraph')}window.__ms=Math.round((performance.now()-t0)/30);await w(900)}\$('#w-page').scrollTop=0;return 'ms per key '+__ms+' '+\$('#w-ch').value+' '+\$('#w-state').textContent+' '+\$('#w-count').textContent+' '+\$('#w-text').innerHTML.slice(0,40)"
shot 15-write-list 9 "$H await w(1000);\$('.tab[data-tab=write]').click();\$('.card .open').click();await w(700);return \$('#w-total').textContent"
shot 16-export-pdf 15 "$H await w(1000);let n=null;const on=window.bao.on;window.bao.on=e=>{if(e.type==='pdfDone')n=e.pages;on(e)};\$('.tab[data-tab=write]').click();\$('.card .open').click();await w(700);\$('[data-wact=export]').click();await w(500);[...document.querySelectorAll('.menu button')].find(b=>b.textContent.includes('PDF')).click();await w(5000);return 'pdf pages '+n+' '+\$('#toast').textContent"
shot 17-export-epub 12 "$H await w(1000);\$('.tab[data-tab=write]').click();\$('.card .open').click();await w(700);\$('[data-wact=export]').click();await w(500);[...document.querySelectorAll('.menu button')].find(b=>b.textContent.includes('EPUB')).click();await w(3000);return 'epub '+\$('#toast').textContent"
PDFS="const pdf=async t=>{\$('.tab[data-tab=pdf]').click();await w(200);[...document.querySelectorAll('.card')].find(c=>c.querySelector('.t').textContent.trim()===t).querySelector('.open').click();await w(2500)};"
shot 18-pdf-chapters 12 "$H $PDFS await w(1000);await pdf('ร้านซาลาเปา PDF');\$('#pdfview [data-action=toc]').click();await w(700);return \$('#p-toc-list').innerText.replace(/\n/g,' ')"
shot 19-pdf-text 14 "$H $PDFS await w(1000);await pdf('ร้านซาลาเปา PDF');\$('[data-action=text]').click();await w(1800);\$('#r-content p').click();await w(300);const c=__baoCurrent();return c.lang+' '+c.toc.length+' chapters '+\$('#r-content').innerText.slice(0,90)"
shot 20-quote 15 "$H await w(1000);card('ร้านซาลาเปา');await w(1500);const m=\$('mark[data-id]');m.scrollIntoView({block:'center'});m.click();await w(120);\$('mark[data-id]').click();await w(1800);return 'quote '+\$('.q-stage canvas')?.width"
for t in scan scrambled; do
shot 21-$t 70 "$H $PDFS window.confirm=()=>true;await w(1000);await pdf('$t');\$('[data-action=text]').click();const t0=Date.now();await w(400);while(!\$('#busy').hidden&&Date.now()-t0<60000)await w(200);const c=__baoCurrent();return '$t '+(Date.now()-t0)+'ms of '+c.meta.pages+' pages, '+c.meta.mode+' '+c.toc?.length+' chapters: '+c.toc?.map(e=>e.label).join('/')+' | '+\$('#r-content').innerText.slice(0,260)+' | '+\$('#toast').textContent"
done
shot 22-finished 14 "$H await w(1000);for(const t of ['Lighthouse','雨の町']){[...document.querySelectorAll('.card')].find(c=>c.textContent.includes(t)).querySelector('.more').click();await w(300);\$('[data-a=finish]')?.click();await w(900);[...document.querySelectorAll('#finish button')].at(-1)?.click();await w(500)}\$('#btn-done').click();await w(600);return \$('.s-num').textContent+' '+\$('.s-more').textContent"
FREE=1 shot 23-limit 13 "$H await w(1500);const n=document.querySelectorAll('.card').length,l=\$('#btn-unlock').textContent;\$('#btn-add').click();await w(200);\$('#btn-upload').click();await w(5000);return l+' '+\$('.up-line')?.textContent+' / '+\$('#upgrade [data-u=buy]')?.textContent+' / '+\$('.up-once')?.textContent"
find "$(dirname "$DOCS")/tmp/share" -type f -exec cp {} shots/ \; 2>/dev/null || true

# the account, on Firebase's test servers: read a little, then a "new phone" (deleted and installed again) with the same book
if [ -e /tmp/bookbao-test-servers ]; then
  export SIMCTL_CHILD_BAO_TEST_SERVER=127.0.0.1 SIMCTL_CHILD_BAO_TEST_READER=pin@example.com
  shot 24-sign-in 9 "$H await w(1200);\$('#btn-account').click();await w(700);return 'button hidden '+\$('#btn-account').hidden+' '+\$('#account h2').textContent"
  shot 25-signed-in 16 "$H await w(1000);\$('#btn-account').click();await w(300);\$('[data-u=apple]').click();await w(4500);\$('#toast').hidden=true;return \$('.a-who')?.textContent+' '+\$('.a-state')?.textContent"
  xcrun simctl uninstall "$DEV" $ID; xcrun simctl install "$DEV" "$APP"
  shot 26-new-phone 15 "$H await w(1000);const cards=document.querySelectorAll('.card').length;\$('#btn-account').click();await w(300);const out=!!\$('[data-u=apple]');\$('[data-u=apple]')?.click();await w(4500);\$('#toast').hidden=true;return 'cards '+cards+' signed out '+out+' waiting '+document.querySelectorAll('.a-book').length+' '+\$('#btn-done').textContent"
  cp /tmp/books/*.epub "$(xcrun simctl get_app_container "$DEV" $ID data)/Documents/" 2>/dev/null || true
  shot 27-welcome-back 12 "$H await w(4500);const m=JSON.parse(await webkit.messageHandlers.bao.postMessage({name:'allMeta'})).filter(m=>!m.away&&!m.gone);return 'signed in '+\$('#btn-account').classList.contains('on')+' '+\$('#toast').textContent+' | '+m.map(m=>m.type==='draft'?'WRITTEN '+m.title+' '+m.chapters+' chapters '+m.words+' words':m.title+' '+Math.round(m.progress*100)+'% notes '+(m.notes||[]).length).join(', ')"
  shot 29-add 9 "$H await w(1200);\$('#btn-add').click();await w(600);return 'choices '+\$('#add-more').innerText.replace(/\n+/g,' ')"
  xcrun simctl uninstall "$DEV" $ID; xcrun simctl install "$DEV" "$APP"
  unset SIMCTL_CHILD_BAO_TEST_SERVER SIMCTL_CHILD_BAO_TEST_READER
  cp /tmp/books/light.epub "$(xcrun simctl get_app_container "$DEV" $ID data)/Documents/" 2>/dev/null; shot 28-no-account 9 "$H await w(3000);return 'account button hidden: '+\$('#btn-account').hidden+' books '+document.querySelectorAll('.card').length"
fi

# does it always start? Open it again and again, the way people do
bad=0
for i in $(seq 1 40); do
  xcrun simctl terminate "$DEV" $ID 2>/dev/null || true
  SIMCTL_CHILD_BAO_JS="$H card('Lighthouse');return 1" xcrun simctl launch "$DEV" $ID >/dev/null # with a book just opening when it is closed
  sleep $((2 + i % 2))
  xcrun simctl spawn "$DEV" launchctl list 2>/dev/null | grep -q "$ID" || { bad=$((bad + 1)); echo "start $i: the app closed itself"; }
done
echo "starts that failed: $bad of 40"
cp ~/Library/Logs/DiagnosticReports/Bookbao* shots/ 2>/dev/null && echo "crash reports kept" || true
