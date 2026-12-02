import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=new URL('../research/public-coverage/',import.meta.url);
const read=async file=>JSON.parse(await readFile(new URL(file,root),'utf8'));
const [inventory,registry,index,plan,bundles,api]=await Promise.all(['route-inventory.json','case-registry-verified.json','capture-index.json','state-plan.json','bundle-manifest.json','api-manifest.json'].map(read));
const byId=new Map(index.captures.map(c=>[c.id,c]));
const meta=new Map(registry.map(c=>[c.id,c]));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const exclusions=[];
const negativeIds=new Set(['section-updated','section-added']);
const aliases=['trending','popular','top-rated','bingeable','recently-updated','recently-added'];
let digestChecks=0;

for(const capture of index.captures){
  if(!capture.digests)continue;
  for(const [key,file] of [['html',capture.html],['accessibility',capture.accessibility],['screenshot',capture.screenshot]]){
    assert.equal(hash(await readFile(new URL(file,root))),capture.digests[key],`${capture.id} ${key}`);digestChecks++;
  }
  capture.text=await readFile(new URL(capture.accessibility,root),'utf8');
}
for(const record of [...bundles.records,...api.records])if(record.file&&record.sha256){
  assert.equal(hash(await readFile(new URL(record.file,root))),record.sha256,record.file);digestChecks++;
}

function assess(id,expected){
  const c=byId.get(id),m=meta.get(id)??{};
  if(!c)return {id,covered:false,reason:'No capture'};
  const stepsComplete=c.steps?.every(s=>s.status==='completed');
  const hasContent=(c.text??'').trim().length>80;
  const notFound=/- heading "(?:Not [Ff]ound|Series not found)"/.test(c.text??'');
  const final=new URL(c.final_url??'https://chikari.moe/');
  const requested=new URL(c.requested_url??'https://chikari.moe/');
  const authRedirect=final.pathname==='/login'&&requested.pathname!=='/login';
  const expectedError=m.state==='not-found';
  const expectedState=!expected||expected.test(c.text??'');
  const covered=!!(c.digests&&stepsComplete&&hasContent&&!authRedirect&&(!notFound||expectedError)&&expectedState);
  let reason=covered?'Rendered UI observed':!stepsComplete?'Scenario step failed':!hasContent?'Capture occurred before UI rendered':authRedirect?'Authentication redirect':notFound&&!expectedError?'Unexpected not-found page':!expectedState?'Expected state marker was not observed':'Incomplete artifacts';
  if(id==='continue-reading'&&covered)reason='Fresh anonymous history is empty; the actual main element is empty. This does not cover populated history.';
  if(id==='download-detail'&&covered)reason='Observed device-local not-downloaded state; no offline chapters were installed.';
  return {id,covered,reason,evidence_id:c.evidence_id,requested_url:c.requested_url,final_url:c.final_url,html:c.html,accessibility:c.accessibility,screenshot:c.screenshot,viewport:c.viewport};
}

const stateMarkers={
  'search-results':/\/url: \/series\/the-boxer/,
  'search-empty':/No series match these filters\./,
  'search-genres':/menu:[\s\S]*button "Adventure"/,
  'search-types':/menu:[\s\S]*button "OEL"/,
  'search-more-filters':/Minimum Chapters/,
  'search-novels':/searchbox "Search novels/,
  'home-menu':/button "Menu" \[expanded\]/,
  'home-search':/searchbox "Search series/,
  'home-preferences':/heading "Content preferences"/,
  'home-filter':/menu:[\s\S]*Today/,
  'comic-reader-settings':/complementary:[\s\S]*Strip width/,
  'novel-reader-settings':/complementary:[\s\S]*Continuous scroll/,
  'comic-reviews-tab':/heading "Reviews \(6\)"/,
  'novel-reviews-tab':/heading "Reviews \(134\)"/,
  'leaderboard-followers':/Ranked by number of followers/,
  'leaderboard-reading-time':/Ranked by time spent reading/,
  'lists-latest':/heading "User lists"/,
  'community-latest':/tab "Latest" \[selected\]/,
  'series-missing':/heading "Series not found"/,
  'home-mobile':/heading "Trending"/,
  'search-mobile':/searchbox "Search manga/,
  'comic-reader-mobile':/navigation "Reader"/,
  'novel-reader-mobile':/navigation "Reader"[\s\S]*article:/,
  'community-mobile':/heading "Community"/,
};

