export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const safeUrl = u => /^https?:\/\//i.test(u) ? esc(u) : '#';
const list = a => `<ul>${(a || []).map(x => `<li>${esc(x)}</li>`).join('') || '<li class="mut">None listed</li>'}</ul>`;
export function renderGuide(g) {
  return `
<p><a href="/">&larr; All guides</a></p>
<h1>${esc(g.app)} OAuth app setup</h1>
<p><span class="badge ${esc(g.difficulty)}">${esc(g.difficulty)}</span>
<span class="tag">${g._origin === 'generated' ? 'generated live by agent' : 'library guide'}</span>
<span class="tag">checked ${esc(g.lastChecked || (g.generatedAt || '').slice(0, 10))}</span></p>
<p>${esc(g.summary)}</p><p class="mut">${esc(g.difficultyWhy)}</p>
<div class="facts">
 <div><small>Hands-on effort</small>${esc(g.time?.handsOn)}</div>
 <div><small>Waiting time (${esc(g.time?.waitingConfidence)})</small>${esc(g.time?.waiting)}</div>
 <div><small>Approval for development</small>${esc(g.approvalRequired?.forDevelopment)}</div>
 <div><small>Approval for production</small>${esc(g.approvalRequired?.forProduction)}</div>
</div>
<h2>What to do, in order</h2>
<ol class="steps">${(g.steps || []).map(s => `<li><b>${esc(s.title)}</b><span class="owner ${esc(s.owner)}">${s.owner === 'agent' ? 'agent can do' : 'you do'}</span><br>${esc(s.detail)}${s.link ? `<br><a href="${safeUrl(s.link)}" target="_blank" rel="noopener">${esc(s.link)}</a>` : ''}</li>`).join('')}</ol>
<h2>Requirements</h2><div class="panel">${list(g.requirements)}</div>
<h2>If you hit a blocker</h2>${(g.blockers || []).map(b => `<div class="panel warn"><b>${esc(b.issue)}</b><br>${esc(b.whatToDo)}</div>`).join('')}
<h2>Agent vs you</h2>
<div class="two"><div class="panel"><b>Agent can do</b>${list(g.agentCanDo)}</div><div class="panel"><b>You must do</b>${list(g.developerMustDo)}</div></div>
<h2>How much to trust this</h2>
<div class="panel"><b>Confirmed by sources</b>${list(g.evidence?.confirmedBySources)}<b>Not tested hands-on</b>${list(g.evidence?.notTested)}<b>Uncertain</b>${list(g.evidence?.uncertain)}</div>
<h2>Sources</h2><div class="panel"><ul>${(g.sources || []).map(s => `<li><a href="${safeUrl(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a> <span class="tag">${esc(s.kind)}</span></li>`).join('')}</ul></div>
<p class="mut">Share this guide: <code>${esc(location.origin)}/g/${esc(g.slug)}</code></p>`;
}