const publicTemplates=inventory.routes.filter(r=>r.classification==='public-candidate'&&r.template!=='/notifications');
const routeRows=publicTemplates.map(route=>{
  const candidates=registry.filter(c=>c.template===route.template&&!c.boundary&&!c.extra_state&&!negativeIds.has(c.id));
  const assessments=candidates.map(c=>assess(c.id));
  const sample=assessments.find(a=>a.covered)??assessments[0]??{covered:false,reason:'No public sample'};
  return {template:route.template,...sample};
});
const stateRows=plan.states.map(state=>{
  const replacement=registry.find(c=>c.satisfies===state.id);
  return {case_id:state.id,template:state.template,state:state.state,...assess(replacement?.id??state.id,stateMarkers[state.id])};
});
for(const alias of aliases.slice(1))stateRows.push({case_id:'section-'+alias,template:'/[section=section]',state:'legacy section alias: '+alias,...assess('section-'+alias)});

for(const row of inventory.routes){
  if(row.classification==='account-or-staff')exclusions.push({...row,reason:'Shared layout has an explicit user/superuser guard. Representative /profile/bookmarks and /messages redirect to login; /moderation/conversations renders 404.'});
  if(row.classification==='token-bound')exclusions.push({...row,reason:'Verification/reset token required; no invalid token used to stand in for a real account flow.'});
}
exclusions.push({template:'/notifications',classification:'runtime-authentication-boundary',sample:assess('notifications'),reason:'Actual browser capture redirects to /login?next=%2Fnotifications; authenticated notification content is not counted.'});
const capturedRoutes=routeRows.filter(r=>r.covered).length,capturedStates=stateRows.filter(r=>r.covered).length;
const percentage=(n,d)=>Math.round(n/d*10000)/100;
const totals={router_templates:inventory.routes.length,public_ui_templates:routeRows.length,public_templates_covered:capturedRoutes,route_coverage_percent:percentage(capturedRoutes,routeRows.length),selected_states:stateRows.length,states_covered:capturedStates,state_coverage_percent:percentage(capturedStates,stateRows.length),combined_units:routeRows.length+stateRows.length,combined_covered:capturedRoutes+capturedStates,combined_coverage_percent:percentage(capturedRoutes+capturedStates,routeRows.length+stateRows.length),raw_browser_captures:index.captures.length,public_bundle_assets:bundles.records.filter(r=>r.sha256).length,json_api_snapshots:api.records.filter(r=>r.file).length,live_streams_not_retained:api.records.filter(r=>r.excluded==='live-event-stream').length,verified_sha256_checks:digestChecks};
const report={generated_at:new Date().toISOString(),scope:'Public UI route templates and an enumerated set of interface states, as selected by the user. Not a census of every title, chapter, user, or server-only URL.',method:'65 published client route templates, shared-layout guard inspection plus browser boundary probes; complete REA DOM/accessibility/viewport PNG artifacts with matching SHA-256. Blank captures, authentication redirects and unexpected 404s cannot establish public UI coverage.',totals,threshold_met:totals.route_coverage_percent>=90&&totals.state_coverage_percent>=90,routes:routeRows,states:stateRows,exclusions,negative_probes:[...negativeIds].map(id=>({id,reason:'Invalid guessed short alias, rejected by the observed matcher; retained for audit and excluded from positive coverage.',...assess(id)})),superseded:[{id:'search-mobile',replacement:'search-mobile-ready',reason:'Initial capture had only - document. Replacement waits for visible main instead of assuming a fixed delay means readiness.'}],limitations:['Coverage refers to the published frontend router and explicitly enumerated states. Unpublished server-only pages and all combinatorial states remain unknown.','Public, logged-out contexts only. No account creation, login, message posting, voting or private-data access was performed.','Screenshots show the visible viewport. DOM and accessibility snapshots cover the rendered document; they are not a full-page scroll capture.','State-changing form submissions and authenticated success/error flows are not covered.','Anonymous continue-reading and device downloads are captured in their fresh empty states; populated local-history/offline states remain unobserved.','API bodies were fetched separately from observed GET URLs. They are not claimed to be byte-identical to the earlier runtime responses. SSE bodies were intentionally not retained.','291 fetched assets and the guard analysis do not mean all shipped JavaScript executed or was semantically analyzed.','Fetching these source pages does not implement the corresponding pages in the Next.js reconstruction.']};
await writeFile(new URL('coverage.json',root),JSON.stringify(report,null,2));

const rows=entries=>entries.map(r=>`| \`${r.template}\` | ${r.state??'default'} | ${r.covered?'Đạt':'Thiếu'} | ${r.screenshot?`[${r.id}](${r.screenshot})`:'—'} |`).join('\n');
const doc=`# Độ bao phủ fetch giao diện công khai\n\nĐích: https://chikari.moe/ · Ngày: ${report.generated_at}.\n\n**Loại trang: ${capturedRoutes}/${routeRows.length} (${totals.route_coverage_percent}%). Trạng thái bổ sung: ${capturedStates}/${stateRows.length} (${totals.state_coverage_percent}%). Tổng: ${totals.combined_coverage_percent}%.**\n\nMốc 90% được kiểm tra riêng cho loại trang và trạng thái, không chỉ lấy trung bình. Mẫu số xuất phát từ 65 route của entry hiện tại, không phải số URL truyện/chương. 27 route dùng layout tài khoản/staff, 2 route cần token và /notifications thực tế yêu cầu đăng nhập được liệt kê riêng trong coverage.json. Còn 35 template UI truy cập công khai. 29 trạng thái gồm 24 trường hợp trong state-plan.json và 5 biến thể alias ngoài /trending.\n\n[Gallery ảnh và nguồn](index.html) · [Số liệu máy đọc](coverage.json) · [Router gốc](route-inventory.json) · [Manifest tài nguyên](bundle-manifest.json) · [Manifest API](api-manifest.json).\n\n## Kiểm chứng\n\n- ${totals.raw_browser_captures} capture trình duyệt REA; DOM, accessibility, PNG và metadata được lưu trong pages/; Evidence nguyên bản trong captures/.\n- ${totals.public_bundle_assets} JS/CSS/font/entry đã tải từ origin gốc, gồm 279 tài nguyên entry khai báo và các tham chiếu bổ sung. Không thực thi bundle đã tải trong môi trường local.\n- ${totals.json_api_snapshots} JSON snapshot GET công khai; ${totals.live_streams_not_retained} endpoint SSE chỉ giữ metadata, không giữ luồng. Không phát lại POST hoặc endpoint tài khoản.\n- ${totals.verified_sha256_checks} phép kiểm tra SHA-256 đã đạt.\n- REA phân tích tĩnh router và guard: xem route-guard-analysis-complete.evidence.json. Phạm vi tĩnh chỉ gồm 5 file đã chọn, không tuyên bố phân tích toàn bộ code.\n- Capture mobile trống và hai alias /updated, /added trả 404 được giữ nguyên và không tính thành công. Alias đúng /recently-updated, /recently-added được xác nhận từ module catalog và thu riêng.\n\n## Loại trang\n\n| Template | Trạng thái mẫu | Kết quả | Ảnh |\n| --- | --- | --- | --- |\n${rows(routeRows)}\n\n## Trạng thái bổ sung\n\n| Template | Trạng thái | Kết quả | Ảnh |\n| --- | --- | --- | --- |\n${rows(stateRows)}\n\n## Giới hạn\n\n${report.limitations.map(s=>'- '+s).join('\n')}\n\nFetch đã hoàn tất ở phạm vi trên; bản Next.js hiện có chưa tự động được mở rộng thành tất cả các màn hình vừa thu thập.\n`;
await writeFile(new URL('COVERAGE.md',root),doc);
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cards=[...routeRows.map(r=>({...r,group:'Loại trang'})),...stateRows.map(r=>({...r,group:'Trạng thái'}))].map(r=>`<article class="card" data-search="${esc(r.template+' '+(r.state??'')+' '+r.id)}"><a href="${esc(r.screenshot??'#')}"><img src="${esc(r.screenshot??'')}" alt="${esc(r.id)}" loading="lazy"></a><div class="copy"><small>${r.group} · ${r.covered?'Đạt':'Thiếu'}</small><h2>${esc(r.template)}</h2><p>${esc(r.state??'default')}</p><nav><a href="${esc(r.screenshot??'#')}">Ảnh</a><a href="${esc(r.html??'#')}" download>DOM</a><a href="${esc(r.accessibility??'#')}">Accessibility</a><a href="captures/${esc(r.id)}.evidence.json" download>Evidence</a></nav></div></article>`).join('\n');
await writeFile(new URL('index.html',root),`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chikari — hồ sơ fetch</title><style>*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#15181d;color:#f4f7fb}header,main{max-width:1400px;margin:auto;padding:28px}h1{font-size:30px;margin:0 0 8px}header>p{color:#a7b3c5;max-width:900px}a{color:#78b4ea}input{padding:12px 15px;max-width:600px;width:100%;background:#1d2129;color:#f4f7fb;border:1px solid #3a4250;border-radius:9px;font:inherit}input:focus-visible,a:focus-visible{outline:2px solid #78b4ea;outline-offset:4px}.stats{display:flex;gap:20px;flex-wrap:wrap;margin:24px 0}.stat{background:#1d2129;border:1px solid #3a4250;border-radius:12px;padding:16px 22px}.stat strong{font-size:27px;display:block}.stat span{color:#a7b3c5;font-size:13px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:20px}.card{border:1px solid #3a4250;background:#1d2129;border-radius:12px;overflow:hidden;min-width:0}.card img{display:block;width:100%;height:230px;object-fit:cover;object-position:top;background:#101318}.copy{padding:16px}.copy h2{font:600 14px/1.4 ui-monospace,monospace;overflow-wrap:anywhere}.copy p,small{color:#a7b3c5}.copy nav{display:flex;gap:12px;flex-wrap:wrap;font-size:12px}[hidden]{display:none!important}</style></head><body><header><h1>Chikari · hồ sơ fetch công khai</h1><p>Đo theo loại trang và các trạng thái đã lập kế hoạch. Đây là bằng chứng nguồn đã thu thập, không phải danh sách màn hình Next.js đã triển khai.</p><div class="stats"><div class="stat"><strong>${capturedRoutes}/${routeRows.length}</strong><span>Loại trang · ${totals.route_coverage_percent}%</span></div><div class="stat"><strong>${capturedStates}/${stateRows.length}</strong><span>Trạng thái · ${totals.state_coverage_percent}%</span></div><div class="stat"><strong>${totals.public_bundle_assets}</strong><span>JS / CSS / font / entry</span></div><div class="stat"><strong>${totals.json_api_snapshots}</strong><span>JSON API snapshot</span></div></div><p><a href="COVERAGE.md">Báo cáo và giới hạn</a> · <a href="coverage.json">Dữ liệu kiểm chứng</a></p><label for="filter">Tìm template hoặc trạng thái</label><br><input id="filter" type="search" placeholder="Ví dụ: reader, search, mobile…"></header><main class="grid">${cards}</main><script>document.getElementById('filter').addEventListener('input',function(){const q=this.value.toLowerCase();document.querySelectorAll('.card').forEach(card=>card.hidden=!card.dataset.search.toLowerCase().includes(q));});</script></body></html>`);
console.log(JSON.stringify({threshold_met:report.threshold_met,...totals,missing_routes:routeRows.filter(r=>!r.covered),missing_states:stateRows.filter(r=>!r.covered)},null,2));
assert(report.threshold_met,'Public route and selected-state coverage must each reach at least 90%.');
