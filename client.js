/**
 * dsh-manuscript-desk — Client panel v3.
 * Features:
 *   - Drag-and-drop status change between columns
 *   - Urgency banner: due today / overdue / reviewer overdue
 *   - Enlarged centred modal: reviewer panel + grouped emails + progress log
 *   - Per-column sort, global search, tag filter chips
 *   - Polished card design with reviewer status dots
 */
window.__ModuleLoader__.load({
  id: 'dsh-manuscript-desk',
  factory(require) {
    const React = require('react')
    const { createElement: h, useState, useEffect, useCallback, useMemo,
            useRef, useLayoutEffect, useSyncExternalStore, Fragment } = React

    // ── styles ───────────────────────────────────────────────────────────
    const CSS_ID = 'dsh-msd-v4'
    function injectStyles() {
      if (typeof document === 'undefined') return
      // Drop any stale prior version of our stylesheet (HMR / repeated apply).
      const old = document.getElementById('dsh-msd-v3')
      if (old && old !== document.getElementById(CSS_ID)) old.remove()
      let el = document.getElementById(CSS_ID)
      if (!el) {
        el = document.createElement('style')
        el.id = CSS_ID
        document.head.appendChild(el)
      }
      el.textContent = `
/* === dsh-manuscript-desk v3 === */
.msd-modal.ae-dialog{position:fixed;margin:auto;inset:0;max-width:96vw;width:960px;height:min(780px,91vh);max-height:94dvh;padding:0;border:1px solid #8884;color:inherit;font:inherit;font-size:13px;line-height:1.55}
.ae-dialog::backdrop{background:#10192775}
.ae-dialog:not([open]){display:none}
.ae-dialog .msd-modal-top{align-items:center;flex-wrap:wrap}
.ae-dialog .msd-input{max-width:100%;min-width:0}
.ae-dialog select option{color:CanvasText;background:Canvas}
.ae-dialog .msd-btn{font-size:13px;min-height:32px}
.ae-dialog .msd-btn:disabled{opacity:.55;cursor:default}
.ae-dialog :is(button,input,select,textarea):focus-visible{outline:2px solid #4786cd;outline-offset:-2px}
.ae-dialog label{display:block;font-size:12px;margin:6px 0;min-width:0}
.ae-dialog label .msd-input{display:block;width:100%;margin:4px 0}
.ae-dialog input[aria-invalid=true]{border-color:#bc802a}
.ae-split{display:grid;grid-template-columns:300px minmax(0,1fr);min-height:0;flex:1}
.ae-scroll{overflow:auto;min-height:0;overscroll-behavior:contain;padding:12px 20px 20px;overflow-wrap:anywhere}
.ae-catalog{min-height:0;padding:12px;display:flex;flex-direction:column;border-right:1px solid #8884}
.ae-catalog>.msd-input{flex:none}
.ae-catalog .ae-scroll{flex:1;padding:0;margin-top:8px}
.ae-item{display:flex;align-items:center;border-bottom:1px solid #8883;gap:3px;padding:2px}
.ae-item:hover,.ae-item[data-selected=true]{background:#4985cf18}
.ae-item[data-selected=true]{box-shadow:inset 3px 0 #4985cf;font-weight:600}
.ae-item .msd-btn{border:0;text-align:left;padding:6px;white-space:normal}
.ae-item button:first-of-type{flex:1}
.ae-item button:last-child{font-size:18px}
.ae-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:4px 14px;border:none;padding:0;margin:10px 0}
.ae-preview{white-space:pre-wrap;background:#8881;padding:16px;line-height:1.75;font-size:14px;overflow-wrap:anywhere;border:1px solid #8883;border-radius:6px}
.ae-dialog .msd-tabs{gap:3px;padding:4px 12px}
.ae-dialog .msd-tabs button{padding:4px 8px}
.ae-dialog .msd-tabs [role=status]{color:inherit;max-width:100%;overflow-wrap:anywhere}
@media(max-width:690px){
.ae-split{grid-template-columns:minmax(0,1fr);grid-template-rows:216px minmax(240px,1fr)}
.ae-catalog{border-bottom:1px solid #8884;border-right:0;padding:6px 12px}
.ae-dialog .msd-modal-top{padding:8px}
.ae-dialog .msd-modal-top strong{display:none}
.ae-dialog .msd-tabs button{font-size:12px;padding:3px}
.ae-dialog .ae-scroll{padding:8px 12px}
.msd-modal.ae-dialog{overflow:auto}
}

*{box-sizing:border-box}
.msd-tabs,.msd-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.msd-tabs{padding:5px 16px;border-bottom:1px solid #8883}
.msd-tabs button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;border-bottom:2px solid transparent;padding:7px}
.msd-tabs button[aria-pressed=true]{font-weight:600;border-color:#4985cf}
.msd-tabs button:hover,.msd-task:hover{background:#4985cf12}
.msd-work{overflow:auto;min-height:0;flex:1;padding:8px clamp(14px,4vw,48px) 32px;font-variant-numeric:tabular-nums}
.msd-line{padding:14px 0;line-height:1.65;overflow-wrap:anywhere;border:0;border-bottom:1px solid #8883}
.msd-line summary{cursor:pointer;font-weight:600}
.msd-actions{margin-top:8px}
.msd-actions select.msd-input{flex:1 1 160px;min-width:0;width:auto;max-width:min(100%,320px)}
.msd-task-list{max-width:1120px;margin:12px 0}
.msd-day-strip{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;max-width:720px;margin-bottom:10px}
.msd-day-strip button{display:flex;align-items:center;justify-content:center;gap:3px 8px;flex-wrap:wrap;padding:9px 3px;border:1px solid #8885;border-radius:7px;color:inherit;background:transparent;font:inherit;cursor:pointer}
.msd-day-strip button:hover{background:#4985cf16}
.msd-day-strip button[aria-pressed=true]{color:white;background:#185bb6;border-color:#185bb6}
.msd-day-strip button:focus-visible{outline:2px solid #4985cf;outline-offset:2px}
.msd-day-strip small{flex-basis:100%;font-size:12px}
@media(max-width:560px){.msd-day-strip{gap:3px}.msd-day-strip button{font-size:12px;flex-direction:column}.msd-day-strip small{font-size:11px;flex:auto}}
.msd-task-filters,.msd-task-notices{display:flex;flex-wrap:wrap;gap:6px}
.msd-task-filters{margin:12px 0}
.msd-task-pill{display:inline-block;padding:2px 9px;border:1px solid transparent;border-radius:999px;font:inherit;font-size:12px;line-height:1.5;background:#eaedf1;color:#39485b}
.msd-task-pill[data-kind="action"]{background:#e4efff;color:#173f78}
.msd-task-pill[data-kind="reminder"]{background:#fff0d3;color:#714408}
.msd-task-filters button{min-height:32px;cursor:pointer}
.msd-task-filters button:hover{border-color:currentColor}
.msd-task-filters button[aria-pressed=true]{border-color:currentColor;box-shadow:inset 0 0 0 1px currentColor;font-weight:600}
.msd-task-filters button:focus-visible,.msd-task:focus-visible{outline:2px solid #4985cf;outline-offset:2px}
.msd-task-filter-count{margin-inline-start:5px;font-variant-numeric:tabular-nums}
.msd-task-notices+small{margin-top:4px}
.msd-task{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) auto;align-items:center;gap:16px;text-align:left;width:100%;font:inherit;line-height:1.65;background:rgba(128,128,128,.045);border:1px solid #8884;border-radius:9px;padding:13px 16px;margin:8px 0;color:inherit;cursor:pointer;overflow-wrap:anywhere}
.msd-task small,.msd-task strong{display:block}
.msd-task small{font-size:12px;color:var(--dsw-alias-label-secondary,inherit);opacity:.82}
.msd-task strong{font-size:14px}
.msd-task-end{text-align:right;font-variant-numeric:tabular-nums}
.msd-pair{display:flex;justify-content:space-between;max-width:680px}
@media(max-width:640px){.msd-task{grid-template-columns:1fr;gap:6px}.msd-task-end{display:flex;gap:10px;text-align:left}}
.msd-modal .msd-modal-tabs{overflow-x:auto;white-space:nowrap}
@media(max-width:520px){
  .msd-modal .msd-modal-tabs{padding-inline:8px;gap:0}
  .msd-modal .msd-modal-tabs .msd-tab{padding-inline:6px;font-size:12px}
  .msd-modal-tabs .msd-tab-count{display:none}
}
.msd-rv-actions:empty{display:none}
.msd-rv-card .msd-review-text{padding:10px 14px 0;margin:0;line-height:1.6;overflow-wrap:anywhere;white-space:pre-wrap}
.msd-flow{overflow-wrap:anywhere}
.msd-flow p,.msd-flow .msd-line{white-space:pre-wrap;line-height:1.6;margin:8px 0}
.msd-flow summary{cursor:pointer;margin:14px 0 4px}
.msd-flow{container-type:inline-size;--muted:#526175;--accent:#245caa;--line:rgba(83,106,136,.2);--paper:rgba(255,255,255,.78);--tint:rgba(63,124,218,.08)}
body[data-ds-dark-theme] .msd-flow{--muted:#b3bfd1;--accent:#a5c8ff;--line:#ffffff1a;--paper:#2c3039;--tint:#709fff16}
.msd-flow .msd-history-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.msd-flow .msd-history-head>strong{font-size:14px}
.msd-flow>.msd-progress-row{margin-top:14px;padding:12px 14px;background:var(--tint);border-radius:8px;gap:8px 12px}
.msd-flow>.msd-progress-row progress{flex:1 1 80px;max-width:180px}
.msd-flow .msd-btn[aria-expanded=true]{background:var(--tint);border-color:var(--accent);color:var(--accent)}
.msd-flow .msd-right{margin-inline-start:auto}
.msd-flow .msd-history-top{padding:14px 16px;background:var(--tint);border-radius:9px;margin:14px 0}
.msd-flow .msd-verdict{display:block;font-size:17px;line-height:1.5;margin:3px 0}
.msd-flow .msd-caption,.msd-flow .msd-dates,.msd-flow .msd-facts dt{font-size:12px;color:var(--muted)}
.msd-flow .msd-count{font-size:16px;color:var(--accent);font-variant-numeric:tabular-nums}
.msd-flow .msd-dates{display:flex;gap:4px 20px;flex-wrap:wrap;font-variant-numeric:tabular-nums;margin-top:8px}
.msd-flow .msd-dates span{white-space:nowrap}
.msd-flow .msd-facts{display:grid;grid-template-columns:max-content 1fr;gap:8px 18px;line-height:1.7;padding:0 4px;margin:0 0 14px}
.msd-flow .msd-facts dd{margin:0;white-space:pre-wrap;min-width:0}
.msd-flow .msd-history-list{border-top:1px solid var(--line);padding-top:14px;margin-top:14px}
.msd-flow .msd-report{padding:12px 15px;background:var(--paper);border:1px solid var(--line);border-radius:9px;margin:10px 0}
.msd-flow .msd-report-text{line-height:1.75;white-space:pre-wrap;margin-top:10px}
.msd-flow .msd-recommend{font-size:12px;font-weight:600;color:var(--accent)}
.msd-flow .msd-recommend[data-v="大修"]{color:#94530b}
body[data-ds-dark-theme] .msd-flow .msd-recommend[data-v="大修"]{color:#ffc57e}
.msd-flow .msd-thread summary{color:var(--accent);font-size:12px;margin:10px 0 0}
.msd-flow .msd-thread[open] summary{margin-bottom:8px}
.msd-flow .msd-thread .msd-email-row{flex-wrap:wrap}
.msd-flow .msd-thread .msd-email-subj{flex-basis:160px;white-space:normal}
.msd-flow .msd-settings{margin:12px 0;padding:12px;background:var(--paper);border:1px solid var(--line);border-radius:9px}
.msd-flow .msd-settings textarea{min-height:68px;resize:vertical}
.msd-flow .msd-settings .msd-form-grid{align-items:start}
.msd-flow .msd-settings label{margin:0}
.msd-flow .msd-settings label:nth-child(n+3){grid-column:1/-1}
.msd-flow .msd-form-grid>*{min-width:0}
.msd-flow .msd-input{min-width:0}
@container(max-width:480px){.msd-flow .msd-form-grid{grid-template-columns:1fr}.msd-flow .msd-facts{grid-template-columns:1fr;gap:4px}.msd-flow .msd-round-tabs{order:3;width:100%}.msd-flow .msd-report{padding:10px}}
.msd-flow label{display:block;margin:10px 0}
.msd-flow .msd-input{display:block;width:100%;margin-top:5px;box-sizing:border-box}
.msd-flow-confirm{padding:12px;margin-top:10px;border-left:3px solid #5488dc;background:#5488dc10}
.msd-progress-row,.msd-round-tabs,.msd-rv-actions{display:flex;flex-wrap:wrap;align-items:center;gap:7px;font-variant-numeric:tabular-nums}
.msd-progress-row progress{accent-color:#4385dc;width:90px;height:9px}
.msd-flow button[aria-pressed=true]{background:#477bd425;border-color:#588bd9}
.msd-rv-actions{padding:8px 14px}
.msd-rv-actions strong{color:#b54b16}
body[data-ds-dark-theme] .msd-rv-actions strong{color:#ffbd7e}
.msd-modal .msd-rv-head,.msd-modal .msd-sec-head-row{flex-wrap:wrap}
.msd-modal .msd-errbar{position:sticky;top:0;z-index:2}
body[data-ds-dark-theme] .msd-modal .msd-rv-status[data-s="已回稿"]{color:#80e3ab}
body[data-ds-dark-theme] .msd-modal .msd-rv-status[data-s="已接受"]{color:#96c4ff}
body[data-ds-dark-theme] .msd-modal .msd-rv-status[data-s="已拒绝"]{color:#ff9b97}
body[data-ds-dark-theme] .msd-modal .msd-rv-status[data-s="逾期"]{color:#ffbc72}
body[data-ds-dark-theme] .msd-modal :is(.msd-rv-status[data-s="邀请中"],.msd-rv-dates,.msd-rv-empty,.msd-fl,.msd-tab:not(.active),.msd-rv-affil){color:#bdc3d1}
.msd-analysis{max-width:1000px;margin:16px auto;line-height:1.6;overflow-wrap:anywhere}
.msd-analysis h2,.msd-analysis h3{margin:0 auto 0 0}
.msd-analysis-line,.msd-analysis-filter,.msd-analysis-change{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.msd-analysis-line>*{min-width:0}
.msd-analysis{container-type:inline-size}
@container (max-width:650px){
  .msd-proposal{padding:12px}
  .msd-proposal>.msd-analysis-line:first-child>strong:first-of-type,.msd-analysis-queue span[data-copy]{flex:1 1 100%!important;order:4}
  .msd-proposal>.msd-analysis-line:first-child>.msd-muted{margin-left:auto}
}
.msd-analysis .msd-muted{opacity:.74;font-size:12px}
.msd-analysis-link,.msd-analysis-filter button{background:none;border:0;font:inherit;color:inherit;cursor:pointer;padding:0}
.msd-analysis-link{font-weight:600;color:#518ee1}
.msd-analysis-link:hover{text-decoration:underline}
.msd-analysis-queue{padding:0 14px;background:#8080800b;border:1px solid #8884;border-radius:8px;max-height:215px;overflow:auto}
.msd-analysis-queue>div{padding:10px 0}
.msd-analysis-queue>div+div{border-top:1px solid #8883}
.msd-analysis-filter{margin:10px 0 16px;border-bottom:1px solid #8884;gap:16px}
.msd-analysis-filter button{padding:6px 0;border-bottom:2px solid transparent}
.msd-analysis-filter button[aria-pressed=true]{font-weight:600;border-color:#4985cf}
.msd-proposal{padding:16px 20px;border:1px solid #8884;border-left:3px solid #4985cf;border-radius:9px;margin-bottom:14px;background:#8881}
.msd-proposal[data-state="已接受"]{border-left-color:#399669}
.msd-proposal:is([data-state="已拒绝"],[data-state="失效"]){border-left-color:#8888}
.msd-analysis-change{font-size:15px;margin:12px 0;padding:10px 12px;background:#4985cf12;border-radius:6px}
.msd-analysis-change strong{margin-right:12px}
.msd-analysis-reason{display:grid;grid-template-columns:4em minmax(0,1fr);gap:6px}
.msd-analysis-sources{font-size:12px;margin-top:10px}
.msd-analysis-sources summary{cursor:pointer;font-weight:600}
.msd-analysis-sources>div{display:grid;gap:3px;margin-top:6px;padding:8px 12px;border-left:2px solid #4985cf80;background:#4985cf0b}
.msd-analysis-foot{border-top:1px solid #8883;margin-top:12px;padding-top:12px}
.msd-analysis-foot details{margin-right:auto;font-size:12px;cursor:pointer}
.msd-copy-feedback{position:fixed;bottom:36px;left:50%;transform:translateX(-50%);padding:8px 16px;background:#26354a;color:white;border-radius:8px;z-index:2147483647;pointer-events:none}
.msd-root{display:flex;flex-direction:column;height:100%;width:100%;max-width:100%;min-width:0;overflow:hidden;font-size:13px;color:var(--dsw-alias-label-primary,inherit);font-family:inherit}

/* toolbar */
.msd-toolbar{display:flex;align-items:center;gap:8px;padding:10px 16px 6px;flex-shrink:0;flex-wrap:wrap;min-width:0;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.12))}
.msd-logo{font-size:14px;font-weight:700;display:flex;align-items:center;gap:5px;white-space:nowrap}
.msd-logo svg{opacity:.8}
.msd-toolbar-right{display:flex;align-items:center;gap:6px;margin-left:auto;flex-wrap:wrap;min-width:0;justify-content:flex-end}
.msd-btn{font:inherit;font-size:11.5px;padding:4px 11px;border-radius:6px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:transparent;color:inherit;white-space:nowrap;transition:all .12s}
.msd-btn:hover{background:rgba(128,128,128,.1);border-color:var(--dsw-alias-border-l3,rgba(128,128,128,.5))}
.msd-btn.primary{background:#1a73e8;border-color:#1a73e8;color:#fff}
.msd-btn.primary:hover{background:#1557b0}
.msd-btn.danger:hover{background:rgba(220,38,38,.08);border-color:#fca5a5;color:#dc2626}
.msd-btn.danger-solid{background:#dc2626;border-color:#dc2626;color:#fff}
.msd-btn.danger-solid:hover{background:#b91c1c;border-color:#b91c1c}
.msd-search{font:inherit;font-size:12px;padding:4px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:var(--dsw-alias-bg-inset,rgba(128,128,128,.07));color:inherit;outline:none;width:160px;transition:border-color .12s}
.msd-search:focus{border-color:#1a73e8;width:200px}

/* filter bar */
.msd-filterbar{display:flex;align-items:center;gap:5px;padding:4px 16px;flex-shrink:0;flex-wrap:wrap;min-height:28px}
.msd-filterbar:empty{display:none}
.msd-topfilters{display:flex;align-items:center;gap:12px;padding:6px 16px 4px;flex-shrink:0;flex-wrap:wrap;min-width:0}
.msd-tag-filter{display:flex;align-items:center;gap:5px;flex:1 1 320px;min-width:0;flex-wrap:wrap}
.msd-deadline-filter{display:flex;align-items:center;gap:4px;flex:0 1 auto;min-width:0;flex-wrap:wrap;padding:3px 8px;border-radius:8px;border:1px solid rgba(217,119,6,.18);background:rgba(217,119,6,.055);color:#b45309}
.msd-deadline-filter .msd-filter-label{color:inherit;opacity:.85}
.msd-deadline-filter .msd-date-input{width:108px;padding:2px 6px;font-size:11px;border-color:rgba(217,119,6,.24);background:rgba(217,119,6,.04);color:inherit}
.msd-deadline-filter .msd-date-input:focus{border-color:#d97706}
.msd-chip.warm{color:inherit;border-color:rgba(217,119,6,.24);background:transparent}
.msd-chip.warm:hover{border-color:rgba(217,119,6,.55);color:inherit}
.msd-chip.warm.active{background:#d97706;border-color:#d97706;color:#fff}
.msd-chip-count{font-size:9.5px;opacity:.78;margin-left:4px;font-variant-numeric:tabular-nums}
.msd-filter-empty{font-size:10.5px;color:var(--dsw-alias-label-secondary,gray);opacity:.65;white-space:nowrap}
body[data-ds-dark-theme] .msd-deadline-filter{color:#f59e0b}
.msd-filter-label{font-size:10.5px;color:var(--dsw-alias-label-secondary,gray);white-space:nowrap}
.msd-chip{font-size:11px;padding:2px 8px;border-radius:999px;cursor:pointer;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));background:transparent;color:var(--dsw-alias-label-secondary,gray);transition:all .1s;user-select:none}
.msd-chip:hover{border-color:var(--dsw-alias-border-l3,rgba(128,128,128,.5));color:inherit}
.msd-chip.active{background:#1a73e8;border-color:#1a73e8;color:#fff}

/* board */
.msd-board{display:flex;gap:12px;width:100%;min-width:0;overflow-x:auto;padding:8px 16px 12px;flex:1;min-height:0;align-items:stretch}
.msd-board::-webkit-scrollbar{height:5px}
.msd-board::-webkit-scrollbar-thumb{background:rgba(128,128,128,.2);border-radius:3px}

/* column */
.msd-col{display:flex;flex-direction:column;position:relative;min-width:200px;flex:1 0 200px;max-width:560px;min-height:0;height:100%;border-radius:9px;background:var(--dsw-alias-bg-inset,rgba(128,128,128,.05));overflow:visible;transition:outline .1s}
.msd-col.drag-over{outline:2px solid #1a73e8;outline-offset:-2px}
.msd-col.resizing{outline:2px solid rgba(26,115,232,.55);outline-offset:-2px}
.msd-col-head{display:flex;align-items:center;gap:5px;padding:9px 11px 6px;font-size:11.5px;font-weight:700;user-select:none;position:sticky;top:0;z-index:1;background:inherit;flex-shrink:0;border-radius:11px 11px 0 0}
.msd-col-resizer{position:absolute;top:0;right:-12px;bottom:0;width:12px;cursor:col-resize;z-index:4;display:flex;align-items:center;justify-content:center;touch-action:none}
.msd-col-resizer::after{content:'';width:2px;height:42px;border-radius:2px;background:rgba(128,128,128,.45);opacity:0;transition:opacity .12s,background .12s}
.msd-col:hover .msd-col-resizer::after,.msd-col.resizing .msd-col-resizer::after{opacity:.55}
.msd-col-resizer:hover::after{opacity:1;background:#1a73e8}
.msd-col-head[data-s="录用"]{color:#15803d}
.msd-col-head[data-s="退稿"]{color:#b91c1c}
.msd-col-head[data-s="外审"]{color:#b45309}
.msd-col-head[data-s="终审"]{color:#6d28d9}
.msd-col-head[data-s="返修"]{color:#0369a1}
.msd-col-count{font-size:10px;opacity:.6;font-weight:400}
.msd-col-sort{margin-left:auto;font-size:9.5px;cursor:pointer;padding:1px 5px;border-radius:4px;opacity:.5;transition:opacity .1s;background:rgba(128,128,128,.1)}
.msd-col-sort:hover{opacity:1}
.msd-col-body{padding:4px 8px 8px;flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column}
.msd-col-body>*{flex-shrink:0}
.msd-col-body::-webkit-scrollbar{width:4px}
.msd-col-body::-webkit-scrollbar-thumb{background:rgba(128,128,128,.2);border-radius:2px}
.msd-col-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:120px;padding:16px 8px;text-align:center;font-size:11px;color:var(--dsw-alias-label-secondary,gray);opacity:.7}
.msd-col-empty-title{font-size:11.5px;font-weight:600;opacity:.9}
.msd-col-empty-sub{font-size:10px;opacity:.7}
.msd-col-drop-hint{height:4px;border-radius:2px;background:#1a73e8;opacity:0;transition:opacity .1s;margin-bottom:5px}
.msd-col.drag-over .msd-col-drop-hint{opacity:1}

/* card */
.msd-card{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.18));border-radius:8px;padding:9px 10px;margin-bottom:6px;cursor:grab;background:var(--dsw-alias-bg-module-platform,var(--dsw-bg,transparent));transition:all .1s;position:relative;overflow:hidden}
.msd-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--status-color,rgba(128,128,128,.3));border-radius:3px 0 0 3px}
.msd-card[data-s="初审"]{--status-color:#3b82f6}
.msd-card[data-s="外审"]{--status-color:#f59e0b}
.msd-card[data-s="返修"]{--status-color:#0ea5e9}
.msd-card[data-s="终审"]{--status-color:#8b5cf6}
.msd-card[data-s="录用"]{--status-color:#22c55e}
.msd-card[data-s="退稿"]{--status-color:#ef4444}
.msd-card:hover{border-color:rgba(26,115,232,.4);box-shadow:0 2px 8px rgba(26,115,232,.1);transform:translateY(-1px)}
.msd-card.dragging{opacity:.4;cursor:grabbing;transform:scale(.97)}
.msd-card-id{font-size:9.5px;color:var(--dsw-alias-label-secondary,gray);font-variant-numeric:tabular-nums;margin-bottom:1px}
.msd-card-title{font-size:12.5px;font-weight:600;word-break:break-word;line-height:1.35;margin-bottom:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.msd-card-authors{font-size:10.5px;color:var(--dsw-alias-label-secondary,gray);margin-bottom:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.msd-card-journal{font-size:10.5px;color:var(--dsw-alias-label-secondary,gray);margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.msd-card-due{font-size:10.5px;padding:1px 5px;border-radius:4px;display:inline-block;margin-bottom:3px}
.msd-card-due[data-ov="1"]{background:rgba(220,38,38,.1);color:#dc2626;font-weight:600}
.msd-card-due[data-today="1"]{background:rgba(217,119,6,.13);color:#b45309;font-weight:600}
.msd-card-due[data-ov="0"]{color:var(--dsw-alias-label-secondary,gray)}
.msd-card-rv-ov{font-size:9.5px;padding:1px 5px;border-radius:4px;background:rgba(245,158,11,.13);color:#b45309;white-space:nowrap}
.msd-card-foot{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:4px}
.msd-tag{font-size:9.5px;padding:1px 6px;border-radius:3px;background:rgba(128,128,128,.1);color:var(--dsw-alias-label-secondary,gray)}
.msd-tag.active{background:rgba(26,115,232,.12);color:#1a73e8}
.msd-rv-dots{display:flex;gap:3px;margin-left:auto;align-items:center}
.msd-rv-dot{width:7px;height:7px;border-radius:50%;border:1px solid rgba(128,128,128,.2)}
.msd-rv-dot[data-s="已回稿"]{background:#22c55e;border-color:#22c55e}
.msd-rv-dot[data-s="已接受"]{background:#3b82f6;border-color:#3b82f6}
.msd-rv-dot[data-s="邀请中"]{background:rgba(128,128,128,.3)}
.msd-rv-dot[data-s="已拒绝"]{background:#ef4444;border-color:#ef4444}
.msd-rv-dot[data-s="逾期"]{background:#f59e0b;border-color:#f59e0b}
.msd-email-ct{font-size:10px;color:var(--dsw-alias-label-secondary,gray)}

/* modal */
.msd-overlay{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:300;display:flex;align-items:center;justify-content:center;animation:msd-fi .12s ease}
.msd-overlay-top{z-index:340}
@keyframes msd-fi{from{opacity:0}to{opacity:1}}
.msd-modal{background:var(--dsw-alias-bg-elevated,var(--dsw-bg-elevated,#fff));border-radius:12px;width:720px;max-width:96vw;max-height:88vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 12px 48px rgba(0,0,0,.24);animation:msd-su .15s ease}
@keyframes msd-su{from{transform:translateY(20px);opacity:0}to{transform:none;opacity:1}}
body[data-ds-dark-theme] .msd-modal{background:#1a1c23}
.msd-modal-top{display:flex;align-items:flex-start;gap:12px;padding:16px 20px 12px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.12));flex-shrink:0}
.msd-modal-title-block{flex:1;min-width:0}
.msd-modal-id{font-size:10.5px;color:var(--dsw-alias-label-secondary,gray);margin-bottom:3px;font-variant-numeric:tabular-nums}
.msd-modal-title{font-size:16px;font-weight:700;overflow-wrap:anywhere;line-height:1.3}
.msd-modal-journal{font-size:12px;color:var(--dsw-alias-label-secondary,gray);margin-top:2px}
.msd-modal-close{font-size:18px;line-height:1;cursor:pointer;padding:3px 8px;border:none;background:none;color:var(--dsw-alias-label-secondary,gray);border-radius:6px;flex-shrink:0;margin-top:-3px}
.msd-modal-close:hover{background:rgba(128,128,128,.15);color:inherit}
.msd-modal-meta{display:flex;gap:8px;padding:8px 20px;flex-shrink:0;flex-wrap:wrap;align-items:center;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.1))}
.msd-status-sel{font:inherit;font-size:12.5px;padding:4px 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:var(--dsw-alias-bg-inset,rgba(128,128,128,.07));color:inherit;cursor:pointer}
.msd-meta-pill{font-size:11.5px;padding:3px 10px;border-radius:6px;background:var(--dsw-alias-bg-inset,rgba(128,128,128,.08));color:var(--dsw-alias-label-secondary,gray)}
.msd-meta-pill[data-ov="1"]{background:rgba(220,38,38,.1);color:#dc2626;font-weight:600}
.msd-modal-tabs{display:flex;gap:2px;padding:0 20px;flex-shrink:0;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.12));background:var(--dsw-alias-bg-elevated,var(--dsw-bg-elevated,#fff));position:sticky;top:0;z-index:3}
body[data-ds-dark-theme] .msd-modal-tabs{background:#1a1c23}
.msd-tab{font:inherit;font-size:12.5px;padding:9px 12px;border:none;background:none;cursor:pointer;color:var(--dsw-alias-label-secondary,gray);border-bottom:2px solid transparent;margin-bottom:-1px;transition:all .12s;display:inline-flex;align-items:center;gap:5px}
.msd-tab:hover{color:inherit;background:rgba(128,128,128,.06);border-radius:6px 6px 0 0}
.msd-tab.active{color:#1a73e8;border-bottom-color:#1a73e8;font-weight:600}
.msd-tab-count{font-size:10px;padding:0 5px;border-radius:999px;background:rgba(128,128,128,.15);color:var(--dsw-alias-label-secondary,gray);font-variant-numeric:tabular-nums;line-height:16px}
.msd-tab.active .msd-tab-count{background:rgba(26,115,232,.15);color:#1a73e8}
.msd-modal-body{flex:1;overflow-y:auto;padding:12px 20px 20px;position:relative;scroll-behavior:smooth}
.msd-modal-body::-webkit-scrollbar{width:5px}
.msd-modal-body::-webkit-scrollbar-thumb{background:rgba(128,128,128,.2);border-radius:3px}

/* stacked sections: lighter-than-modal backgrounds to separate parts */
.msd-sec{margin-bottom:12px;padding:12px 14px;border-radius:10px;background:var(--msd-sec-bg,rgba(128,128,128,.07));border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.1))}
body[data-ds-dark-theme] .msd-sec{background:rgba(255,255,255,.045);border-color:rgba(255,255,255,.06)}
.msd-sec-head{display:flex;align-items:center;gap:6px;margin-bottom:10px}
.msd-sec-icon{font-size:12px;opacity:.85}
.msd-sec-name{font-size:12px;font-weight:700;letter-spacing:.02em}
.msd-sec-count{font-size:10px;padding:0 6px;border-radius:999px;background:rgba(128,128,128,.15);color:var(--dsw-alias-label-secondary,gray);line-height:16px;font-variant-numeric:tabular-nums}
.msd-sec-sub{font-weight:400}
.msd-sec-tags{margin-top:10px}
.msd-empty{font-size:11.5px;color:var(--dsw-alias-label-secondary,gray);padding:4px 0;opacity:.85}
.msd-info-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}
.msd-info-cell{padding:7px 10px;border-radius:8px;background:rgba(128,128,128,.06);border:1px solid rgba(128,128,128,.08)}
body[data-ds-dark-theme] .msd-info-cell{background:rgba(255,255,255,.04);border-color:rgba(255,255,255,.05)}
.msd-rv-empty{font-size:11px;color:gray;padding-top:4px}

/* reviewer panel */
.msd-rv-list{display:flex;flex-direction:column;gap:10px}
.msd-rv-card{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.18));border-radius:9px;overflow:hidden}
.msd-rv-head{display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--dsw-alias-bg-inset,rgba(128,128,128,.04))}
.msd-rv-name{font-size:13px;font-weight:600;flex:1;min-width:0}
.msd-rv-affil{overflow-wrap:anywhere;font-size:11px;color:var(--dsw-alias-label-secondary,gray);margin-top:1px}
.msd-rv-status{font-size:11px;padding:2px 8px;border-radius:5px;white-space:nowrap;font-weight:500}
.msd-rv-status[data-s="已回稿"]{background:rgba(34,197,94,.12);color:#15803d}
.msd-rv-status[data-s="已接受"]{background:rgba(59,130,246,.12);color:#1d4ed8}
.msd-rv-status[data-s="邀请中"]{background:rgba(128,128,128,.1);color:gray}
.msd-rv-status[data-s="已拒绝"]{background:rgba(239,68,68,.1);color:#b91c1c}
.msd-rv-status[data-s="逾期"]{background:rgba(245,158,11,.12);color:#b45309}
.msd-rv-dates{display:flex;gap:16px;padding:6px 14px 0;font-size:11px;color:var(--dsw-alias-label-secondary,gray)}
.msd-rv-emails{padding:6px 14px 10px}
.msd-rv-email-row{display:flex;align-items:center;gap:6px;padding:4px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.08));font-size:11.5px}
.msd-rv-email-row:first-child{border-top:none}
.msd-rv-add-btn{margin-top:10px}

/* email section */
.msd-email-sec{margin-bottom:16px}
.msd-email-sec-title{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary,gray);margin-bottom:7px;display:flex;align-items:center;gap:6px}
.msd-email-row{display:flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.15));border-radius:7px;margin-bottom:5px;font-size:12px;transition:border-color .1s}
.msd-email-row:hover{border-color:rgba(26,115,232,.35)}
.msd-dir{font-size:9.5px;padding:2px 6px;border-radius:4px;white-space:nowrap;font-weight:500}
.msd-dir.in{background:rgba(59,130,246,.1);color:#1d4ed8}
.msd-dir.out{background:rgba(34,197,94,.1);color:#15803d}
.msd-email-subj{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.msd-email-meta{font-size:10.5px;color:var(--dsw-alias-label-secondary,gray);white-space:nowrap}

/* progress log */
.msd-log{font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word;padding:10px 12px;background:var(--dsw-alias-bg-inset,rgba(128,128,128,.05));border-radius:7px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.1))}

/* field labels */
.msd-field{margin-bottom:12px}
.msd-fl{font-size:10.5px;color:var(--dsw-alias-label-secondary,gray);margin-bottom:3px;font-weight:500;text-transform:uppercase;letter-spacing:.04em}
.msd-fv{font-size:13px}
.msd-two-col{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:500px){.msd-two-col{grid-template-columns:1fr}}

/* tags row */
.msd-tags-row{display:flex;gap:5px;flex-wrap:wrap;margin-top:4px}

/* skeleton */
.msd-skel{border-radius:6px;background:rgba(128,128,128,.1);animation:msd-pulse 1.4s infinite}
@keyframes msd-pulse{0%,100%{opacity:.5}50%{opacity:.9}}

/* sidebar icon */
.msd-pglyph{display:inline-flex;align-items:center}
.msd-picon{position:relative;display:inline-flex}
.msd-pbadge{position:absolute;top:-5px;right:-8px;min-width:13px;height:13px;padding:0 3px;border-radius:7px;background:#1a73e8;color:#fff;font-size:9px;line-height:13px;text-align:center;font-variant-numeric:tabular-nums;pointer-events:none}
.msd-pstats{position:absolute;right:9px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;gap:3px;font-size:10px;color:var(--dsw-alias-label-secondary,gray);font-variant-numeric:tabular-nums;white-space:nowrap;cursor:help}

/* === v4 polish === */
.msd-modal{width:780px;border-radius:14px}
body[data-ds-dark-theme] .msd-modal{background:#1b1e26;border:1px solid rgba(255,255,255,.07)}
.msd-modal-top{padding:18px 22px 14px;border-bottom:1px solid rgba(128,128,128,.14)}
.msd-modal-title{font-size:17px;letter-spacing:-.01em}
.msd-modal-meta{padding:10px 22px;gap:8px}
.msd-modal-tabs{padding:8px 22px 0;gap:4px;border-bottom:1px solid rgba(128,128,128,.12)}
.msd-tab{border-radius:8px 8px 0 0;padding:8px 13px;font-size:12.5px}
.msd-tab.active{background:rgba(26,115,232,.12);border-bottom-color:transparent}
.msd-tab.active .msd-tab-count{background:rgba(26,115,232,.22);color:#7ab0ff}
body[data-ds-dark-theme] .msd-tab.active{color:#7ab0ff}
.msd-modal-body{padding:16px 22px 22px}
.msd-sec{padding:16px 16px 14px;border-radius:12px;border:1px solid rgba(128,128,128,.12);background:rgba(128,128,128,.07)}
body[data-ds-dark-theme] .msd-sec{background:rgba(255,255,255,.042);border-color:rgba(255,255,255,.065)}
.msd-sec-head{margin-bottom:12px;gap:7px}
.msd-sec-head::before{content:'';width:3px;height:14px;border-radius:2px;background:#4c8dff;opacity:.85}
.msd-sec-name{font-size:13px;font-weight:700}
.msd-sec-count{font-size:10.5px;padding:1px 7px;background:rgba(255,255,255,.07)}
body[data-ds-dark-theme] .msd-sec-count{background:rgba(255,255,255,.08);color:#a8adb8}
.msd-info-grid{gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.msd-info-cell{padding:10px 12px;border-radius:10px;background:rgba(128,128,128,.06);border:1px solid rgba(128,128,128,.1)}
body[data-ds-dark-theme] .msd-info-cell{background:rgba(255,255,255,.03);border-color:rgba(255,255,255,.055)}
.msd-fl{font-size:10px;letter-spacing:.07em;margin-bottom:4px;opacity:.8}
.msd-fv{font-size:13.5px;font-weight:500;line-height:1.45}
.msd-tag{padding:2px 9px;border-radius:999px;font-size:10.5px;background:rgba(128,128,128,.12)}
body[data-ds-dark-theme] .msd-tag{background:rgba(255,255,255,.07);color:#b9bec9}
.msd-email-row{padding:9px 12px;border-radius:9px;background:rgba(128,128,128,.05);border:1px solid rgba(128,128,128,.1);margin-bottom:6px}
body[data-ds-dark-theme] .msd-email-row{background:rgba(255,255,255,.028);border-color:rgba(255,255,255,.05)}
.msd-email-row:hover{border-color:rgba(76,141,255,.45);background:rgba(76,141,255,.06)}
.msd-email-sec{margin-bottom:12px}
.msd-email-sec-title{margin-bottom:8px;font-size:11.5px}
.msd-log{background:rgba(128,128,128,.05);border:1px solid rgba(128,128,128,.1);border-radius:10px;padding:12px 14px;line-height:1.75;font-size:12px}
body[data-ds-dark-theme] .msd-log{background:rgba(0,0,0,.18);border-color:rgba(255,255,255,.05)}
.msd-rv-card{border-radius:11px;border-color:rgba(128,128,128,.14)}
body[data-ds-dark-theme] .msd-rv-card{border-color:rgba(255,255,255,.06)}
.msd-rv-head{padding:11px 14px;background:rgba(128,128,128,.06)}
body[data-ds-dark-theme] .msd-rv-head{background:rgba(255,255,255,.035)}
.msd-col{border-radius:11px;padding:0 0 2px}
body[data-ds-dark-theme] .msd-col{background:rgba(255,255,255,.03)}
.msd-col-head{padding:10px 11px 7px;font-size:12px}
.msd-card{padding:10px 11px;border-radius:10px}
body[data-ds-dark-theme] .msd-card{background:rgba(255,255,255,.045);border-color:rgba(255,255,255,.06)}
.msd-card:hover{box-shadow:0 3px 12px rgba(0,0,0,.22)}

/* query + status manager */
.msd-date-input{font:inherit;font-size:11.5px;padding:3px 7px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:var(--dsw-alias-bg-inset,rgba(128,128,128,.07));color:inherit;outline:none;color-scheme:light dark}
.msd-date-input:focus{border-color:#1a73e8}
.msd-input{font:inherit;font-size:12.5px;padding:6px 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.3));background:var(--dsw-alias-bg-inset,rgba(128,128,128,.07));color:inherit;outline:none;flex:1}
.msd-input:focus{border-color:#1a73e8}
.msd-sec-head-row{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.msd-sec-head-row .msd-sec-head{margin-bottom:0;flex:1}
.msd-form-card{padding:10px 12px;border-radius:9px;background:rgba(128,128,128,.06);border:1px solid rgba(128,128,128,.12)}
.msd-form-err{font-size:11.5px;color:#dc2626;margin-bottom:8px}
.msd-delete-target{padding:9px 11px;border-radius:8px;background:rgba(220,38,38,.06);border:1px solid rgba(220,38,38,.16)}
.msd-delete-note{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary,gray);margin-top:10px}
.msd-modal-footer{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:12px 22px 16px;border-top:1px solid rgba(128,128,128,.12);flex-shrink:0}
.msd-note-row{display:flex;align-items:center;gap:8px}
.msd-note-row .msd-input{min-width:0}
body[data-ds-dark-theme] .msd-form-card{background:rgba(255,255,255,.03);border-color:rgba(255,255,255,.06)}
.msd-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.msd-period{min-width:0;margin:8px 0 14px;padding:0;border:0}
.msd-period legend{font-weight:600;font-size:13px;padding:0}
.msd-period .msd-actions{gap:6px}
.msd-period .msd-btn{font-size:12px;padding:6px 10px}
.msd-period .msd-btn[aria-pressed=true]{background:#185bb6;color:#fff;border-color:#185bb6}
.msd-period label{display:inline-flex;align-items:center;gap:6px;font-size:12px}
.msd-period input.msd-input{width:auto;flex:none}
.msd-period input[type=number]{width:85px}
body[data-ds-dark-theme] .msd-period input{color-scheme:dark}
.msd-period :focus-visible{outline:2px solid #4985cf;outline-offset:2px}
.msd-period small{display:block;margin-top:8px;line-height:1.6;font-size:12px;font-variant-numeric:tabular-nums}
.msd-card-dates{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:11px;font-variant-numeric:tabular-nums;margin:4px 0}
@media(max-width:520px){.msd-form-grid{grid-template-columns:1fr}}
.msd-status-row{display:flex;align-items:center;gap:8px;margin-bottom:7px}
.msd-status-row .msd-input{min-width:0}
.msd-status-count{font-size:11px;color:var(--dsw-alias-label-secondary,gray);white-space:nowrap;font-variant-numeric:tabular-nums}
.msd-migrate-box{margin-top:14px;padding:10px 12px;border-radius:9px;background:rgba(217,119,6,.08);border:1px solid rgba(217,119,6,.22)}
.msd-migrate-title{font-size:12px;font-weight:700;color:#b45309;margin-bottom:3px}
.msd-migrate-hint{font-size:11px;color:var(--dsw-alias-label-secondary,gray);line-height:1.5;margin-bottom:8px}
.msd-migrate-row{display:flex;align-items:center;gap:7px;margin-top:6px}
.msd-migrate-from{font-size:11.5px;white-space:nowrap}
.msd-migrate-arrow{color:var(--dsw-alias-label-secondary,gray)}
.msd-migrate-warn{font-size:11px;color:#dc2626}
.msd-mail-info{padding:10px 12px;border-radius:9px;background:rgba(128,128,128,.06);border:1px solid rgba(128,128,128,.12)}
.msd-mail-line{font-size:12px;line-height:1.6;word-break:break-all}
.msd-mail-hint{font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary,gray)}
.msd-mail-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px}
.msd-mail-schedule{margin-top:14px;padding:12px;border-radius:9px;background:rgba(128,128,128,.06);border:1px solid rgba(128,128,128,.12)}
.msd-mail-section-title{font-size:12px;font-weight:700;margin-bottom:7px}
.msd-mail-task{font-size:11.5px;color:var(--dsw-alias-label-secondary,gray);margin-bottom:8px}
.msd-mail-task.active{color:#15803d;font-weight:600}
.msd-check-row{display:flex;align-items:center;gap:7px;font-size:12px;cursor:pointer;margin-bottom:8px}
.msd-check-row input{width:15px;height:15px;margin:0;cursor:pointer}
.msd-mail-time-row{display:flex;align-items:center;gap:8px;margin-bottom:7px}
.msd-mail-time-row .msd-input{min-width:0}
.msd-errbar{margin:4px 16px 0;padding:6px 10px;border-radius:8px;background:rgba(220,38,38,.1);color:#dc2626;font-size:12px}
.msd-warnbar{margin:4px 16px 0;padding:6px 10px;border-radius:8px;background:rgba(217,119,6,.12);color:#b45309;font-size:12px}
.msd-okbar{margin:4px 16px 0;padding:6px 10px;border-radius:8px;background:rgba(34,197,94,.12);color:#15803d;font-size:12px}
.msd-btn:disabled{opacity:.55;cursor:default}
`
    }

    // ── API ──────────────────────────────────────────────────────────────
    const PREFIX = '/manuscript-desk'
    async function apiGet(path) {
      const r = await fetch(PREFIX + path)
      const j = await r.json()
      if (!j.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`)
      return j.value
    }
    async function apiPost(path, body) {
      const r = await fetch(PREFIX + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json()
      if (!j.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`)
      return j.value
    }

    // ── store ─────────────────────────────────────────────────────────────
    function makeStore() {
      let s = { loading: true, error: null, columns: [], rows: [], today: '', statuses: [] }
      let ls = []
      return {
        get: () => s,
        sub: fn => { ls.push(fn); return () => { ls = ls.filter(l => l !== fn) } },
        set: next => { s = next; ls.forEach(l => l()) },
      }
    }
    const store = makeStore()
    let sessionNavigator = null
    async function openCreatedSession(sessionId) {
      if (!sessionId || !sessionNavigator) return false
      try { return await sessionNavigator(sessionId) } catch { return false }
    }
    async function reload() {
      try {
        const d = await apiGet('/board')
        store.set({ ...d, loading: false, error: null, columns: d.columns || [], rows: d.rows || [], today: d.today || '', statuses: d.statuses || [] })
      } catch (e) {
        store.set({ loading: false, error: e.message, columns: [], rows: [], today: '', statuses: [] })
      }
    }

    // ── dates (local calendar day, never UTC) ──────────────────────────────
    const pad2 = n => String(n).padStart(2, '0')
    function localDateStr(d = new Date()) {
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    }
    function addDays(dateStr, n) {
      const d = new Date(dateStr + 'T00:00:00')
      d.setDate(d.getDate() + n)
      return localDateStr(d)
    }
    function monthRange(today) {
      const start = today.slice(0, 8) + '01'
      const end = addDays(addDays(start, 32).slice(0, 8) + '01', -1)
      return { start, end }
    }

    const COL_WIDTH_KEY = 'dsh-msd-col-widths-v1'
    const COL_MIN_WIDTH = 200
    const COL_MAX_WIDTH = 560
    function loadColWidths() {
      try {
        if (typeof localStorage === 'undefined') return {}
        const parsed = JSON.parse(localStorage.getItem(COL_WIDTH_KEY) || '{}')
        if (!parsed || typeof parsed !== 'object') return {}
        const out = {}
        for (const [key, value] of Object.entries(parsed)) {
          const n = Number(value)
          if (Number.isFinite(n)) out[key] = Math.max(COL_MIN_WIDTH, Math.min(COL_MAX_WIDTH, Math.round(n)))
        }
        return out
      } catch { return {} }
    }

    // ── sort ──────────────────────────────────────────────────────────────
    const SORTS = { 'due↑': '截止↑', 'due↓': '截止↓', 'id↑': 'ID↑', 'name↑': '标题↑' }
    const SORT_KEYS = Object.keys(SORTS)
    function sortMs(list, s) {
      const a = [...list]
      if (s === 'due↑') return a.sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999'))
      if (s === 'due↓') return a.sort((x, y) => (y.due || '0000').localeCompare(x.due || '0000'))
      if (s === 'id↑') return a.sort((x, y) => (x.manuscript_id || '').localeCompare(y.manuscript_id || ''))
      if (s === 'name↑') return a.sort((x, y) => (x.title || '').localeCompare(y.title || ''))
      return a
    }
    function nextSort(cur) { const i = SORT_KEYS.indexOf(cur); return SORT_KEYS[(i + 1) % SORT_KEYS.length] }

    function isClosedStatus(status) { return (store.get().closed || ['录用','退稿']).includes(status) }

    const searchText = value=>String(value ?? '').normalize('NFKD').replace(/\p{M}/gu,'')
      .replace(/[’‘]/g,"'").replace(/[‐‑–—]/g,'-').replace(/\s+/g,' ').trim().toLowerCase()
    function matchAll(m, q, filters) {
      const lq = searchText(q)
      if (lq) {
        const hay = [m.manuscript_id, m.title, m.authors, m.journal, m.category, m.status,
          ...(m.tags || []), ...(m.reviewer_summary || []).flatMap(r => [r.name,r.email])]
        if (!hay.some(v => v && searchText(v).includes(lq))) return false
      }
      if (filters.length === 0) return true
      return filters.every(f => (m.tags || []).some(t => String(t).toLowerCase() === f) || String(m.journal ?? '').toLowerCase() === f || String(m.category ?? '').toLowerCase() === f)
    }

    // ── REVIEWER STATUS ICON ──────────────────────────────────────────────
    const RV_STATUS_EMOJI = { '已回稿': '✅', '已接受': '🔵', '邀请中': '⬜', '已拒绝': '❌', '逾期': '⚠️' }

    // ── components ────────────────────────────────────────────────────────

    function PanelIcon({ size = 16 }) {
      const st = useSyncExternalStore(store.sub, store.get, store.get)
      const active = st.columns.reduce((n, c) => !isClosedStatus(c.status) ? n + (c.manuscripts?.length ?? 0) : n, 0)
      const [wide, setWide] = useState(true)
      const ref = useRef(null)
      useLayoutEffect(() => {
        const row = ref.current?.closest('button')
        if (!row || !ResizeObserver) return
        const upd = () => setWide(row.clientWidth > 44)
        upd()
        const ob = new ResizeObserver(upd)
        ob.observe(row)
        return () => ob.disconnect()
      }, [])
      return h('span', { className: 'msd-pglyph', ref },
        h('span', { className: 'msd-picon' },
          h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            h('rect', { x: 1, y: 2, width: 14, height: 12, rx: 2 }),
            h('path', { d: 'M1 6h14M6 2v12M10.5 2v12' })),
          !wide && active > 0 ? h('span', { className: 'msd-pbadge', 'aria-hidden': true }, active > 99 ? '99+' : active) : null),
        wide && active > 0 ? h('span', { className: 'msd-pstats', 'aria-hidden': true }, active) : null)
    }

    // ── ManuscriptCard ─────────────────────────────────────────────────────
    function ManuscriptCard({ m, today, activeFilters, onSelect, onDragStart }) {
      const isOv = !m.closed && m.due && m.due < today
      const isToday = !m.closed && m.due && m.due === today
      const reviewers = m.reviewer_summary || []
      const venue = [m.journal, m.category].filter(v => v !== null && v !== undefined && v !== '').map(String).join(' · ')
      return h('div', {
        className: `msd-card${m._dragging ? ' dragging' : ''}`,
        'data-s': m.status,
        draggable: true,
        onClick: () => onSelect(m.manuscript_id ?? m.id),
        onDragStart: e => { e.dataTransfer.setData('text/plain', m.manuscript_id ?? m.id); onDragStart(m.manuscript_id ?? m.id) },
        onDragEnd: () => onDragStart(null),
        role: 'button', tabIndex: 0,
        onKeyDown: e => e.key === 'Enter' && onSelect(m.manuscript_id ?? m.id),
      },
        h('div', { className: 'msd-card-id' }, m.manuscript_id ?? m.id),
        h('div', { className: 'msd-card-title', title: m.title || '(无标题)' }, m.title || '(无标题)'),
        m.authors && h('div', { className: 'msd-card-authors','data-copy':m.authors, title: String(m.authors) }, `✍ ${m.authors}`),
        venue && h('div', { className: 'msd-card-journal', title: venue }, venue),
        h('div',{className:'msd-card-dates'},
          h('span',null,'创建 '+(m.created || '未知')+(m.created_estimated?'（推算）':'')),
          !m.closed && m.reminder_date && (m.reminder_date===today?h('strong',null,'今日周期提醒'):h('span',null,'提醒 '+m.reminder_date))),
        m.due && h('div', {
          className: 'msd-card-due',
          'data-ov': isOv ? '1' : '0',
          'data-today': isToday ? '1' : '0',
        },
          isOv ? `⚠ ${m.due}` : isToday ? '⏰ 今天截止' : `📅 ${m.due}`),
        m.target && h('div',{className:'msd-progress-row',style:{fontSize:12,marginTop:6}},'R'+m.round+' · 回稿 '+m.reports+'/'+m.target+' · 待回稿 '+(m.committed-m.reports)+' · 邀请中 '+(reviewers.length-m.committed-m.refused)),
        h('div', { className: 'msd-card-foot' },
          ...(m.tags || []).filter(t => t !== 'manuscript').slice(0, 3).map(t =>
            h('span', { key: String(t), className: `msd-tag${activeFilters.includes(String(t).toLowerCase()) ? ' active' : ''}` }, String(t))),

          (m.reviewer_overdue ?? 0) > 0 && h('span', {
            className: 'msd-card-rv-ov',
            title: `${m.reviewer_overdue} 位审稿人逾期`,
          }, `⚠ 审稿逾期 ${m.reviewer_overdue}`),
          reviewers.length > 0 && h('div', { className: 'msd-rv-dots', title: reviewers.map(r => `${r.name}:${r.status}`).join(', ') },
            ...reviewers.slice(0, 5).map((r, i) =>
              h('span', { key: i, className: 'msd-rv-dot', 'data-s': r.status }))),
          m.email_count > 0 && h('span', { className: 'msd-email-ct' }, `✉${m.email_count}`)))
    }

    // ── Reviewer form / meta form / new manuscript modal ────────────────────
    const RV_STATUS_LIST = ['邀请中', '已接受', '已拒绝', '已回稿']

    function ReviewerForm({ initial, onSave, onCancel, options = [], historical = false }) {
      const [f, setF] = useState(() => ({
        reviewer_id: initial?.reviewer_id, recommendation: initial?.recommendation || '',
        review: initial?.review || '', submitted: initial?.submitted || '',
        name: initial?.name || '',
        affiliation: initial?.affiliation || '',
        email: initial?.email || '',
        status: initial?.status || '邀请中',
        invited_date: initial?.invited_date || '',
        due_date: initial?.due_date || '',
      }))
      const [err, setErr] = useState(null)
      const upd = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }))
      const field = (label, k, type) => h('div', { className: 'msd-field', style: { marginBottom: 8 } },
        h('div', { className: 'msd-fl' }, label),
        h('input', { className: 'msd-input', type: type || 'text', value: f[k], onChange: upd(k), style: { width: '100%' } }))
      function submit() {
        if (!f.name.trim() && !f.email.trim()) {
          setErr('姓名和邮箱至少填写一项')
          return
        }
        setErr(null)
        onSave({
          ...f,
          name: f.name.trim(),
          affiliation: f.affiliation.trim(),
          email: f.email.trim(),

        })
      }
      return h('div', { className: 'msd-form-card' },
        err && h('div', { className: 'msd-form-err' }, err),
        h('div', { className: 'msd-form-grid' },
          field('姓名', 'name'), field('机构', 'affiliation'),
          field('邮箱', 'email', 'email'),
          h('div', { className: 'msd-field', style: { marginBottom: 8 } },
            h('div', { className: 'msd-fl' }, '状态'),
            h('select', { className: 'msd-input', value: f.status, onChange: upd('status'), style: { width: '100%' } },
              ...(initial.status === '逾期' ? [...RV_STATUS_LIST,'逾期'] : RV_STATUS_LIST).map(s => h('option', { key: s, value: s }, s)))),
          field('邀请日期', 'invited_date', 'date'), field('回稿截止', 'due_date', 'date'),
          f.status === '已回稿' && field('回稿日期','submitted','date'),
          f.status === '已回稿' && h('label',{className:'msd-field'},
            h('span',{className:'msd-fl'},'推荐决定'),
            h('select',{className:'msd-input','aria-label':'推荐决定',value:f.recommendation,onChange:upd('recommendation'),style:{width:'100%'}},
              h('option',{value:''},'未填写'),
              initial.recommendation && !options.includes(initial.recommendation) &&
                h('option',{value:initial.recommendation},initial.recommendation+'（原记录）'),
              ...options.map(v=>h('option',{key:v,value:v},v))))),
        h('p',null,historical?'仅修改该轮历史记录，未知日期可以留空。':'仅登记审稿进度，不发送邮件。逾期按接受后的截止日期计算。'),
        f.status === '已回稿' && h('label',null,'审稿意见',h('textarea',{'aria-label':'审稿意见',className:'msd-input',style:{width:'100%'},value:f.review,onChange:upd('review')})),
        h('div', { style: { display: 'flex', gap: 6, justifyContent: 'flex-end' } },
          h('button', { className: 'msd-btn', onClick: onCancel }, '取消'),
          h('button', { className: 'msd-btn primary', onClick: submit }, '保存')))
    }

    function periodError(f) {
      if (!/^(?:-1|0|[1-9]\d*)$/.test(f.reminder_days) || Number(f.reminder_days)>36500) return '请输入 -1 到 36500 之间的整数'
      if (!f.reminder_start || f.reminder_start<'1000-01-01' || f.reminder_start>'9899-12-31') return '请填写有效的起算日期'
      return ''
    }
    const periodLabel=n=>n<0?'不提醒':n===0?'每天':'间隔 '+n+' 天'
    function nextReminder(start,interval,day) {
      const elapsed=(Date.parse(day)-Date.parse(start))/86400000
      const step=interval+1
      return addDays(start,Math.max(interval===0?0:1,Math.ceil(elapsed/step))*step)
    }
    function ReminderPeriod({form,setForm,today,status}) {
      const day=today || localDateStr()
      const start=form.reminder_start
      const n=Number(form.reminder_days)
      const error=periodError(form)
      const set=(key,value)=>setForm(prev=>({...prev,[key]:value}))
      let preview='仅关闭周期提醒，流程和截止提醒仍保留。'
      if (isClosedStatus(status)) {
        preview='当前状态为「'+status+'」，全部提醒已暂停。设置可以保存，结稿期间不会出现在每日待办。'
      } else if (!error && n>=0) {
        const step=n+1
        const next=nextReminder(start,n,day)
        preview=(n===0?'从起算当天开始，每天提醒':'跳过 '+n+' 天，每 '+step+' 天提醒一次')+' · '+
          (next===day?'今天提醒，下次 '+addDays(next,step):'下次提醒 '+next)
      }
      return h('fieldset',{className:'msd-period'},
        h('legend',null,'提醒周期'),
        h('div',{className:'msd-actions'},...[-1,0,1,2,3,5,7].map(k=>
          h('button',{type:'button',key:k,className:'msd-btn','aria-pressed':form.reminder_days===String(k),
            onClick:()=>set('reminder_days',String(k))},k<0?'不提醒':k===0?'每天':k+' 天')),
          h('label',null,'自定义',h('input',{className:'msd-input',type:'number',min:-1,max:36500,step:1,
            'aria-label':'自定义提醒间隔',value:form.reminder_days,onChange:e=>set('reminder_days',e.target.value)}),'天')),
        h('div',{className:'msd-actions'},h('label',null,'起算日期',
          h('input',{type:'date',className:'msd-input',min:'1000-01-01',max:'9899-12-31',value:start,onChange:e=>set('reminder_start',e.target.value)})),
          h('button',{type:'button',className:'msd-btn',onClick:()=>set('reminder_start',day)},'重置为今天')),
        h('small',{role:'status'},error || preview))
    }

    function MetaForm({ initial, onSave, onCancel, today }) {
      const [f, setF] = useState(() => ({
        title: String(initial?.title ?? ''),
        authors: String(initial?.authors ?? ''),
        journal: String(initial?.journal ?? ''),
        category: String(initial?.category ?? ''),
        due: String(initial?.due ?? ''),
        reminder_days:String(initial?.reminder_days ?? -1),reminder_start:initial?.reminder_start || today || localDateStr(),
        tags: (initial?.tags || []).filter(t => t !== 'manuscript').map(t => String(t)).join(', '),
      }))
      const [err, setErr] = useState(null)
      const upd = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }))
      const field = (label, k, type) => h('div', { className: 'msd-field', style: { marginBottom: 8 } },
        h('div', { className: 'msd-fl' }, label),
        h('input', { className: 'msd-input', type: type || 'text', value: f[k], onChange: upd(k), style: { width: '100%' } }))
      function submit() {
        if (!f.title.trim()) { setErr('标题必填'); return }
        setErr(null)
        const {reminder_days,reminder_start,...fields}=f
        if (Number(reminder_days)!==(initial.reminder_days ?? -1) || reminder_start!==(initial.reminder_start || today || localDateStr())) {
          fields.reminder_days=Number(reminder_days)
          fields.reminder_start=reminder_start
        }
        onSave({ ...fields, title: f.title.trim() })
      }
      return h('div', { className: 'msd-form-card' },
        err && h('div', { className: 'msd-form-err' }, err),
        h('div', { className: 'msd-form-grid' },
          field('标题', 'title'), field('作者', 'authors'),
          field('期刊', 'journal'), field('类别', 'category'),
          field('审稿截止', 'due', 'date'), field('标签（逗号分隔）', 'tags')),
        h(ReminderPeriod,{form:f,setForm:setF,today,status:initial.status}),
        h('div', { style: { display: 'flex', gap: 6, justifyContent: 'flex-end' } },
          h('button', { className: 'msd-btn', onClick: onCancel }, '取消'),
          h('button', { className: 'msd-btn primary', onClick: submit,disabled:!!periodError(f) }, '保存')))
    }

    function NewManuscriptModal({ initialFolder, statuses, onClose, onCreated, today }) {
      const list = Array.isArray(statuses) && statuses.length ? statuses : ['初审', '外审', '返修', '终审', '录用', '退稿']
      const [f, setF] = useState({
        reminder_days:'-1',reminder_start:today || localDateStr(),
        manuscript_id: initialFolder?.id || '', title: '', authors: '', journal: '', category: '', due: '', status: list[0], tags: '',
      })
      const [err, setErr] = useState(null)
      const [busy, setBusy] = useState(false)
      const upd = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }))
      useEffect(() => {
        const h = e => { if (e.key === 'Escape') onClose() }
        document.addEventListener('keydown', h)
        return () => document.removeEventListener('keydown', h)
      }, [onClose])
      const field = (label, k, type) => h('div', { className: 'msd-field', style: { marginBottom: 8 } },
        h('div', { className: 'msd-fl' }, label),
        h('input', { className: 'msd-input', type: type || 'text', readOnly:!!initialFolder && k==='manuscript_id', value: f[k], onChange: upd(k), style: { width: '100%' } }))
      async function submit() {
        if (!f.manuscript_id.trim()) { setErr('稿号必填'); return }
        if (!f.title.trim()) { setErr('标题必填'); return }
        setBusy(true); setErr(null)
        try {
          const r = await apiPost('/new', { ...f, reminder_days:Number(f.reminder_days),existing_folder:initialFolder?.folder })
          onCreated(r)
        } catch (e) { setErr(e.message) } finally { setBusy(false) }
      }
      return h('div', { className: 'msd-overlay', onClick: e => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'msd-modal', style: { width: 480 }, role: 'dialog', 'aria-modal': true },
          h('div', { className: 'msd-modal-top' },
            h('div', { className: 'msd-modal-title-block' },
              h('div', { className: 'msd-modal-title' }, '＋ 新建稿件'),
              h('div', { className: 'msd-modal-journal' }, initialFolder?.fromMatch ? '请核对稿号并填写标题，建稿时会尝试创建邮箱文件夹，之后请再次匹配' : initialFolder ? '使用已有文件夹 '+initialFolder.folder+'，保存后请再次同步邮件' : '保存本地稿件，并尝试在 Thunderbird 创建对应文件夹')),
            h('button', { className: 'msd-modal-close', onClick: onClose, 'aria-label': '关闭' }, '✕')),
          h('div', { className: 'msd-modal-body' },
            err && h('div', { style: { color: '#dc2626', marginBottom: 8 } }, err),
            h('div', { className: 'msd-form-grid' },
              field('稿号 *', 'manuscript_id'), field('标题 *', 'title'),
              field('作者', 'authors'), field('期刊', 'journal'),
              field('类别', 'category'), field('审稿截止', 'due', 'date'),
              field('标签（逗号分隔）', 'tags'),
              h('div', { className: 'msd-field', style: { marginBottom: 8 } },
                h('div', { className: 'msd-fl' }, '初始状态'),
                h('select', { className: 'msd-input', value: f.status, onChange: upd('status'), style: { width: '100%' } },
                  ...list.map(s => h('option', { key: s, value: s }, s))))),
            h(ReminderPeriod,{form:f,setForm:setF,today,status:f.status})),
          h('div', { className: 'msd-modal-footer' },
            h('button', { className: 'msd-btn', onClick: onClose }, '取消'),
            h('button', { className: 'msd-btn primary', onClick: submit, disabled: busy || !!periodError(f) }, busy ? '创建中…' : '创建稿件'))))
    }

    // ── Email organizer modal (manual run + DSH Automation schedule) ───────
    function EmailOrganizerModal({ onClose, onAI, onNew }) {
      const [saved,setSaved]=useState(null)
      const [form,setForm]=useState(null)
      const [busy,setBusy]=useState('')
      const [err,setErr]=useState('')
      const [report,setReport]=useState(null)
      const [notice,setNotice]=useState('')
      useEffect(()=>{
        apiGet('/mail-rules').then(r=>{ setSaved(r); setForm(r) }).catch(e=>setErr(e.message))
      },[])
      useEffect(()=>{
        const escape=e=>{ if(e.key==='Escape' && !busy) onClose() }
        document.addEventListener('keydown',escape)
        return ()=>document.removeEventListener('keydown',escape)
      },[busy])
      const dirty=form && ['patterns','ai','daily','time'].some(k=>form[k]!==saved[k])
      function change(patch) {
        setForm({...form,...patch})
        setNotice('')
        setErr('')
      }
      async function submit(action) {
        setBusy(action)
        setErr('')
        setNotice('')
        setReport(null)
        try {
          const {patterns,ai,daily,time}=form
          const result=await apiPost('/mail-rules',action==='settings'?{action,patterns,ai,daily,time}:{action})
          if(action==='settings') {
            setSaved(result)
            setForm(result)
            setNotice('设置已保存')
          } else {
            setReport(result)
            if(action==='run') await reload()
          }
        } catch(e) { setErr(e.message) }
        finally { setBusy('') }
      }
      const toggle=(key,label)=>h('label',{className:'msd-check-row'},
        h('input',{type:'checkbox',checked:form[key],disabled:!!busy,onChange:e=>change({[key]:e.target.checked})}),label)
      const disabled=!!busy || !!dirty
      return h('div',{className:'msd-overlay',onClick:e=>{if(e.target===e.currentTarget && !busy) onClose()}},
        h('div',{className:'msd-modal',style:{width:600},role:'dialog','aria-label':'邮件整理','aria-modal':true},
          h('div',{className:'msd-modal-top'},
            h('div',{className:'msd-modal-title-block'},
              h('div',{className:'msd-modal-title'},'按稿号整理邮件'),
              form && h('div',{className:'msd-modal-journal'},form.account+' · INBOX · 最近 '+form.hours+' 小时 · 仅查邮件头')),
            h('button',{className:'msd-modal-close',disabled:!!busy,onClick:onClose,'aria-label':'关闭'},'✕')),
          h('div',{className:'msd-modal-body'},
            err && h('div',{className:'msd-form-err',role:'alert'},err),
            !form && !err && '正在读取设置…',
            form && h(Fragment,null,
              !saved.ai && saved.warning && h('div',{className:'msd-warnbar'},saved.warning),
              h('div',{className:'msd-mail-line'},form.autoFile ?
                '主题唯一匹配已有稿件时，关联邮件并将来信移入同名文件夹，缺少时自动创建。' :
                '主题唯一匹配已有稿件时，将邮件关联到稿件库，保留邮箱原位置。',
                '新稿号可手动建稿，多个稿号交由邮件中心确认。'),
              h('div',{className:'msd-mail-actions'},
                quickBtn(busy==='preview'?'预览中…':'预览匹配',()=>submit('preview'),{disabled}),
                quickBtn(busy==='run'?'整理中…':'立即匹配整理',()=>submit('run'),{disabled,className:'msd-btn primary'}),
                saved.ai && quickBtn('打开 AI 增强整理',onAI,{disabled})),
              report && h('div',{className:'msd-mail-info',style:{marginTop:12},role:'status'},
                h('strong',null,report.preview?'预览结果 · 未写入':'整理结果'),
                h('div',{className:'msd-mail-line'},'扫描 '+report.scanned+' 封 · 匹配 '+report.matched+' · 待确认 '+report.queued+' · 未匹配 '+report.unmatched+' · 已有记录 '+report.duplicates),
                !report.preview && h('div',{className:'msd-mail-line'},'新增关联 '+report.attached+' · 已归档 '+report.filed+' · 新建文件夹 '+report.created.length),
                report.errors.length>0 && h('div',{className:'msd-warnbar'},report.errors.join('；')),
                report.groups.map(g=>h('div',{key:g.id,style:{display:'flex',alignItems:'center',gap:12,marginTop:10}},
                  h('div',{style:{flex:1,minWidth:0}},
                    h('strong',null,g.id),' · '+g.count+' 封'+(g.known?'':' · 新稿号'),
                    h('div',{className:'msd-mail-hint',style:{overflowWrap:'anywhere'}},g.subject)),
                  !g.known && quickBtn('新建稿件',()=>onNew(g),{disabled})))),
              h('div',{className:'msd-mail-schedule'},
                h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between'}},
                  h('label',{htmlFor:'msd-patterns'},'新稿号通配符'),
                  quickBtn('恢复 MDPI 默认值',()=>change({patterns:form.defaultPatterns}),{disabled:!!busy})),
                h('input',{id:'msd-patterns',className:'msd-input',style:{width:'100%',margin:'8px 0'},value:form.patterns,disabled:!!busy,onChange:e=>change({patterns:e.target.value})}),
                h('div',{className:'msd-mail-hint',style:{marginBottom:14}},'例如 brainsci-####### 可匹配 brainsci-1234567。# 代表一位数字，? 代表一位字母或数字，* 代表任意位字母或数字。多条用逗号分隔，新稿号需含字母和数字。已有稿号始终精确匹配，忽略大小写。'),
                toggle('daily','每天按稿号整理'),
                form.daily && h('div',{className:'msd-mail-time-row'},
                  h('input',{type:'time','aria-label':'每日匹配时间',className:'msd-input',value:form.time,disabled:!!busy,onChange:e=>change({time:e.target.value})}),
                  h('span',{className:'msd-mail-hint'},'按主机本地时间运行，需保持 DSH 在线')),
                form.last && h('p',{className:'msd-mail-hint'},form.last.day+' 定时结果 · '+form.last.text),
                toggle('ai','启用 AI 增强整理'),
                h('div',{className:'msd-mail-hint'},'开启后可单独启动邮件助手或设置 AI 定时任务。关闭后暂停本稿件库的 AI 定时任务。'),
                h('div',{className:'msd-mail-actions'},
                  quickBtn(busy==='settings'?'保存中…':'保存设置',()=>submit('settings'),{disabled:!!busy || !dirty}),
                  h('span',{className:'msd-mail-hint',role:'status'},dirty?'保存后可预览或整理':notice)))))))
    }

    function AIOrganizerModal({ onClose }) {
      const [state, setState] = useState(null)
      const [err, setErr] = useState(null)
      const [busy, setBusy] = useState(null)
      const [message, setMessage] = useState(null)
      const [time, setTime] = useState('09:00')
      const [timeZone, setTimeZone] = useState('')
      const [enabled, setEnabled] = useState(false)
      const [sessionId, setSessionId] = useState(null)
      const [opening, setOpening] = useState(false)

      function applyState(v) {
        setState(v)
        if (v.time) setTime(v.time)
        if (v.timeZone) setTimeZone(v.timeZone)
        setEnabled(Boolean(v.task && v.task.status === 'active'))
      }

      useEffect(() => {
        let alive = true
        apiGet('/email-automation')
          .then(v => { if (alive) applyState(v) })
          .catch(e => { if (alive) setErr(e.message) })
        return () => { alive = false }
      }, [])

      useEffect(() => {
        const h = e => { if (e.key === 'Escape') onClose() }
        document.addEventListener('keydown', h)
        return () => document.removeEventListener('keydown', h)
      }, [onClose])

      async function runNow() {
        if (busy) return
        setBusy('run'); setErr(null); setMessage(null); setSessionId(null)
        try {
          const v = await apiPost('/email-automation', { action: 'run' })
          applyState(v)
          setSessionId(v.sessionId || null)
          setMessage({ tone: 'ok', text: '已启动邮件整理，新会话正在读取并整理邮件。' })
        } catch (e) { setErr(e.message) } finally { setBusy(null) }
      }

      async function saveSchedule() {
        if (busy) return
        if (!time || !timeZone.trim()) { setErr('请填写每天运行时间和 IANA 时区'); return }
        setBusy('schedule'); setErr(null); setMessage(null)
        try {
          const v = await apiPost('/email-automation', {
            action: 'schedule', enabled, time, timeZone: timeZone.trim(),
          })
          applyState(v)
          setMessage({
            tone: 'ok',
            text: enabled
              ? `已开启每日自动整理（${v.time || time}，${v.timeZone || timeZone}）。`
              : '已暂停自动整理。',
          })
        } catch (e) { setErr(e.message) } finally { setBusy(null) }
      }

      async function openSession() {
        if (!sessionId || opening) return
        setOpening(true)
        const ok = await openCreatedSession(sessionId)
        setOpening(false)
        if (ok) onClose()
        else setMessage({ tone: 'warn', text: '整理会话已启动，但当前界面无法直接跳转；请在左侧会话列表查看。' })
      }

      const available = Boolean(state && state.available)
      const task = state?.task
      const taskLine = !task
        ? '尚未创建自动整理任务'
        : task.status === 'active'
          ? `已开启 · 下次运行：${task.nextRunLocal || task.scheduledAt || '—'}`
          : task.status === 'paused'
            ? '已暂停'
            : `状态：${task.status}`

      return h('div', { className: 'msd-overlay', onClick: e => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'msd-modal', style: { width: 540 }, role: 'dialog', 'aria-modal': true },
          h('div', { className: 'msd-modal-top' },
            h('div', { className: 'msd-modal-title-block' },
              h('div', { className: 'msd-modal-title' }, 'AI 增强整理'),
              h('div', { className: 'msd-modal-journal' }, '调用邮件助手读取最近邮箱，把审稿相关邮件整理到稿件库')),
            h('button', { className: 'msd-modal-close', onClick: onClose, 'aria-label': '关闭' }, '✕')),
          h('div', { className: 'msd-modal-body' },
            err && h('div', { className: 'msd-form-err' }, err),
            message && h('div', {
              className: message.tone === 'warn' ? 'msd-warnbar' : 'msd-okbar',
              style: { margin: '0 0 12px' },
            }, message.text),
            !state && !err && h(Fragment, null,
              ...[80, 60, 90, 50].map((w, i) => h('div', { key: i, className: 'msd-skel', style: { height: 14, width: w + '%', marginBottom: 12 } }))),
            state && !available && h('div', { className: 'msd-form-card' },
              h('div', { className: 'msd-mail-hint' }, state.reason || '当前 DSH 未启用自动化任务服务，无法启动邮件整理。')),
            state && available && h(Fragment, null,
              h('div', { className: 'msd-mail-info' },
                h('div', { className: 'msd-mail-line' }, `读取账号：${state.account} · 最近 ${state.lookbackHours} 小时`),
                h('div', { className: 'msd-mail-line' }, `报告目录：${state.reportDir}`),
                h('div', { className: 'msd-mail-hint' },
                  state.autoFile ? '自动归档已开启。高置信度邮件会移入稿号同名文件夹，缺少时自动创建。保留已读和星标状态。归属不明时留在收件箱，进入邮件中心。' :
                  '只读取邮件并整理到稿件库；高置信度邮件才会自动关联，不确定的进入报告等待人工确认。不会修改已读/星标，也不会发送或删除邮件。')),
              h('div', { className: 'msd-mail-actions' },
                h('button', {
                  className: 'msd-btn primary',
                  onClick: runNow,
                  disabled: Boolean(busy),
                }, busy === 'run' ? '启动中…' : '立即整理一次'),
                sessionId && h('button', {
                  className: 'msd-btn',
                  onClick: openSession,
                  disabled: opening,
                }, opening ? '打开中…' : '打开整理会话')),
              h('div', { className: 'msd-mail-schedule' },
                h('div', { className: 'msd-mail-section-title' }, '定时自动整理'),
                state.needsRefresh && h('div',{className:'msd-warnbar'},'当前定时任务仍使用旧规则。点击「立即整理一次」或「保存定时设置」更新任务规则。'),
                h('div', { className: `msd-mail-task${task && task.status === 'active' ? ' active' : ''}` }, taskLine),
                h('label', { className: 'msd-check-row' },
                  h('input', {
                    type: 'checkbox',
                    checked: enabled,
                    onChange: e => setEnabled(e.target.checked),
                    disabled: Boolean(busy),
                  }),
                  h('span', null, '每天自动整理（通过 DSH 自动化任务）')),
                h('div', { className: 'msd-mail-time-row' },
                  h('input', {
                    className: 'msd-input',
                    type: 'time',
                    value: time,
                    onChange: e => setTime(e.target.value),
                    disabled: Boolean(busy),
                    'aria-label': '每天自动整理时间',
                    style: { width: 120, flex: '0 0 120px' },
                  }),
                  h('input', {
                    className: 'msd-input',
                    type: 'text',
                    value: timeZone,
                    onChange: e => setTimeZone(e.target.value),
                    disabled: Boolean(busy),
                    placeholder: 'Asia/Shanghai',
                    'aria-label': '时区',
                  })),
                h('div', { className: 'msd-mail-hint' },
                  '定时任务会出现在 DSH 的自动化任务列表中，可暂停、修改或查看运行记录。'),
                h('div', { className: 'msd-mail-actions', style: { marginTop: 10 } },
                  h('button', {
                    className: 'msd-btn',
                    onClick: saveSchedule,
                    disabled: Boolean(busy) || !time || !timeZone.trim(),
                  }, busy === 'schedule' ? '保存中…' : '保存定时设置')))),
          ),
          h('div', { className: 'msd-modal-footer' },
            h('button', { className: 'msd-btn', onClick: onClose }, '关闭'))))
    }

    // ── Delete manuscript confirmation modal ────────────────────────────────
    function DeleteManuscriptModal({ id, title, onClose, onDeleted }) {
      const [typed, setTyped] = useState('')
      const [busy, setBusy] = useState(false)
      const [err, setErr] = useState(null)
      useEffect(() => {
        const h = e => { if (e.key === 'Escape') onClose() }
        document.addEventListener('keydown', h)
        return () => document.removeEventListener('keydown', h)
      }, [onClose])
      async function confirmDelete() {
        if (busy || typed.trim() !== id) return
        setBusy(true); setErr(null)
        try {
          await apiPost('/delete', { manuscript_id: id })
          onDeleted?.(id)
        } catch (e) {
          setErr('删除失败：' + e.message)
        } finally { setBusy(false) }
      }
      return h('div', { className: 'msd-overlay msd-overlay-top', onClick: e => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'msd-modal', style: { width: 460 }, role: 'alertdialog', 'aria-modal': true },
          h('div', { className: 'msd-modal-top' },
            h('div', { className: 'msd-modal-title-block' },
              h('div', { className: 'msd-modal-title' }, '删除稿件'),
              h('div', { className: 'msd-modal-journal' }, '此操作不可撤销')),
            h('button', { className: 'msd-modal-close', onClick: onClose, 'aria-label': '关闭' }, '✕')),
          h('div', { className: 'msd-modal-body' },
            err && h('div', { className: 'msd-form-err' }, err),
            h('div', { className: 'msd-delete-target' },
              h('div', { className: 'msd-fl' }, '稿件'),
              h('div', { className: 'msd-fv' }, `${id} · ${title || '(无标题)'}`)),
            h('div', { className: 'msd-delete-note' },
              '只会删除这篇稿件的 Markdown 笔记文件；Thunderbird 中的邮件和对应文件夹不会被删除。'),
            h('div', { className: 'msd-fl', style: { marginTop: 14 } }, `输入稿号 ${id} 以确认`),
            h('input', {
              className: 'msd-input',
              value: typed,
              placeholder: id,
              autoFocus: true,
              onChange: e => setTyped(e.target.value),
              onKeyDown: e => { if (e.key === 'Enter') confirmDelete() },
              'aria-label': '输入稿号确认删除',
            })),
          h('div', { className: 'msd-modal-footer' },
            h('button', { className: 'msd-btn', onClick: onClose, disabled: busy }, '取消'),
            h('button', {
              className: 'msd-btn danger-solid',
              onClick: confirmDelete,
              disabled: busy || typed.trim() !== id,
            }, busy ? '删除中…' : '确认删除'))))
    }

    // ── Detail Modal (all sections stacked + nav for jump-to) ────────────────
    function DetailModal({ id, today, onClose, statuses, onDeleted,assist,assistantOpen,refresh }) {
      const [d, setD] = useState(null)
      const [err, setErr] = useState(null)
      const [actionErr, setActionErr] = useState(null)
      const [saving, setSaving] = useState(false)
      const [noteText, setNoteText] = useState('')
      const [noteBusy, setNoteBusy] = useState(false)
      const [selStatus, setSelStatus] = useState('')
      const [activeSection, setActiveSection] = useState('overview')
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [editingMeta, setEditingMeta] = useState(false)
      const [rvEdit, setRvEdit] = useState(null) // { index: number | 'new' }

      const draft = useRef(false)
      function requestClose() {
        if (saving || noteBusy) return
        if ((draft.current || rvEdit || editingMeta || noteText.trim()) && !confirm('有尚未保存的编辑内容，确定放弃并关闭？')) return
        onClose()
      }
      const bodyRef = useRef(null)

      useEffect(() => {
        setD(null); setErr(null); setActionErr(null); setNoteText(''); setActiveSection('overview')
        apiGet(`/manuscripts/${encodeURIComponent(id)}`)
          .then(v => { setD(v); setSelStatus(v.status) })
          .catch(e => setErr(e.message))
      }, [id,refresh])

      useEffect(() => {
        const h = e => { if (e.key === 'Escape' && !assistantOpen && !confirmDelete) requestClose() }
        document.addEventListener('keydown', h)
        return () => document.removeEventListener('keydown', h)
      }, [onClose, assistantOpen,confirmDelete,rvEdit,editingMeta,noteText,saving,noteBusy])

      // scroll-spy: highlight the nav item whose section is at/above the top
      useEffect(() => {
        const el = bodyRef.current
        if (!el || !d) return
        const onScroll = () => {
          const sections = ['overview', 'rounds', 'reviewers', 'emails', 'progress']
          let cur = 'overview'
          const top = el.getBoundingClientRect().top
          for (const s of sections) {
            const node = el.querySelector(`#msd-sec-${s}`)
            if (node && node.getBoundingClientRect().top - top <= 72) cur = s
          }
          setActiveSection(cur)
        }
        el.addEventListener('scroll', onScroll, { passive: true })
        onScroll()
        return () => el.removeEventListener('scroll', onScroll)
      }, [d])

      function jumpTo(section) {
        const el = bodyRef.current
        if (!el) return
        const node = el.querySelector(`#msd-sec-${section}`)
        if (!node) return
        el.scrollTo({ top: node.offsetTop - 10, behavior: 'smooth' })
        setActiveSection(section)
      }

      async function reloadDetail() {
        try {
          const v = await apiGet(`/manuscripts/${encodeURIComponent(id)}`)
          setD(v); setSelStatus(v.status)
        } catch (e) { setErr(e.message) }
      }

      async function saveMeta(fields) {
        if (saving) return
        setActionErr(null)
        setSaving(true)
        try {
          await apiPost('/update/'+encodeURIComponent(id),{...fields,revision:d.revision})
          if (fields.reviewer) setRvEdit(null)
          else if (!fields.flow && !fields.round) setEditingMeta(false)
          await reloadDetail()
          await reload()
          return true
        } catch (e) { setActionErr('保存失败：' + e.message) }
        finally { setSaving(false) }
      }

      const saveReviewers = reviewer => saveMeta({reviewer})

      async function addNote() {
        const note = noteText.trim()
        if (!note) return
        setActionErr(null)
        setNoteBusy(true)
        try {
          await apiPost(`/update/${encodeURIComponent(id)}`, { note })
          setNoteText('')
          await reloadDetail()
          await reload()
        } catch (e) {
          setActionErr('保存进展失败：' + e.message)
        } finally { setNoteBusy(false) }
      }

      const STATUSES = (Array.isArray(statuses) && statuses.length ? statuses : ['初审', '外审', '返修', '终审', '录用', '退稿'])
      const STATUS_OPTIONS = d?.status && !STATUSES.includes(d.status) ? [d.status, ...STATUSES] : STATUSES

      async function saveStatus() {
        if (!selStatus || selStatus === d?.status) return
        if (draft.current || rvEdit || editingMeta) {setActionErr('请先保存或取消编辑');return}
        if (!confirm('仅更正稿件阶段，不会归档轮次或更新决定。正常审稿请使用「轮次与决定」。继续？')) return
        setSaving(true); setActionErr(null)
        try {
          await apiPost(`/update/${encodeURIComponent(id)}`, { status: selStatus, revision:d.revision })
          await reloadDetail()
          await reload()
        } catch (e) { setActionErr('保存状态失败：' + e.message) }
        finally { setSaving(false) }
      }

      const closed = d?.editorial?.closed ?? isClosedStatus(d?.status)
      const reminderDate=d?.reminder_date && nextReminder(d.reminder_start,d.reminder_days,today || localDateStr())
      const canInvite = !closed && !d?.editorial?.waiting && d?.status !== '终审'
      const lastReviewers = d?.rounds?.at(-1)?.reviewers || []
      const isOv = d?.due && d.due < today && !closed
      const userTags = (d?.tags || []).filter(t => t !== 'manuscript')
      const rvs = d?.reviewers ?? []
      const allMsEmails = d?.emails ?? []
      const rvEmailGroups = rvs.filter(r => r.emails?.length > 0)
      const emailTotal = allMsEmails.length + rvEmailGroups.reduce((n, r) => n + r.emails.length, 0)
      const progLines = (() => {
        const lines = (d?.body ?? d?.body_preview ?? '').split('\n')
        const idx = lines.findIndex(l => l.trim() === '## 进度记录')
        return idx >= 0 ? lines.slice(idx + 1).filter(l => l.trim()) : []
      })()

      function secHead(icon, label, count) {
        return h('div', { className: 'msd-sec-head' },
          h('span', { className: 'msd-sec-icon' }, icon),
          h('span', { className: 'msd-sec-name' }, label),
          count !== undefined && h('span', { className: 'msd-sec-count' }, String(count)))
      }

      function sortEmails(list) {
        return [...list].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      }

      function openAssistant(options) {
        if (draft.current || rvEdit || editingMeta || noteText.trim() || saving) {setActionErr('请先保存或取消编辑');return}
        assist({id,...options})
      }
      function renderEmail(em, i) {
        return h('div', { key: (em.id || '') + i, className: 'msd-email-row' },
          h('span', { className: `msd-dir ${em.direction === 'outbound' ? 'out' : 'in'}` }, em.direction === 'outbound' ? '↑发' : '↓收'),
          h('span', { className: 'msd-email-subj' }, em.subject || em.id || '(无主题)'),
          d?.ae && em.direction==='inbound' && allMsEmails.includes(em) && quickBtn('答疑',()=>openAssistant({purpose:'回复作者',question:em.subject || ''})),
          h('span', { className: 'msd-email-meta' }, [em.date, em.folder].filter(Boolean).join('  ')))
      }

      const navItems = [
        { id: 'overview', label: '概览' },
        { id:'rounds',label:'轮次与决定' },
        { id: 'reviewers', label: '审稿人', n: rvs.length },
        { id: 'emails', label: '邮件', n: emailTotal },
        { id: 'progress', label: '进度', n: progLines.length },
      ]

      return h('div', { className: 'msd-overlay', onClick: e => { if (e.target === e.currentTarget) requestClose() } },
        h('div', { className: 'msd-modal', role: 'dialog', 'aria-modal': true },
          // header
          h('div', { className: 'msd-modal-top' },
            h('div', { className: 'msd-modal-title-block' },
              h('div', { className: 'msd-modal-id' }, id),
              h('div', { className: 'msd-modal-title','data-copy':d?.title }, d ? (d.title || '(无标题)') : '…'),
              d?.journal && h('div', { className: 'msd-modal-journal','data-copy':d.journal }, `📰 ${d.journal}`)),
            d && h('button', {
              className: 'msd-btn danger',
              style: { marginTop: -2, fontSize: 11.5 },
              onClick: () => setConfirmDelete(true),
              title: '删除稿件笔记文件（不删除 Thunderbird 邮件）',
            }, '删除稿件'),
            h('button', { className: 'msd-modal-close', onClick: requestClose, 'aria-label': '关闭' }, '✕')),
          // meta bar
          d && h('div', { className: 'msd-modal-meta' },
            h('select', {
              className: 'msd-status-sel', 'aria-label':'手动更正稿件阶段',title:'仅更正阶段，流程操作请用轮次与决定',
              value: selStatus,
              onChange: e => setSelStatus(e.target.value),
            }, ...STATUS_OPTIONS.map(s => h('option', { key: s, value: s }, s))),
            selStatus !== d.status && h('button', { className: 'msd-btn primary', onClick: saveStatus, disabled: saving, style: { fontSize: 11.5 } }, saving ? '保存…' : '保存状态'),
            d.due && h('span', { className: 'msd-meta-pill', 'data-ov': isOv ? '1' : '0' }, isOv ? `⚠ 截止 ${d.due}` : `📅 ${d.due}`),
            d.authors && h('span', { className: 'msd-meta-pill','data-copy':d.authors }, `✍ ${d.authors}`)),
          // sticky section nav (quick jump)
          h('div', { className: 'msd-modal-tabs' },
            ...navItems.map(t => h('button', {
              key: t.id,
              className: `msd-tab${activeSection === t.id ? ' active' : ''}`,
              onClick: () => jumpTo(t.id),
            }, t.label, t.n !== undefined ? h('span', { className: 'msd-tab-count' }, t.n) : null))),
          // body: ALL sections stacked
          h('div', { className: 'msd-modal-body', ref: bodyRef },
            err && h('div', { style: { color: '#dc2626', marginBottom: 10 } }, err),
            actionErr && h('div', { className: 'msd-errbar', style: { margin: '0 0 12px' } }, actionErr),
            !d && !err && h(Fragment, null, ...[90, 60, 75, 50].map((w, i) => h('div', { key: i, className: 'msd-skel', style: { height: 14, width: w + '%', marginBottom: 12 } }))),
            d && h(Fragment, null,
              // ── 概览 ──
              h('section', { id: 'msd-sec-overview', className: 'msd-sec' },
                h('div', { className: 'msd-sec-head-row' },
                  secHead('📄', '概览'),
                  h('button', { className: 'msd-btn', onClick: () => setEditingMeta(v => !v) }, editingMeta ? '取消' : '✎ 编辑')),
                editingMeta
                  ? h(MetaForm, { initial: d, today, onSave: saveMeta, onCancel: () => setEditingMeta(false) })
                  : h(Fragment, null,
                      h('div', { className: 'msd-info-grid' },
                        h('div',{className:'msd-info-cell'},h('div',{className:'msd-fl'},'创建日期'),
                          h('div',{className:'msd-fv'},(d.created || '未知')+(d.created_estimated?'（按首轮开始日期推算）':''))),
                        h('div',{className:'msd-info-cell'},h('div',{className:'msd-fl'},'提醒周期'),
                          h('div',{className:'msd-fv'},periodLabel(d.reminder_days ?? -1),
                            reminderDate && (closed?' · 已暂停':reminderDate===today?' · 今日提醒':' · 下次 '+reminderDate)),
                          d.reminder_start && h('small',null,'起算日期 '+d.reminder_start)),
                        h('div', { className: 'msd-info-cell' }, h('div', { className: 'msd-fl' }, '作者'), h('div', { className: 'msd-fv' }, d.authors || '—')),
                        h('div', { className: 'msd-info-cell' }, h('div', { className: 'msd-fl' }, '类别'), h('div', { className: 'msd-fv' }, d.category || '—')),
                        h('div', { className: 'msd-info-cell' }, h('div', { className: 'msd-fl' }, '期刊'), h('div', { className: 'msd-fv' }, d.journal || '—')),
                        h('div', { className: 'msd-info-cell' }, h('div', { className: 'msd-fl' }, '审稿截止'), h('div', { className: 'msd-fv', style: isOv ? { color: '#dc2626', fontWeight: 600 } : {} }, d.due || '—')),
                      ),
                      userTags.length > 0 && h('div', { className: 'msd-sec-tags' },
                        h('div', { className: 'msd-fl' }, '标签'),
                        h('div', { className: 'msd-tags-row' }, ...userTags.map(t => h('span', { key: t, className: 'msd-tag' }, t)))))
              ),
              d.ae && h('section',{className:'msd-sec'},
                h('strong',null,'作者沟通'),
                h('div',{className:'msd-actions'},
                  quickBtn('索取材料',()=>openAssistant({collect:true})),quickBtn('回复作者',()=>openAssistant({purpose:'回复作者'})),
                  quickBtn('初审清单',()=>openAssistant({page:'初审清单'})),
                  quickBtn('进度核对',()=>openAssistant({page:'进度核对'})),quickBtn('报告 QC',()=>openAssistant({page:'报告 QC'})),
                  quickBtn('多轮 Summary',()=>openAssistant({ids:['summary']})))),
              h(EditorialPanel,{key:JSON.stringify([d.status,d.rounds?.length,d.target,d.response,d.decision,d.attachments]),d,draft,statuses:STATUS_OPTIONS,save:saveMeta,busy:saving || !!rvEdit || editingMeta,renderEmail}),
              // ── 审稿人 ──
              h('section', { id: 'msd-sec-reviewers', className: 'msd-sec' },
                h('div', { className: 'msd-sec-head-row' },
                  secHead('👥', '审稿人 · R'+((d.rounds?.length || 0)+1), rvs.length),
                  canInvite && h('button', { className: 'msd-btn', disabled:saving || !!rvEdit,onClick: () => setRvEdit({ index: 'new' }) }, '＋ 添加审稿人')),
                canInvite && !rvEdit && lastReviewers.filter(r=>r.status==='已回稿' && !rvs.some(x=>r.email ? x.email?.toLowerCase()===r.email.toLowerCase() : r.name===x.name)).map(r=>
                  h('button',{className:'msd-btn',key:r.reviewer_id,onClick:()=>setRvEdit({index:'new',preset:{name:r.name,email:r.email,affiliation:r.affiliation}})},'复邀 '+(r.name || r.email))),
                rvEdit && rvEdit.index === 'new' && h('div', { className:'msd-rv-card',style:{padding:10} },
                  h(ReviewerForm,{options:d.recommendations,initial:{invited_date:today,...rvEdit.preset},onCancel:()=>setRvEdit(null),onSave:saveReviewers})),

                canInvite && rvs.length === 0 && !rvEdit && h('div', { className: 'msd-empty' }, '尚无审稿人记录，点击「＋ 添加审稿人」创建'),
                rvs.length > 0 && h('div', { className: 'msd-rv-list' },
                  ...rvs.map((r, ri) => h('div', { key: ri, className: 'msd-rv-card' },
                    rvEdit && rvEdit.index === ri
                      ? h('div', { style: { padding: 10 } },
                          h(ReviewerForm, {
                            options:d.recommendations,initial: {...r,...rvEdit.preset},
                            onCancel: () => setRvEdit(null),
                            onSave: data => saveReviewers(data),
                          }))
                      : h(Fragment, null,
                          h('div', { className: 'msd-rv-head' },
                            h('div', { style: { flex: 1, minWidth: 0 } },
                              h('div', { className: 'msd-rv-name' }, r.name || '未命名'),
                              (r.affiliation || r.email) && h('div', { className: 'msd-rv-affil' }, r.affiliation && h('span',{'data-copy':r.affiliation},r.affiliation),r.affiliation && r.email?' · ':'',r.email && h('span',{'data-copy':r.email,title:'右键复制邮箱'},r.email))),
                            h('span', { className: 'msd-rv-status', 'data-s': r.status }, r.withdrawn ? '已退出' : r.status || '邀请中'),
                            h('button', { className: 'msd-btn', style: { fontSize: 11, padding: '2px 8px' }, disabled:closed || saving || !!rvEdit,onClick: () => setRvEdit({ index: ri }) }, '编辑'),
                            h('button', {
                              disabled:closed || saving || !!rvEdit,className: 'msd-btn danger', style: { fontSize: 11, padding: '2px 8px' },
                              onClick: () => {
                                if (confirm(`删除审稿人「${r.name || r.email || '未命名'}」？`)) {
                                  saveReviewers({ reviewer_id:r.reviewer_id, remove:true })
                                }
                              },
                            }, '删除')),
                          canInvite && h(ReviewerActions,{r,today,edit:preset=>setRvEdit({index:ri,preset}),save:saveReviewers,busy:saving || !!rvEdit}),
                          r.status==='已回稿' && (r.review || r.recommendation) && h('p',{className:'msd-review-text'},[r.recommendation && '建议'+r.recommendation,r.review].filter(Boolean).join(' · ')),
                          (r.invited_date || r.due_date || r.submitted) && h('div', { className: 'msd-rv-dates' },
                            r.submitted && h('span',null,'回稿：'+r.submitted),
                            r.invited_date && h('span', null, `邀请：${r.invited_date}`),
                            r.due_date && (() => {
                              const rvOverdue = canInvite && r.due_date < today && ['已接受','逾期'].includes(r.status)
                              return h('span', { style: { color: rvOverdue ? '#dc2626' : 'inherit' } }, `截止：${r.due_date}${rvOverdue ? ' ⚠' : ''}`)
                            })()),
                          h('div', { className: 'msd-rv-emails' },
                            (r.emails?.length ?? 0) === 0
                              ? h('div', { className: 'msd-rv-empty' }, '暂无往来邮件')
                              : r.emails.map((em, ei) => h('div', { key: ei, className: 'msd-rv-email-row' },
                                  h('span', { className: `msd-dir ${em.direction === 'outbound' ? 'out' : 'in'}` }, em.direction === 'outbound' ? '↑发' : '↓收'),
                                  h('span', {'data-copy':em.subject || em.id, style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, em.subject || em.id),
                                  h('span', { style: { fontSize: 10.5, color: 'gray', flexShrink: 0 } }, em.date || '')))))))),
              ),
              // ── 邮件 ──
              h('section', { id: 'msd-sec-emails', className: 'msd-sec' },
                secHead('✉️', '往来邮件', emailTotal),
                emailTotal === 0
                  ? h('div', { className: 'msd-empty' }, '暂无关联邮件。在 Thunderbird 中将邮件拖入对应的稿件文件夹后点「🔄 同步邮件」（审稿人按收发邮箱自动归类）。')
                  : h('div', null,
                      allMsEmails.length > 0 && h('div', { className: 'msd-email-sec' },
                        h('div', { className: 'msd-email-sec-title' }, '📮 稿件往来', h('span', { className: 'msd-sec-sub' }, `（${allMsEmails.length}）`)),
                        ...sortEmails(allMsEmails).map(renderEmail)),
                      ...rvEmailGroups.map((r, ri) => h('div', { key: ri, className: 'msd-email-sec' },
                        h('div', { className: 'msd-email-sec-title' }, `👤 ${r.name}`, h('span', { className: 'msd-sec-sub' }, `（${r.emails.length}）`)),
                        ...sortEmails(r.emails).map(renderEmail))))
              ),
              // ── 进度 ──
              h('section', { id: 'msd-sec-progress', className: 'msd-sec' },
                secHead('🕘', '进度记录', progLines.length),
                h('div', { className: 'msd-note-row' },
                  h('input', {
                    className: 'msd-input',
                    value: noteText,
                    placeholder: '记录一条进展，例如：已发出外审邀请',
                    onChange: e => setNoteText(e.target.value),
                    onKeyDown: e => { if (e.key === 'Enter') addNote() },
                    'aria-label': '新增进展记录',
                    maxLength: 300,
                  }),
                  h('button', {
                    className: 'msd-btn primary',
                    onClick: addNote,
                    disabled: noteBusy || !noteText.trim(),
                  }, noteBusy ? '保存…' : '添加记录')),
                progLines.length === 0
                  ? h('div', { className: 'msd-empty' }, '暂无进度记录')
                  : h('div', { className: 'msd-log', style: { marginTop: 10 } }, progLines.join('\n'))
              ),
            ))),
            confirmDelete && d && h(DeleteManuscriptModal, {
              id,
              title: d.title || '',
              onClose: () => setConfirmDelete(false),
              onDeleted,
            })
          )
    }

    // ── Status manager modal ────────────────────────────────────────────────
    function StatusModal({ onClose, onSaved, rows }) {
      const settingsVersion = useRef(null)
      const [entries, setEntries] = useState(null)
      const [initialStatuses, setInitialStatuses] = useState([])
      const [migrationTargets, setMigrationTargets] = useState({})
      const [err, setErr] = useState(null)
      const [saving, setSaving] = useState(false)
      useEffect(() => {
        apiGet('/settings')
          .then(v => {
            const list = Array.isArray(v.statuses) ? v.statuses : []
            setInitialStatuses(list)
            setMigrationTargets({})
            settingsVersion.current = v.revision
            setEntries(list.map(s => ({ name: s, original: s, closed:(v.closed || []).includes(s) })))
          })
          .catch(e => setErr(e.message))
      }, [])
      useEffect(() => {
        const h = e => { if (e.key === 'Escape') onClose() }
        document.addEventListener('keydown', h)
        return () => document.removeEventListener('keydown', h)
      }, [onClose])
      const statusCounts = {}
      for (const r of rows || []) {
        if (r && r.status) statusCounts[r.status] = (statusCounts[r.status] || 0) + 1
      }
      const names = (entries || []).map(e => e.name.trim())
      const finalNames = [...new Set(names.filter(Boolean))]
      const renamedOrigins = new Set((entries || [])
        .filter(e => e.original && e.name.trim() && e.original !== e.name.trim())
        .map(e => e.original))
      const removed = initialStatuses.filter(s => !finalNames.includes(s) && !renamedOrigins.has(s))
      const pendingMigrations = removed.filter(s => (statusCounts[s] || 0) > 0)
      function targetFor(s) {
        const chosen = migrationTargets[s]
        if (chosen && finalNames.includes(chosen)) return chosen
        return finalNames.length === 1 ? finalNames[0] : ''
      }
      function update(i, val) { setEntries(prev => prev.map((e, idx) => idx === i ? { ...e, name: val } : e)) }
      function remove(i) {
        if (!entries) return
        if (entries.length <= 1) { setErr('至少保留一个状态'); return }
        const row = entries[i]
        const label = row?.name?.trim() || '未命名状态'
        const count = row?.original ? (statusCounts[row.original] || 0) : 0
        if (count > 0 && !confirm(`移除状态「${label}」后，其下 ${count} 篇稿件需要在保存时迁移到其他状态。继续？`)) return
        setErr(null)
        setEntries(prev => prev.filter((_, idx) => idx !== i))
      }
      function add() {
        if (entries && entries.length >= 30) { setErr('最多 30 个状态'); return }
        setErr(null)
        setEntries(prev => [...(prev || []), { name: '', original: null }])
      }
      async function save() {
        if (names.length === 0) { setErr('至少保留一个状态'); return }
        if (names.some(n => !n)) { setErr('状态名称不能为空'); return }
        const statuses = [...new Set(names)]
        if (statuses.length !== names.length) { setErr('状态名称不能重复'); return }
        const renames = (entries || [])
          .filter(e => e.original && e.name.trim() && e.original !== e.name.trim())
          .map(e => ({ from: e.original, to: e.name.trim() }))
        const migrations = []
        for (const s of pendingMigrations) {
          const to = targetFor(s)
          if (!to) { setErr(`请为状态「${s}」选择迁移目标`); return }
          migrations.push({ from: s, to })
        }
        setSaving(true); setErr(null)
        try {
          await apiPost('/settings', { statuses, renames, migrations, revision:settingsVersion.current, closed:entries.filter(e=>e.closed).map(e=>e.name.trim()) })
          onSaved()
          onClose()
        } catch (e) { setErr(e.message) } finally { setSaving(false) }
      }
      return h('div', { className: 'msd-overlay', onClick: e => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'msd-modal', style: { width: 480 }, role: 'dialog', 'aria-modal': true },
          h('div', { className: 'msd-modal-top' },
            h('div', { className: 'msd-modal-title-block' },
              h('div', { className: 'msd-modal-title' }, '⚙ 状态管理'),
              h('div', { className: 'msd-modal-journal' }, '重命名会把现有稿件迁移到新名称；移除状态时，其下稿件需迁移到保留状态。')),
            h('button', { className: 'msd-modal-close', onClick: onClose, 'aria-label': '关闭' }, '✕')),
          h('div', { className: 'msd-modal-body' },
            err && h('div', { className: 'msd-form-err' }, err),
            !entries && h('div', { className: 'msd-skel', style: { height: 40 } }),
            entries && entries.map((e, i) => {
              const count = e.original ? (statusCounts[e.original] || 0) : 0
              return h('div', { key: i, className: 'msd-status-row' },
                h('label',{style:{whiteSpace:'nowrap'}},h('input',{type:'checkbox',checked:!!e.closed,onChange:()=>setEntries(entries.map(x=>x===e?{...x,closed:!x.closed}:x))}),'结稿'),
                h('input', { className: 'msd-input', value: e.name, placeholder: '状态名称', onChange: ev => update(i, ev.target.value) }),
                count > 0 && h('span', { className: 'msd-status-count', title: '该状态下的现有稿件数' }, `${count} 篇`),
                h('button', { className: 'msd-btn danger', onClick: () => remove(i), title: '从可选状态中移除' }, '✕'))
            }),
            h('button', { className: 'msd-btn', onClick: add, style: { marginTop: 4 } }, '＋ 添加状态'),
            pendingMigrations.length > 0 && h('div', { className: 'msd-migrate-box' },
              h('div', { className: 'msd-migrate-title' }, '删除状态后的稿件迁移'),
              h('div', { className: 'msd-migrate-hint' }, '以下状态已移除，保存时会把其下稿件迁移到所选状态，并追加进度记录。'),
              ...pendingMigrations.map(s => {
                const target = targetFor(s)
                return h('div', { key: s, className: 'msd-migrate-row' },
                  h('span', { className: 'msd-migrate-from' }, `「${s}」 ${statusCounts[s] || 0} 篇`),
                  h('span', { className: 'msd-migrate-arrow' }, '→'),
                  finalNames.length > 0
                    ? h('select', {
                        className: 'msd-input',
                        value: target,
                        onChange: ev => setMigrationTargets(prev => ({ ...prev, [s]: ev.target.value })),
                        style: { width: 'auto', flex: 1, minWidth: 0 },
                        'aria-label': `状态「${s}」的迁移目标`,
                      },
                        h('option', { value: '' }, '请选择迁移目标'),
                        ...finalNames.map(n => h('option', { key: n, value: n }, n)))
                    : h('span', { className: 'msd-migrate-warn' }, '请先添加一个目标状态'))
              }))),
          h('div', { className: 'msd-modal-footer' },
            h('button', { className: 'msd-btn', onClick: onClose }, '取消'),
            h('button', { className: 'msd-btn primary', onClick: save, disabled: saving || !entries }, saving ? '保存…' : '保存'))))
    }

    // ── BoardPage ──────────────────────────────────────────────────────────
    function MailRow({ item, rows }) {
      const [id, select] = useState(rows.find(m => m.id === item.manuscript_id)?.id || '')
      const [owner, assign] = useState('')
      const [busy, wait] = useState(false)
      const [error, fail] = useState('')
      const reviewers = rows.find(m => m.id === id)?.reviewer_summary || []
      async function resolve(action) {
        wait(true); fail('')
        try {
          await apiPost('/mail-review', { action, message_id: item.id, manuscript_id: id, reviewer_id: owner })
          await reload()
        } catch (e) { fail(e.message) } finally { wait(false) }
      }
      return h('article', { className: 'msd-line' },
        h('strong', {'data-copy':item.subject || item.id}, item.subject || item.id),
        h('div', null, [item.date, item.folder, item.reason].filter(Boolean).join(' · ')),
        h('div', { className: 'msd-actions' },
          h('select', { 'aria-label':'稿件', className:'msd-input', value:id, onChange:e => { select(e.target.value); assign('') } },
            h('option',{value:''},'选择稿件'), ...rows.map(m => h('option',{key:m.id,value:m.id},m.id+' · '+m.title))),
          h('select', { 'aria-label':'关联对象', className:'msd-input', value:owner, onChange:e => assign(e.target.value) },
            h('option',{value:''},'稿件往来'), ...reviewers.map(r => h('option',{key:r.reviewer_id,value:r.reviewer_id}, r.name || r.reviewer_id))),
          ...[['attach','仅关联'],['submit','关联并标记已回稿'],['ignore','忽略']].map(([action,label]) =>
            h('button',{key:action,className:'msd-btn',disabled:busy || (action !== 'ignore' && !id) || (action === 'submit' && !owner),
              onClick:()=>resolve(action)},label))),
        error && h('div',{role:'alert',className:'msd-form-err'},error))
    }

    function dayTasks(st,date) {
      return date===st.today ? st.tasks || [] : st.dailyTasks?.[date] || []
    }
    function taskNotices(task) {
      if (task.notices) return task.notices.filter(n=>!n.deadline)
      // Older board responses join the individual notices with a full-width semicolon.
      return (task.reason || '').split('；').filter(Boolean).map(label => ({
        label,
        kind:label.startsWith('周期提醒 · ') ? 'reminder' : label.startsWith('等待') ? 'waiting' : 'action'
      }))
    }
    function WorkList({ view, st, open, switchView, search, assist, date=st.today, selectDate }) {
      const [taskFilter,setTaskFilter] = useState('all')
      const mail = st.pending || []
      const matches = t => searchText(t).includes(searchText(search))
      const rows = new Map(st.rows.map(m => [m.id,m]))
      const filters = [['all','全部'],['action','需要操作'],['reminder','需要提醒'],['waiting','等待他人']]
      const tasks = dayTasks(st,date)
        .map(t => ({...t, notices:taskNotices(t)}))
        .filter(t => matchAll(rows.get(t.id),search,[]) || matches(t.reason) || matches(t.deadline) || matches(t.group))
      const tasksFor = kind => kind==='all' ? tasks : tasks.filter(t=>t.notices.some(n=>n.kind===kind))
      const visibleTasks = tasksFor(taskFilter)
      const dateLabel = label => date===st.today ? label : label?.replaceAll('今天截止','当日截止')
      const items = mail.filter(m => [m.subject,m.reason,m.manuscript_id].some(matches))
      return h('div',{className:'msd-work'},
        view === '统计分析' ? h(Fragment,null,
          h('h3',null,'本轮审稿统计'),
          ...Object.entries(st.stats || {}).map(([k,v]) => h('div',{key:k,className:'msd-line msd-pair'},k,h('strong',null,v))),
          h('p',null,'用时按自然日计算，仅计入起止日期完整的记录。接受率包含已回稿和逾期审稿人。'),
          h('h3',null,'各阶段稿件数'),
          ...st.columns.map(c => h('div',{key:c.status,className:'msd-line msd-pair'},c.status,h('strong',null,c.manuscripts.length)))) :
        view === '邮件中心' ? h(Fragment,null,
          h('h3',null,'待人工确认'),
          items.length ? items.map(item => h(MailRow,{key:item.id,item,rows:st.rows})) :
            h('p',null,search ? '没有匹配的邮件' : '暂无待确认邮件。整理邮件后，归属不确定的审稿邮件会列在这里。')) :
        h(Fragment,null,
          h('h3',{'aria-live':'polite'},'每日待办 · '+date),
          h('div',{className:'msd-day-strip',role:'group','aria-label':'选择待办日期'},
            ...['前天','昨天','今天','明天','后天'].map((label,i)=>{
              const day=addDays(st.today,i-2)
              const count=dayTasks(st,day).length
              return h('button',{key:day,type:'button','aria-pressed':day===date,'aria-label':label+' '+day+' '+count+' 篇',
                onClick:()=>selectDate(day===st.today?'':day)},h('strong',null,label),h('span',null,day.slice(5).replace('-','/')),h('small',null,count+' 篇'))
            })),
          date!==st.today && h('p',null,date<st.today?'按当前稿件记录回算，已处理或已结稿的事项可能不再显示。':'按当前稿件进度预计，实际待办会随处理结果更新。'),
          date===st.today && mail.length > 0 && h('button',{className:'msd-btn',onClick:()=>switchView('邮件中心')},mail.length+' 封邮件待确认'),
          h('div',{className:'msd-task-filters',role:'group','aria-label':'按事项类型筛选'},
            ...filters.map(([kind,label])=>h('button',{key:kind,type:'button',className:'msd-task-pill',
              'data-kind':kind,'aria-pressed':kind===taskFilter,onClick:()=>setTaskFilter(kind)},
              label,h('span',{className:'msd-task-filter-count'},tasksFor(kind).length)))),
          !visibleTasks.length && h('p',{role:'status'},search || taskFilter!=='all' ? '没有匹配的待办' : '暂无稿件待办'),
          h('div',{className:'msd-task-list'},
            ...visibleTasks.map(t=>{
              const m = rows.get(t.id)
              return h('div',{key:t.id},h('button',{className:'msd-task','data-rank':t.priority,onClick:()=>open(t.id)},
                h('span',{className:'msd-task-heading'},
                  h('small',{'data-copy':t.id},t.id+'　'+m.status+' · R'+m.round),
                  h('strong',{'data-copy':m.title},m.title || '未命名稿件')),
                h('span',{className:'msd-task-body'},
                  h('span',{className:'msd-task-notices'},...t.notices.map((n,i)=>h('span',{
                    key:i,className:'msd-task-pill','data-kind':n.kind
                  },dateLabel(n.label)))),
                  m.reviewer_count > 0 && h('small',null,'回稿 '+t.reports+'/'+t.target+'　待回稿 '+(t.committed-t.reports)+'　邀请中 '+t.pending)),
                h('span',{className:'msd-task-end'},dateLabel(t.deadline) || '查看详情',t.due && h('small',null,t.due))),
                st.phrases && h('div',{className:'msd-actions'},
                  quickBtn('索取材料',()=>assist({id:t.id,collect:true})),quickBtn('回复作者',()=>assist({id:t.id,purpose:'回复作者'})),
                  m.status==='初审' && quickBtn('初审清单',()=>assist({id:t.id,page:'初审清单'})),
                  date===st.today && m.ae?.events.length>0 && quickBtn('核对通知',()=>assist({id:t.id,page:'进度核对'})),
                  t.reports>0 && quickBtn('报告 QC',()=>assist({id:t.id,page:'报告 QC'})),
                  m.status==='终审' && quickBtn('多轮 Summary',()=>assist({id:t.id,ids:['summary']}))))
            }))))
    }

    function HistoryPanel({record,save,busy,renderEmail,options,statuses,editing,setEditing}) {
      const [fields,setFields] = useState({})
      const reviewers = record.reviewers || []
      const form = [
        ['target','目标审稿人数','number'],['status','归档阶段','select'],
        ['started','开始日期','date'],['due','截止日期','date'],['decided','决定日期','date'],
        ['decision','编辑决定'],['response','作者回复'],['attachments','附件路径或链接']
      ]
      async function submit(change) {
        if (await save({history:{number:record.number,...change}})) {
          setEditing(null)
          setFields({})
        }
      }
      const cancel = () => { setEditing(null); setFields({}) }
      const editReviewer = r => h(ReviewerForm,{initial:r,historical:true,options,
        onSave:reviewer=>submit({reviewer}),onCancel:cancel})
      const button = (label,fn) => h('button',{className:'msd-btn',disabled:busy || editing!==null,onClick:fn},label)
      const dates = entries => h('div',{className:'msd-dates'},...entries.filter(([,v])=>v).map(([k,v])=>h('span',{key:k},k+' '+v)))
      const mail = (list,label) => list?.length > 0 && h('details',{className:'msd-thread'},
        h('summary',null,label+' · '+list.length+' 封'),...list.map(renderEmail))
      const reports = reviewers.filter(r=>r.status==='已回稿').length
      return h(Fragment,null,
        editing==='fields' ? h('div',{className:'msd-form-card'},
          h('p',null,'仅更正 R'+record.number+' 的历史记录，当前审稿阶段保持不变。'),
          h('div',{className:'msd-form-grid'},...form.map(([key,label,type])=>{
            const props = {className:'msd-input',value:fields[key] ?? record[key] ?? '',
              onChange:e=>setFields({...fields,[key]:e.target.value})}
            return h('label',{key},label,type==='select'
              ? h('select',props,...[...new Set([record.status,...statuses])].filter(Boolean).map(v=>h('option',{key:v,value:v},v)))
              : type ? h('input',{...props,type}) : h('textarea',props))
          })),
          h('div',{className:'msd-actions'},
            h('button',{className:'msd-btn',onClick:cancel},'取消'),
            h('button',{className:'msd-btn primary',disabled:busy || !Object.keys(fields).length,onClick:()=>submit({fields})},'保存历史更正'))) :
          h(Fragment,null,
            h('div',{className:'msd-history-top'},
              h('div',{className:'msd-history-head'},
                h('div',null,h('div',{className:'msd-caption'},'R'+record.number+' 编辑决定 · '+(record.status || '归档')),
                  h('strong',{className:'msd-verdict'},record.decision || '未记录')),
                h('div',{className:'msd-right'},h('span',{className:'msd-caption'},'回稿　'),
                  h('strong',{className:'msd-count'},reports+' / '+(record.target || '—')))),
              dates([['开始',record.started],['决定',record.decided],['截止',record.due]])),
            h('dl',{className:'msd-facts'},
              h('dt',null,'作者回复'),h('dd',null,record.response || '未记录'),
              h('dt',null,'附件'),h('dd',null,record.attachments || '未记录')),
            mail(record.emails,'稿件往来')),
        h('div',{className:'msd-history-head msd-history-list'},h('strong',null,'历史审稿人'),
          h('span',{className:'msd-caption'},reviewers.length+' 位'),
          h('div',{className:'msd-right'},button('补录审稿人',()=>setEditing('new')))),
        editing==='new' && editReviewer({}),
        ...reviewers.map(r=>h('article',{key:r.reviewer_id,className:'msd-report'},
          editing===r.reviewer_id ? h(Fragment,null,editReviewer(r),
            h('button',{className:'msd-btn danger',disabled:busy,onClick:()=>{
              if (confirm('移除 R'+record.number+' 中的 '+(r.name || r.email)+' 及其意见？邮件将保留在该轮。'))
                submit({reviewer:{reviewer_id:r.reviewer_id,remove:true}})
            }},'移除此审稿人')) : h(Fragment,null,
            h('div',{className:'msd-history-head'},
              h('strong',{'data-copy':r.name || r.email},r.name || r.email),r.email && r.name && h('span',{'data-copy':r.email},r.email),
              h('span',{className:'msd-rv-status','data-s':r.status},r.withdrawn?'已退出':r.status),
              r.status==='已回稿' && r.recommendation && h('span',{className:'msd-recommend','data-v':r.recommendation},'建议'+r.recommendation),
              h('div',{className:'msd-right'},button('更正审稿人',()=>setEditing(r.reviewer_id)))),
            dates([['邀请',r.invited_date],['截止',r.due_date],['回稿',r.submitted]]),
            r.review && h('div',{className:'msd-report-text'},r.review)),
          mail(r.emails,'审稿往来'))))
    }

    function EditorialPanel({d,draft,save,busy,renderEmail,statuses}) {
      const [form,set] = useState({target:d.target || '2',response:d.response || '',decision:d.decision || '',attachments:d.attachments || ''})
      const [action,choose] = useState(null)
      const [due,setDue] = useState('')
      const [reason,explain] = useState('')
      const [settingsOpen,toggleSettings] = useState(false)
      const [selected,select] = useState(null)
      const [editing,setEditing] = useState(null)
      const rounds = d.rounds || []
      const n = rounds.length+1
      const s = d.editorial
      const dirty = Object.keys(form).some(k => form[k] !== (d[k] || (k === 'target' ? '2' : '')))
      useEffect(()=>{draft.current = editing!==null || dirty || !!(action && (reason || due))},[editing,dirty,action,reason,due])
      if (!s) return h('div',{className:'msd-warnbar'},'请重启 DSH 加载新版审稿流程。')
      const archive = action && ['revise','verify'].includes(action.key)
      const incomplete = archive && (!d.decision?.trim() || !(d.response?.trim() || d.attachments?.trim()))
      const record = selected == null ? null : rounds[selected]
      return h('section',{className:'msd-sec msd-flow',id:'msd-sec-rounds'},
        h('div',{className:'msd-history-head'},
          h('strong',null,'审稿轮次'),
          h('div',{className:'msd-round-tabs'},
            ...rounds.map((r,i)=>h('button',{key:i,className:'msd-btn','aria-pressed':selected===i,disabled:editing!==null,onClick:()=>select(i)},'R'+r.number+' · 历史')),
            h('button',{className:'msd-btn','aria-pressed':selected==null,disabled:editing!==null,onClick:()=>select(null)},'R'+n+' · 当前')),
          record ? h('button',{className:'msd-btn msd-right',disabled:busy || editing!==null,onClick:()=>setEditing('fields')},'编辑轮次') :
            !s.closed && h('button',{className:'msd-btn msd-right','aria-expanded':settingsOpen,'aria-controls':'msd-round-settings',
              onClick:()=>toggleSettings(!settingsOpen)},'本轮设置'+(dirty?' · 未保存':''))),
        record ? h(Fragment,null,
          h(HistoryPanel,{key:selected,record,save,busy,renderEmail,options:d.recommendations,statuses,editing,setEditing}),
          h('button',{className:'msd-btn',disabled:editing!==null,onClick:()=>select(null)},'返回 R'+n+' 当前轮次')) :
        h(Fragment,null,
          h('div',{className:'msd-progress-row'},
            h('strong',null,'R'+n+' · '+d.status),
            h('progress',{value:s.reports,max:Number(d.target),'aria-label':'回稿进度'}),
            h('span',null,'回稿 '+s.reports+'/'+d.target+'　待回稿 '+s.active+'　待回复 '+s.pending)),
          h('p',{role:'status'},s.hint),
          s.waiting && !settingsOpen && h('button',{className:'msd-btn',onClick:()=>toggleSettings(true)},d.response?'查看作者回复':'登记作者回复'),
          d.decision && h('p',null,'已记录决定　',d.decision),
          s.closed ? h('p',null,[d.response,d.attachments].filter(Boolean).join(' · ')) :
          h(Fragment,null,
            h('div',{className:'msd-actions'},
              ...s.actions.map(a=>h('button',{key:a.key,className:'msd-btn'+(a.key==='reject'?' danger':''),
                'aria-pressed':action?.key===a.key,disabled:busy,onClick:()=>{choose(a);setDue('');explain('');if (dirty || (s.waiting && !d.response && !d.attachments)) toggleSettings(true)}},a.label))),
            action && h('div',{className:'msd-flow-confirm'},
              h('strong',null,d.status+' → '+action.to+((archive || action.key==='archive')?'　归档 R'+n+' 并开启 R'+(n+1):'')),
              h('p',null,(archive || action.key==='archive')?'保留上轮意见和邮件，新轮次单独记录审稿人。':action.closes?'结稿后停止待办提醒。':'切换阶段后将使用新的截止日期。',
                '仅更新工作台，不发送邮件。'),
              !s.ready && d.status==='外审' && h('p',null,'尚未收齐目标意见，请确认是否提前结束外审。'),
              !action.closes && h('label',null,action.to==='返修'?'作者返修截止':'新阶段截止（留空清除原日期）',
                h('input',{type:'date',className:'msd-input',value:due,onChange:e=>setDue(e.target.value)})),
              h('label',null,'编辑说明',h('textarea',{className:'msd-input',value:reason,onChange:e=>explain(e.target.value)})),
              (dirty || incomplete) && h('p',null,dirty?'请先保存下方本轮记录。':'请先在下方保存返修决定和作者回复或修订稿。'),
              h('div',{className:'msd-actions'},
                h('button',{className:'msd-btn primary',disabled:busy || dirty || !!incomplete,
                  onClick:()=>save({flow:{key:action.key,due,reason}})},'确认'+action.label),
                h('button',{className:'msd-btn',onClick:()=>choose(null)},'取消'))),
            settingsOpen && h('div',{className:'msd-settings',id:'msd-round-settings'},
              h('div',{className:'msd-form-grid'},
                ...[['target','目标审稿人数'],['decision','补录编辑决定（不切换阶段）'],['response','作者回复'],['attachments','附件路径或链接']].map(([key,label]) =>
                  h('label',{key},label,h(key==='response' || key==='attachments'?'textarea':'input',{className:'msd-input',type:key==='target'?'number':'text',min:1,max:100,
                    value:form[key],onChange:e=>set({...form,[key]:e.target.value})})))),
              h('div',{className:'msd-actions'},
                h('button',{className:'msd-btn',onClick:()=>{
                  set({target:d.target || '2',response:d.response || '',decision:d.decision || '',attachments:d.attachments || ''})
                  toggleSettings(false)
                }},dirty?'取消修改':'收起'),
                h('button',{className:'msd-btn primary',disabled:busy || !dirty,onClick:()=>save({round:form})},'保存本轮记录'))))))
    }

    function ReviewerActions({r,today,edit,save,busy}) {
      const invited = r.status === '邀请中'
      const accepted = ['已接受','逾期'].includes(r.status)
      const overdue = r.status === '逾期' || (accepted && r.due_date && r.due_date < today)
      const follow = invited && ((r.invited_date && addDays(r.invited_date,5) <= today) || (r.due_date && r.due_date < today))
      const update = fields => save({reviewer_id:r.reviewer_id,...fields})
      const button = (label,fn) => h('button',{className:'msd-btn',disabled:busy,onClick:fn},label)
      return h('div',{className:'msd-rv-actions'},
        follow && h('span',null,'邀请未回复，建议跟进'),
        overdue && h('strong',null,'审稿逾期，建议催审'),
        invited && button('接受邀请',()=>update({status:'已接受'})),
        (invited || accepted) && button('登记回稿',()=>edit({status:'已回稿',submitted:today})),
        accepted && button('延期 7 天',()=>edit({status:'已接受',due_date:addDays(r.due_date>today?r.due_date:today,7)})),
        (invited || accepted) && button(invited?'拒绝邀请':'退出审稿',()=>edit({status:'已拒绝'})),
        r.status === '已回稿' && !r.review && button('补充意见',()=>edit({})),
        r.status === '已拒绝' && h('span',null,'本轮不计入有效人数'))
    }

    function AnalysisView({open,search,rows}) {
      const [data,setData]=useState({candidates:[],cards:[]})
      const [date,setDate]=useState(localDateStr())
      const [status,setStatus]=useState('全部')
      const [busy,setBusy]=useState(false)
      const [err,setErr]=useState('')
      const [ready,setReady]=useState(false)
      const seq=useRef(0)
      async function load() {
        const n=++seq.current
        try {
          const d=await apiGet('/analysis')
          if (n===seq.current) {setData(d);setReady(true)}
        } catch(e) { if(n===seq.current)setErr(e.message) }
      }
      const running=data.candidates.some(c=>c.running)
      useEffect(()=>{load();return ()=>{seq.current++}},[rows])
      useEffect(()=>{
        if (!running || busy) return
        const timer=setInterval(load,6000)
        return ()=>clearInterval(timer)
      },[running,busy])
      async function post(actions) {
        if (busy) return
        setBusy(true);setErr('')
        const errors=[]
        for (const a of actions) {
          try { await apiPost('/analysis',a) }
          catch(e){errors.push(a.id+' · '+e.message)}
        }
        if (actions[0].action==='start' || actions[0].action==='retry') {setDate(localDateStr());setStatus('全部')}
        if (errors.length) setErr(errors.join('；'))
        await load()
        if (actions[0].action==='accept') await reload()
        setBusy(false)
      }
      const matches=(...values)=>searchText(values.join(' ')).includes(searchText(search))
      const list=data.candidates.filter(c=>matches(c.id,c.title))
      const pending=list.filter(c=>!c.running)
      const cards=data.cards.filter(c=>(!date || c.day===date || c.handledDay===date) &&
        matches(c.id,c.title,c.label,c.from,c.subject,c.basis,c.next,c.before,c.after,c.applied,c.mid,...(c.sources || []).flatMap(s=>[s.contact,s.subject,s.mid])))
      const shown=cards.filter(c=>status==='全部'||status===c.state).sort((a,b)=>Number(b.state==='待确认')-Number(a.state==='待确认'))
      const stamp=n=>new Date(n).toLocaleString('zh-CN',{hour12:false})
      const button=(label,fn,primary=false)=>h('button',{className:'msd-btn'+(primary?' primary':''),disabled:busy,onClick:fn},label)
      const start=rows=>post(rows.map(c=>({id:c.id,action:'start'})))
      return h('div',{className:'msd-work'},h('div',{className:'msd-analysis'},
        h('div',{className:'msd-analysis-line'},
          h('h2',null,'邮件分析'),
          button('刷新结果',()=>{setErr('');load()}),
          pending.length>1 && button('分析新邮件 · '+pending.length+' 篇',()=>start(pending),true)),
        h('p',{className:'msd-muted'},'先核对邮件归属。每篇稿件独立分析，每次最多 5 封。必要时可只读补查同稿往来。摘要和正文片段会发送给当前模型，不读取附件。'),
        err && h('div',{className:'msd-errbar',role:'alert'},err),
        !ready && !err && h('p',null,'正在读取分析记录…'),
        list.length>0 && h('div',{className:'msd-analysis-queue'},...list.map(c=>h('div',{key:c.id,className:'msd-analysis-line'},
          h('button',{className:'msd-analysis-link','data-copy':c.id,onClick:()=>open(c.id)},c.id),
          h('span',{'data-copy':c.title,style:{flex:1}},c.title),
          c.error && h('span',{style:{color:'#d97706'}},c.error),
          h('span',{className:'msd-muted'},c.count+' 封'),
          c.running ? h('strong',{role:'status'},'分析中…') : button(c.error?'重试':'分析此稿',()=>start([c]),pending.length===1)))),
        h('div',{className:'msd-analysis-line',style:{marginTop:22}},
          h('h3',null,'分析结果'),
          h('input',{type:'date',className:'msd-input','aria-label':'分析或处理日期',style:{flex:'0 1 146px'},value:date,onChange:e=>setDate(e.target.value)}),
          button('今天',()=>setDate(localDateStr())),button('全部日期',()=>setDate(''))),
        h('div',{className:'msd-analysis-filter'},...['全部','待确认','已接受','已拒绝','失效'].map(s=>
          h('button',{key:s,'aria-pressed':status===s,onClick:()=>setStatus(s)},s+' '+cards.filter(c=>s==='全部'||s===c.state).length))),
        ready && !shown.length && h('p',{className:'msd-muted'},!data.cards.length && !list.length && !search ?
          '暂无待分析来信。请先整理或同步邮件，核对稿件归属后再分析。':'没有符合条件的记录。可切换日期或清空搜索。'),
        ...shown.map(c=>{
          const decide=action=>post([{id:c.id,key:c.key,action}])
          return h('article',{className:'msd-proposal',key:c.key,'data-state':c.state},
            h('div',{className:'msd-analysis-line'},
              h('button',{className:'msd-analysis-link','data-copy':c.id,onClick:()=>open(c.id)},c.id),
              h('strong',{style:{flex:1},'data-copy':c.title},c.title),
              h('span',{className:'msd-muted'},'R'+c.round+' · '+stamp(c.created)),
              h('strong',null,c.stale?'待重新核对':c.state)),
            h('div',{className:'msd-analysis-change'},h('strong',{'data-copy':c.label},c.label),
              h('span',null,c.before),' → ',h('b',null,c.after)),
            h('div',{className:'msd-analysis-reason'},h('strong',null,'依据'),h('span',null,c.basis),
              h('strong',null,'下一步'),h('span',null,c.next)),
            h('div',{className:'msd-muted',style:{marginTop:12}},
              h('span',{'data-copy':c.subject},c.subject || '(无主题)'),' · ',h('span',{'data-copy':c.from?.match(/<([^>]+)>/)?.[1] || c.from},c.from),
              ' · ',c.date,c.truncated?' · 正文已截断':'',c.attachments?' · 未读附件 '+c.attachments+' 件':''),
            c.sources?.length>0 && h('details',{className:'msd-analysis-sources'},
              h('summary',null,'AI 补查的往来邮件 · '+c.sources.length+' 封'),
              ...c.sources.map(s=>h('div',{key:s.mid+'@'+s.folder},
                h('span',{className:'msd-muted'},[s.date,s.direction==='outbound'?'发出':'收到',s.round?'R'+s.round:'',s.match].filter(Boolean).join(' · ')),
                h('strong',{'data-copy':s.subject},s.subject || '(无主题)'),
                h('span',{'data-copy':s.contact},s.contact),
                h('small',{'data-copy':s.mid},s.folder+' · '+s.mid)))),
            h('div',{className:'msd-analysis-line msd-analysis-foot'},
              h('details',null,h('summary',null,'邮件标识'),h('span',{'data-copy':c.mid},c.folder+' · '+c.mid)),
              c.handled ? h('span',null,stamp(c.handled)+' · '+(c.applied || '稿件未改动')) :
              h(Fragment,null,
                c.stale && h('span',null,'稿件已变化，请重新分析'),
                button('拒绝',()=>decide('reject')),
                c.stale ? button('标为失效并退回待分析',()=>decide('retry')) :
                  button(c.kind==='note'?'接受并记入进度':'接受并应用',()=>decide('accept'),true))))
        })))
    }

    const purposes=['索取材料','回复作者','内部汇报','其他话术']
    const quickBtn=(label,fn,props={})=>h('button',{type:'button',className:'msd-btn',onClick:fn,...props},label)
    const selectBox=(label,value,items,change,props={})=>h('select',{'aria-label':label,className:'msd-input',value,
      onChange:e=>change(e.target.value),...props},...items.map(item=>{
        const [v,t]=Array.isArray(item)?item:[item,item]
        return h('option',{key:v,value:v},t)
      }))
    function questionType(text) {
      const rules=[
        ['askExtension',/延期|延长|extension|more time|extend/i],['invoice',/发票|invoice|billing/i],
        ['price',/费用|折扣|减免|apc|discount|waiver|fee/i],['upload',/上传|故障|upload|error|technical/i],
        ['authorship',/署名|作者顺序|authorship|add.*author/i],['proofChange',/校样|更正|proof|correction/i],
        ['reference',/引用|citation|reference/i],['gaQuestion',/图文摘要|graphical abstract/i],
        ['fast',/加急|expedite|urgent publication/i],['status',/进度|进展|status|progress/i],
        ['appeal',/申诉|appeal/i]
      ]
      return rules.find(([,re])=>re.test(text))?.[0] || 'received'
    }
    function PhrasePanel({st,d,initial,dirty}) {
      const labels=st.labels
      const storageKey='msd.phrases.v1'
      const [prefs,setPrefs]=useState(()=>{
        try {return JSON.parse(localStorage.getItem(storageKey) || 'null') || {custom:[],stars:[],recent:[]}}
        catch {return {custom:[],stars:[],recent:[],broken:true}}
      })
      const [notice,tell]=useState('')
      const [query,search]=useState('')
      const [question,ask]=useState(initial.question || '')
      const [editing,edit]=useState(null)
      const [fields,fill]=useState({})
      const [rid,choose]=useState(initial.rid || '')
      const cards=[...prefs.custom,...st.phrases.filter(c=>!prefs.custom.some(x=>x.id===c.id))]
      const requested=initial.collect?st.checklist.filter(([k])=>d?.precheck[k]==='待索取' && cards.some(c=>c.id===k)).map(([k])=>k):initial.ids
      const initialId=requested?.[0] || (initial.purpose==='回复作者'?questionType(initial.question || ''):'files')
      const [id,pick]=useState(initialId)
      const card=cards.find(c=>c.id===id) || cards[0]
      const [tab,filter]=useState(initial.purpose || card.purpose)
      const [bundle,setBundle]=useState(requested?.slice(1) || [])
      const [checked,checkCard]=useState(!!requested?.length)
      function toggleMaterial(c) {
        tell('')
        if (!checked) {select(c);checkCard(true);return}
        if (c.id===id) {
          if (bundle.length) {pick(bundle[0]);setBundle(bundle.slice(1))}
          else checkCard(false)
          return
        }
        setBundle(bundle.includes(c.id)?bundle.filter(k=>k!==c.id):[...bundle,c.id])
      }
      const r=d?.reviewers.find(x=>x.reviewer_id===rid)
      const internal=card.purpose==='内部汇报'
      function values(c,r,overrides) {
        const reviewer=c.group==='审稿人' || c.id==='office'
        const log=(r?r.reminders:d?.author_log) || []
        const reminderLog=log.filter(x=>x.kind!=='office' && (!r || r.status==='邀请中' || x.kind!=='invite'))
        const pretty=date=>date && Number.isFinite(Date.parse(date)) ? new Date(date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'}):date
        return {manuscript_id:d?.manuscript_id,title:d?.title,journal:d?.journal,round:d?String(d.rounds.length+1):'',
          author_names:d?.authors,report_count:d?String(d.ae.reports):'',reviewer_name:r?.name,recipient:r?.name,review_link:r?.review_link,
          due_date:pretty(reviewer?r?.due_date:d?.due),ms_link:d?.rules.ms_link,email:r?r.email:d?.rules.author_email,
          agreed:r?pretty(r.agreed):d?'N/A':'',count:d?String(reminderLog.length):'',last:pretty(reminderLog.at(-1)?.date) || (d?'N/A':''),
          date:pretty(st.today),summary:d?.summary,qc:d?.qc,signature:prefs.signature,...overrides}
      }
      const reviewer=card.group==='审稿人' || card.id==='office'
      const auto=values(card,r,fields)
      const selected=[card,...bundle.map(k=>cards.find(c=>c.id===k)).filter(Boolean)]
      const body=selected.map((x,i)=>(selected.length>1?(i+1)+'. ':'')+x.body).join('\n\n')
      const subject=selected.length>1?'[{{journal}}] {{manuscript_id}} – Additional information':card.subject
      const whole='Dear {{recipient}},\n\n'+body+'\n\nKind regards,\n{{signature}}'
      const [full,expand]=useState(false)
      const pattern=/\{\{([a-zA-Z][\w]*)\}\}/g
      const render=(text,vars=auto)=>text.replace(pattern,(match,k)=>Object.hasOwn(vars,k) && vars[k]?.trim()?vars[k].trim():match)
      const missing=text=>!text.trim() || /\{\{|\}\}/.test(render(text))
      const keys=[...new Set([...((full?whole:body)+' '+subject).matchAll(pattern)].map(x=>x[1]))]
      function save(patch) {
        if (prefs.broken) {tell('本机话术配置读取失败，未覆盖原数据');return false}
        const next={...prefs,...patch}
        try {localStorage.setItem(storageKey,JSON.stringify(next));setPrefs(next);return true}
        catch {tell('无法保存，请检查浏览器存储权限');return false}
      }
      function select(c) {
        pick(c.id);fill({});setBundle([]);checkCard(c.purpose==='索取材料');expand(false);tell('')
        if (c.group!=='审稿人' && c.id!=='office') choose('')
      }
      function changeTab(t) {
        search('');filter(t)
        const c=cards.find(x=>x.purpose===t)
        if (c) {select(c);checkCard(false)}
      }
      async function copy(text,c=card,vars=auto) {
        const output=render(text,vars)
        if (!output.trim() || /\{\{|\}\}/.test(output)) {tell('请先补全正文中的变量');return}
        try {await navigator.clipboard.writeText(output)}
        catch {tell('复制失败，请检查剪贴板权限');return}
        if (save({recent:[c.id,...prefs.recent.filter(k=>k!==c.id)].slice(0,20)})) tell('已复制到剪贴板')
      }
      function quickCopy(c) {
        if (c.id===id) {checkCard(true);return copy(visible)}
        const person=c.group==='审稿人' || c.id==='office'?r:null
        select(c)
        return copy(c.body,c,values(c,person,{}))
      }
      function startEdit(c) {dirty.current=!!c;edit(c);tell('')}
      function saveEdit() {
        const c={...editing,name:editing.name.trim(),body:editing.body.trim()}
        if (!c.name || !c.body || /\{\{|\}\}/.test((c.subject+c.body).replace(pattern,''))) return tell('请填写名称、正文并检查 {{变量名}}')
        if (!save({custom:[c,...prefs.custom.filter(x=>x.id!==c.id)]})) return
        startEdit(null);search('');filter(c.purpose);select(c)
      }
      const list=query.trim()?cards.filter(c=>[c.name,c.group,c.subject,c.body,c.purpose].join(' ').toLowerCase().includes(query.trim().toLowerCase())):
        tab==='最近'?prefs.recent.map(k=>cards.find(c=>c.id===k)).filter(Boolean):
        cards.filter(c=>tab==='全部' || (tab==='收藏'?prefs.stars.includes(c.id):c.purpose===tab))
      function exportCards() {
        const data=cards.map(c=>({...c,star:prefs.stars.includes(c.id)})).sort((a,b)=>Number(b.star)-Number(a.star)||purposes.indexOf(a.purpose)-purposes.indexOf(b.purpose))
        const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
        const a=document.createElement('a')
        a.href=url;a.download='AE-cards.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
      }
      const material=card.purpose==='索取材料'
      const visible=full?whole:body
      const alert=h('div',{role:'status'},notice || (prefs.broken?'本机话术配置读取失败':''))
      if (editing) return h('div',{className:'ae-scroll'},
        h('h3',null,'编辑话术'),selectBox('用途',editing.purpose,purposes,v=>edit({...editing,purpose:v})),
        ...[['name','中文场景'],['subject','英文主题'],['body','英文正文']].map(([k,label])=>h('label',{key:k},label,
          h(k==='body'?'textarea':'input',{className:'msd-input',rows:8,value:editing[k],onChange:e=>edit({...editing,[k]:e.target.value})}))),
        h('p',null,'可用 {{manuscript_id}}、{{title}}、{{due_date}}、{{reviewer_name}} 等。自定义变量需手填。只保存通用文字。'),
        quickBtn('保存话术',saveEdit),quickBtn('取消',()=>startEdit(null)),alert)
      return h(Fragment,null,
        h('div',{className:'msd-tabs'},...purposes.concat('收藏','最近','全部').map(t=>quickBtn(t,()=>changeTab(t),{key:t,'aria-pressed':!query && tab===t}))),
        h('div',{className:'ae-split'},
          h('div',{className:'ae-catalog'},h('small',null,'点名称复制正文，勾选可合并材料'),
            h('input',{className:'msd-input',type:'search',autoFocus:true,placeholder:'搜索全部 '+cards.length+' 张话术',value:query,onChange:e=>search(e.target.value)}),
            h('div',{className:'ae-scroll'},!list.length && h('p',null,'暂无匹配话术'),
              ...list.map(c=>{
                const star=prefs.stars.includes(c.id)
                return h('div',{key:c.id,className:'ae-item','data-selected':c.id===id || bundle.includes(c.id)},
                  material && c.purpose==='索取材料' && h('input',{type:'checkbox',checked:checked && (c.id===id || bundle.includes(c.id)),
                    'aria-label':'合并 '+c.name,onChange:()=>toggleMaterial(c)}),
                  quickBtn(c.name,()=>quickCopy(c),{title:'点击复制正文 · '+c.body}),
                  quickBtn(star?'★':'☆',()=>save({stars:star?prefs.stars.filter(k=>k!==c.id):[...prefs.stars,c.id]}),{'aria-label':(star?'取消收藏':'收藏')+c.name} ))
              })),
            h('div',{className:'msd-actions'},quickBtn('新建话术',()=>startEdit({name:'',body:'',subject:'',purpose:purposes.includes(tab)?tab:purposes[0],group:'自定义',id:crypto.randomUUID()})),
              quickBtn('导出到扩展',exportCards,{title:'仅导出通用模板和收藏标记，不包含自动填入的稿件信息'}))),
          h('div',{className:'ae-scroll'},
            tab==='回复作者' && h('div',{className:'msd-actions'},
              h('input',{className:'msd-input',placeholder:'输入来信主题或问题关键词，中英文均可',value:question,onChange:e=>ask(e.target.value)}),
              quickBtn('匹配答复',()=>{search('');select(cards.find(c=>c.id===questionType(question)))},{disabled:!question.trim()})),
            h('div',{className:'msd-actions'},h('strong',null,card.name),h('small',null,card.group,card.page?' · P'+card.page:''),
              quickBtn('编辑',()=>startEdit(card))),
            reviewer && d && selectBox('联系对象',rid,[['',card.id==='office'?'作者':'选择审稿人'],...d.reviewers.map(x=>[x.reviewer_id,x.name || x.email])],v=>{choose(v);fill({});tell('')}),
            ['extend','extendReview','waive'].includes(id) && h('p',null,'请先核实审批结果，再使用这段答复。'),
            ['before','early','today','late','invite','enough'].includes(id) && h('p',null,'先核对内部系统是否已发。人工补发时请核对审稿链接及原稿 PDF。'),
            id==='office' && h('p',null,'次数仅统计本轮已登记提醒，请与内部系统核对。'),
            id==='summary' && !d?.summary && h('p',null,'请关联有审稿记录的稿件。'),
            id==='qc' && !d?.qc && h('p',null,'请在「报告 QC」中填写每份已回稿报告的检查结果。'),
            h('div',{className:'ae-fields'},...keys.filter(k=>!['summary','qc'].includes(k)).map(k=>h('label',{key:k},Object.hasOwn(labels,k)?labels[k]:k,
              h('input',{className:'msd-input','aria-invalid':!Object.hasOwn(auto,k) || !auto[k]?.trim(),value:Object.hasOwn(auto,k)?auto[k] || '':'',
                onChange:e=>{fill({...fields,[k]:e.target.value});tell('')}})))),
            full && quickBtn('记住署名',()=>save({signature:auto.signature}),{disabled:!auto.signature}),
            subject && h('p',null,render(subject)),h('div',{className:'ae-preview'},render(visible)),
            h('div',{className:'msd-actions'},
              quickBtn(full?'复制完整正文':'复制正文',()=>copy(visible),{className:'msd-btn primary',disabled:missing(visible)}),
              subject && quickBtn('复制主题',()=>copy(subject),{disabled:missing(subject)}),
              !internal && quickBtn(full?'仅段落':'添加称呼与落款',()=>expand(!full)),
              missing(visible) && h('small',null,'补全正文变量后可复制'),alert))))
    }

    function AEForm({title,action,initial,save,fields,dirty,children,rid='',busy,closed}) {
      const [data,set]=useState(initial)
      const changed=JSON.stringify(data)!==JSON.stringify(initial)
      useEffect(()=>set(initial),[JSON.stringify(initial)])
      const warnings=[]
      if (action==='qc') {
        if (+data.total>3) warnings.push('推荐超过 3 篇')
        if (+data.self>0) warnings.push('核对自引相关性')
        if (data.anonymous==='N') warnings.push('含身份信息')
        if ([data.related,data.phd,data.papers].includes('N')) warnings.push('核对资格或报告相关性')
      }
      return h('section',null,h('h3',null,title),
        h('fieldset',{className:'ae-fields',disabled:closed || busy},...fields.map(([key,label,options,link])=>{
          function update(v) {
            const next={...data,[key]:v}
            dirty.current=JSON.stringify(next)!==JSON.stringify(initial)
            set(next)
          }
          return h('label',{key},label,Array.isArray(options)?selectBox(label,data[key],options,update):
            h('input',{className:'msd-input',type:options || 'text',value:data[key],onChange:e=>update(e.target.value)}),link)
        })),
        warnings.length>0 && h('p',null,warnings.join(' · ')),
        h('div',{className:'msd-actions'},!closed && quickBtn('保存'+title,()=>save({action,rid,data}),{disabled:busy || !changed,className:'msd-btn primary'}),
          changed && h('small',null,'尚未保存'),children))
    }
    function AERecords({d,st,initial,go,save,busy,dirty,closed}) {
      const p=d.ae
      const reports=d.reviewers.filter(x=>x.status==='已回稿')
      const qc=initial.page==='报告 QC'
      const people=qc?reports:d.reviewers
      const [rid,setRid]=useState(initial.rid || people[0]?.reviewer_id || '')
      const r=people.find(x=>x.reviewer_id===rid)
      const yn=[['','待核对'],['Y','是'],['N','否']]
      function phrase(id,person) {go({ids:[id],rid:person})}
      const person=people.length>0 && selectBox('审稿人',rid,people.map((x,i)=>[x.reviewer_id,(qc?'R'+(i+1)+' · ':'')+(x.name || x.email)+' · '+(qc?x.qc?.result || '待检查':x.status)]),v=>{
        if (!dirty.current || confirm('放弃未保存的修改？')) {dirty.current=false;setRid(v)}
      })
      const form=props=>h(AEForm,{dirty,busy,save,closed,...props})
      if (initial.page==='初审清单') {
        const materialIds=st.checklist.filter(([k])=>d.precheck[k]==='待索取' && st.phrases.some(c=>c.id===k)).map(([k])=>k)
        const done=st.checklist.filter(([k])=>['已通过','不适用'].includes(d.precheck[k])).length
        return h('div',{className:'ae-scroll'},
          h('div',{className:'msd-actions'},h('strong',null,'已核对 '+done+' / '+st.checklist.length),
            quickBtn('合并索取已保存的 '+materialIds.length+' 项',()=>go({ids:materialIds}),{disabled:!materialIds.length})),
          form({title:'初审清单',action:'pre',initial:Object.fromEntries(st.checklist.map(([k])=>[k,d.precheck[k] || '未检查'])),
            fields:st.checklist.map(([k,t,n])=>[k,t+' · P'+n,st.phrases.some(c=>c.id===k)?st.states:st.states.filter(x=>x!=='待索取'),
              st.phrases.some(c=>c.id===k)?quickBtn('查看话术',()=>phrase(k)):null])}))
      }
      if (qc) return h('div',{className:'ae-scroll'},
        h('div',{className:'msd-actions'},person,quickBtn('生成 Report QC',()=>phrase('qc'),{disabled:!d.qc}),quickBtn('多轮 Summary',()=>phrase('summary'))),
        !reports.length && h('p',null,'当前轮次还没有已回稿的报告。'),
        r && h(Fragment,null,h('p',null,'建议 '+(r.recommendation || '未记录')+(r.recommendation==='录用'?' · Accept 报告需额外复核':'')+'　请检查报告正文是否含审稿人姓名及自引。'),
          r.review && h('details',null,h('summary',null,'查看报告'),h('p',{className:'ae-preview'},r.review)),
          form({key:rid,rid,title:'报告 QC',action:'qc',
            initial:{...Object.fromEntries(Object.keys(st.qcFields).map(k=>[k,''])),checked:'N',result:'待复核',...r.qc},
            fields:[...Object.entries(st.qcFields).map(([k,t])=>[k,t,['papers','phd','related','anonymous'].includes(k)?yn:k==='country'?'text':'number']),
              ['checked','额外复核已完成',[['N','否'],['Y','是']]],['result','QC 结果',['待复核','通过','不通过']]]})),
        reports.length>0 && !d.qc && h('p',null,'所有报告的检查字段填齐后可生成汇报。'))
      if (initial.page==='规则设置') return h('div',{className:'ae-scroll'},
        h('p',null,'自动模式适用于 Brain Sciences 或 brainsci- 稿号。零人接受时，手册 P5 要求 12 个有效邀请，P12 要求至少 10 个。'),
        form({title:'规则设置',action:'rules',initial:d.rules,fields:[
          ['ae_mode','本稿手册提醒',[['','自动匹配'],['on','启用'],['off','关闭']]],
          ['zero_target','零人接受时有效邀请数',['12','10']],['ms_link','稿件链接','url'],['author_email','作者联系邮箱','email'],
          ['revision_type','返修类型',[['','根据决定'],'大修','小修']],
          ['revision_sent','返修通知时间（本地）','datetime-local'],['revision_started','作者已开始返修',yn]
        ]}))
      return h('div',{className:'ae-scroll'},
        h('h3',null,'外审进度 · 第 '+(d.rounds.length+1)+' 轮'),
        h('p',null,'同意 '+p.agreed+'/'+p.goal+'（含资格待核 '+p.unverified+'）　有效邀请 '+p.active+'/'+p.required+'　已失效 '+p.inactive+'　已回稿 '+p.reports+'　QC 通过 '+p.valid+'/'+p.target),
        p.hints.map(msg=>h('p',{key:msg},msg)),
        h('h3',null,'系统通知核对'),
        h('p',null,'请先到内部系统查看发送记录。这里只登记已核实的处理结果，不会发信。'),
        !p.enabled && h('p',null,'本稿暂未启用手册提醒，可在规则设置中启用。'),
        p.enabled && !p.events.length && h('p',null,'暂无待核对的通知。'),
        ...(p.enabled?p.events:[]).map(e=>h('div',{className:'msd-line',key:e.rid+e.kind},
          h('strong',null,e.when+' · '+e.label),
          h('div',{className:'msd-actions'},
            e.due && !closed && quickBtn(e.kind==='office'?'已申请办公室协助':'确认今天已发',()=>{
              if (confirm('确认今天已处理「'+e.label+'」？')) save({action:'record',rid:e.rid,kind:e.kind})
            },{disabled:busy || dirty.current}),
            quickBtn(e.kind==='office'?'生成 Office Reminder':'查看补发话术',()=>phrase(e.kind,e.rid))))),
        h('h3',null,'本轮处理记录'),
        ...[...d.reviewers.map(x=>[x.name || x.email,x.reminders]),['作者',d.author_log]].flatMap(([name,log])=>(log || []).map((entry,i)=>
          h('p',{key:name+i},entry.date+' · '+name+' · '+(st.phrases.find(c=>c.id===entry.kind)?.name || entry.kind)))),
        h('div',{className:'msd-actions'},person,quickBtn('Office Reminder',()=>phrase('office',d.status==='返修'?'':rid)),
          quickBtn('规则与返修时间',()=>go({page:'规则设置'}))),
        r && form({key:rid,rid,title:'审稿人信息',action:'contact',initial:{qualified:r.qualified || '',agreed:r.agreed || '',review_link:r.review_link || ''},
          fields:[['qualified','符合邀请资格',yn],['agreed','实际同意日期','date'],['review_link','专属审稿链接','url']]}))
    }

    function Assistant({st,start,close}) {
      const [initial,set]=useState(start)
      const [id,choose]=useState(start.id || '')
      const [d,load]=useState(null)
      const [message,tell]=useState('')
      const [busy,saving]=useState(false)
      const ref=useRef(null),dirty=useRef(false)
      const page=initial.page || '快捷话术'
      function allow() {
        if (busy || (dirty.current && !confirm('放弃未保存的修改？'))) return false
        dirty.current=false;return true
      }
      function go(next) {if (allow()) {tell('');set(next)}}
      function exit() {if (allow()) close()}
      useEffect(()=>{
        const dialog=ref.current
        dialog.showModal()
        return ()=>dialog.close()
      },[])
      useEffect(()=>{
        let live=true
        if (id) apiGet('/manuscripts/'+encodeURIComponent(id)).then(data=>{if(live)load(data)}).catch(err=>{if(live)tell(err.message)})
        return ()=>{live=false}
      },[id])
      async function save(ae) {
        if (busy) return
        if (ae.action==='record' && dirty.current) return tell('请先保存审稿人信息')
        saving(true);tell('')
        try {
          await apiPost('/update/'+encodeURIComponent(id),{revision:d.revision,ae})
          dirty.current=false
          await reload()
          load(await apiGet('/manuscripts/'+encodeURIComponent(id)))
          tell('已保存')
        } catch(e) {tell(e.message+'，请核对后重试')}
        finally {saving(false)}
      }
      const closed=st.closed?.includes(d?.status)
      return h('dialog',{className:'msd-modal ae-dialog',ref,onCancel:e=>{e.preventDefault();exit()},'aria-label':'作者沟通与审稿助手'},
        h('div',{className:'msd-modal-top'},h('strong',null,'作者沟通与审稿助手'),
          selectBox('关联稿件',id,[['','不关联稿件'],...st.rows.map(m=>[m.id,m.id+' · '+m.title])],v=>{
            if (allow()) {load(null);choose(v);set({});tell('')}
          },{disabled:busy}),quickBtn('关闭',exit,{disabled:busy})),
        h('div',{className:'msd-tabs'},...['快捷话术','初审清单','进度核对','报告 QC','规则设置'].map(t=>
          quickBtn(t,()=>go({page:t}),{key:t,'aria-pressed':page===t,disabled:busy || (!id && t!=='快捷话术')})),
          d && quickBtn('多轮 Summary',()=>go({ids:['summary']})),
          h('span',{role:'status'},busy?'保存中…':message || (id && !d?'正在读取稿件…':closed?'已结稿 · 只读':''))),
        (!id || d) && h(page==='快捷话术'?PhrasePanel:AERecords,{key:JSON.stringify([id,initial]),st,d,initial,go,save,busy,dirty,closed}))
    }


    function BoardPage() {
      const st = useSyncExternalStore(store.sub, store.get, store.get)
      const [selectedId, setSelectedId] = useState(null)
      const [colSorts, setColSorts] = useState({})
      const [colWidths, setColWidths] = useState(loadColWidths)
      const [resizingCol, setResizingCol] = useState(null)
      const resizeCleanupRef = useRef(null)
      const [search, setSearch] = useState('')
      const [activeFilters, setActiveFilters] = useState([])
      const [draggingId, setDraggingId] = useState(null)
      const [dragOverCol, setDragOverCol] = useState(null)
      const [dateFrom, setDateFrom] = useState('')
      const [dateTo, setDateTo] = useState('')
      const [quickFilter, setQuickFilter] = useState(null)
      const [rvOverdueOnly, setRvOverdueOnly] = useState(false)
      const [statusOpen, setStatusOpen] = useState(false)
      const [dropError, setDropError] = useState(null)
      const [syncing, setSyncing] = useState(false)
      const [syncResult,setSyncResult] = useState(null)
      const [syncMsg, setSyncMsg] = useState(null)
      const [syncTone, setSyncTone] = useState('ok')
      const [newOpen, setNewOpen] = useState(false)
      const [emailOpen, setEmailOpen] = useState(false)
      const [view,setView] = useState('稿件看板')
      const [taskDate,selectDate]=useState('')
      const selectedDay=st.dailyTasks?.[taskDate]?taskDate:st.today
      function switchView(v) { setSearch(''); selectDate(''); setView(v); reload() }
      const noticeTimer = useRef(null)

      useEffect(() => {
        reload()
        // Refresh after midnight, including when a suspended tab becomes visible again.
        let day=localDateStr()
        function checkDay() {
          const current=localDateStr()
          if (current===day) return
          day=current
          reload()
        }
        const timer=setInterval(checkDay,30000)
        timer.unref?.()
        document.addEventListener('visibilitychange',checkDay)
        return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',checkDay)}
      }, [])
      useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current) }, [])
      useEffect(() => {
        try {
          if (typeof localStorage !== 'undefined') localStorage.setItem(COL_WIDTH_KEY, JSON.stringify(colWidths))
        } catch { /* storage unavailable */ }
      }, [colWidths])
      useEffect(() => () => {
        if (resizeCleanupRef.current) resizeCleanupRef.current()
      }, [])

      function showNotice(text, tone = 'ok', ms = 10000) {
        setSyncMsg(text)
        setSyncTone(tone)
        if (noticeTimer.current) clearTimeout(noticeTimer.current)
        noticeTimer.current = setTimeout(() => setSyncMsg(null), ms)
      }

      function beginResize(status, event) {
        if (event.button !== undefined && event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        const colEl = event.currentTarget?.closest?.('.msd-col')
        const startWidth = colEl ? colEl.getBoundingClientRect().width : 240
        const startX = event.clientX
        setResizingCol(status)
        const move = ev => {
          const width = Math.max(COL_MIN_WIDTH, Math.min(COL_MAX_WIDTH, Math.round(startWidth + ev.clientX - startX)))
          setColWidths(prev => (prev[status] === width ? prev : { ...prev, [status]: width }))
        }
        const finish = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', finish)
          window.removeEventListener('pointercancel', finish)
          document.body.style.cursor = ''
          document.body.style.userSelect = ''
          resizeCleanupRef.current = null
          setResizingCol(null)
        }
        if (resizeCleanupRef.current) resizeCleanupRef.current()
        resizeCleanupRef.current = finish
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', finish)
        window.addEventListener('pointercancel', finish)
      }

      function resetColWidth(status) {
        setColWidths(prev => {
          if (!(status in prev)) return prev
          const next = { ...prev }
          delete next[status]
          return next
        })
      }

      const today = st.today || localDateStr()

      const allChips = useMemo(() => {
        const set = new Set()
        for (const m of st.rows) {
          for (const t of (m.tags || [])) { if (t && t !== 'manuscript') set.add(String(t).toLowerCase()) }
          if (m.journal !== null && m.journal !== undefined && m.journal !== '') set.add(String(m.journal).toLowerCase())
          if (m.category !== null && m.category !== undefined && m.category !== '') set.add(String(m.category).toLowerCase())
        }
        return [...set].sort()
      }, [st.rows])

      function toggleFilter(chip) {
        setActiveFilters(prev => prev.includes(chip) ? prev.filter(x => x !== chip) : [...prev, chip])
      }

      const deadlineCounts = useMemo(() => {
        const activeRows = st.rows.filter(m => !isClosedStatus(m.status))
        const month = monthRange(today)
        return {
          overdue: activeRows.filter(m => m.due && m.due < today).length,
          week: activeRows.filter(m => m.due && m.due >= today && m.due <= addDays(today, 7)).length,
          month: activeRows.filter(m => m.due && m.due >= month.start && m.due <= month.end).length,
          reviewer: st.rows.filter(m => (m.reviewer_overdue ?? 0) > 0 && !isClosedStatus(m.status)).length,
        }
      }, [st.rows, today])

      function deadlineChip(label, active, count, title, onClick) {
        return h('span', {
          className: `msd-chip warm${active ? ' active' : ''}`,
          title,
          role: 'button', tabIndex: 0,
          onClick,
          onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } },
        }, label, count > 0 && h('span', { className: 'msd-chip-count' }, String(count)))
      }

      async function handleDrop(targetStatus) {
        if (!draggingId || !targetStatus) return
        const ms = st.rows.find(m => (m.manuscript_id ?? m.id) === draggingId)
        if (!ms || ms.status === targetStatus) { setDraggingId(null); setDragOverCol(null); return }
        if ((isClosedStatus(targetStatus) || isClosedStatus(ms.status) || [ms.status,targetStatus].includes('返修')) &&
            !confirm('仅移动看板阶段，不会归档轮次或登记决定。若要处理返修或结稿，请进入「轮次与决定」。仍要移动？')) {
          setDraggingId(null); setDragOverCol(null); return
        }
        setDropError(null)
        try {
          await apiPost(`/update/${encodeURIComponent(draggingId)}`, { status: targetStatus, revision:st.rows.find(m=>m.id === draggingId)?.revision })
          await reload()
        } catch (e) {
          setDropError('状态更新失败：' + e.message)
          setTimeout(() => setDropError(null), 6000)
        }
        setDraggingId(null); setDragOverCol(null)
      }

      async function doSync() {
        if (syncing) return
        setSyncing(true); setSyncResult(null); setSyncMsg(null); setDropError(null)
        try {
          const r = await apiPost('/sync', {})
          const parts = [
            `扫描 ${r.scanned_folders ?? 0} 个文件夹`,
            `新挂载 ${r.attached ?? 0} 封`,
          ]
          if (r.created?.length) parts.push('补建 '+r.created.length+' 个目录')
          if (r.filed) parts.push('归档 '+r.filed+' 封')
          if (r.missing?.length) parts.push('缺少 '+r.missing.length+' 个目录')
          if (r.corrected) parts.push('其中纠正归属 '+r.corrected+' 封')
          if (r.updated) parts.push('更新 '+r.updated+' 封')
          if (r.queued) parts.push('待确认 '+r.queued+' 封')
          if (r.skipped_dup) parts.push('跳过 '+r.skipped_dup+' 封')
          setSyncResult({...r,summary:parts.join('，')})
          await reload()
        } catch (e) {
          showNotice('同步失败：' + e.message, 'err')
        } finally { setSyncing(false) }
      }

      const totalActive = st.columns.reduce((n, c) => !isClosedStatus(c.status) ? n + (c.manuscripts?.length ?? 0) : n, 0)

      const [copyMsg,setCopyMsg]=useState('')
      const copyTimer=useRef(null)
      useEffect(()=>()=>clearTimeout(copyTimer.current),[])
      async function copyField(e) {
        const el=e.target.closest?.('[data-copy],.msd-card-id,.msd-card-title,.msd-modal-id,.msd-rv-name,.msd-fv,.msd-email-subj,.msd-card-journal')
        const value=(el?.dataset.copy || el?.textContent || '').trim()
        if (!value || value==='—') return
        e.preventDefault()
        e.stopPropagation()
        try {
          await navigator.clipboard.writeText(value)
          setCopyMsg('已复制')
        } catch { setCopyMsg('复制失败，请检查剪贴板权限') }
        clearTimeout(copyTimer.current)
        copyTimer.current=setTimeout(()=>setCopyMsg(''),1600)
      }
      const [assistant,assist]=useState(null)
      const [refresh,updateDetail]=useState(0)
      useEffect(()=>{
        const hotkey=e=>{
          if (e.altKey && e.code==='KeyQ' && !assistant && !selectedId && !newOpen && !statusOpen && !emailOpen && st.phrases) {
            e.preventDefault();assist({})
          }
        }
        document.addEventListener('keydown',hotkey)
        return ()=>document.removeEventListener('keydown',hotkey)
      },[assistant,selectedId,newOpen,statusOpen,emailOpen,st.phrases])
      return h('div', { className: 'msd-root', onContextMenu:copyField },
        assistant && st.phrases && h(Assistant,{st,start:assistant,close:()=>{assist(null);if(selectedId)updateDetail(n=>n+1)}}),
        copyMsg && h('div',{className:'msd-copy-feedback',role:'status'},copyMsg),
        h('div', { className: 'msd-toolbar' },
          h('div', { className: 'msd-logo' },
            h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' },
              h('rect', { x: 1, y: 2, width: 14, height: 12, rx: 2 }),
              h('path', { d: 'M1 6h14M6 2v12M10.5 2v12' })),
            '审稿工作台'),
          !st.loading && h('span', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary,gray)' } }, `进行中 ${totalActive} 篇`),
          h('div', { className: 'msd-toolbar-right' },
            view !== '统计分析' && h('input', { className: 'msd-search', type: 'search', placeholder: view==='分析结果'?'搜稿号、姓名、依据…':view === '邮件中心' ? '搜索邮件…' : '搜索稿件…', value: search, onChange: e => setSearch(e.target.value), 'aria-label': '全局搜索' }),
            st.phrases && quickBtn('快捷话术',()=>assist({}),{title:'作者沟通与审稿助手 · Alt + Q'}),
            h('button', { className: 'msd-btn primary', onClick: () => setNewOpen(true), title: '新建稿件并尝试创建 Thunderbird 文件夹' }, '＋ 新建稿件'),
            h('button', { className: 'msd-btn', onClick: () => setEmailOpen(true), title: '按邮件主题匹配稿号、设置通配符和 AI 增强整理' }, '📬 整理邮件'),
            h('button', { className: 'msd-btn', onClick: doSync, disabled: syncing, title: '按稿号核对文件夹。启用自动归档后会补建缺失目录并移动已关联的收件箱邮件' }, syncing ? '⏳ 同步中…' : '🔄 同步邮件'),
            h('button',{className:'msd-btn',onClick:()=>switchView('分析结果'),title:'核对归属后，按稿件启动独立分析'},'分析邮件'),
            h('button', { className: 'msd-btn', onClick: () => setStatusOpen(true), title: '自定义状态阶段' }, '⚙ 状态'),
            h('button', { className: 'msd-btn', onClick: reload, title: '刷新' }, '↻ 刷新'))),

        dropError && h('div', { className: 'msd-errbar' }, dropError),
        syncMsg && h('div', { className: syncTone === 'err' ? 'msd-errbar' : syncTone === 'warn' ? 'msd-warnbar' : 'msd-okbar' }, syncMsg),

        syncResult && h('div',{className:syncResult.errors?.length?'msd-warnbar':'msd-okbar',style:{display:'flex',gap:8,alignItems:'start',maxHeight:'24vh',overflow:'auto',flexShrink:0}},
          h('details',{style:{flex:1,minWidth:0,overflowWrap:'anywhere'}},
            h('summary',{style:{cursor:'pointer'}},syncResult.summary,syncResult.orphans?.length ? '，待建稿 '+syncResult.orphans.length+' 个' : '', ' · ',syncResult.errors?.length ? syncResult.errors.length+' 条提示，查看明细':'按稿件查看'),
            syncResult.created?.length>0 && h('p',null,'已补建：'+syncResult.created.join('、')),
            syncResult.missing?.length>0 && h('p',null,'缺少目录：'+syncResult.missing.join('、')),
            ...(syncResult.orphans || []).map(o=>h('button',{key:o.folder,className:'msd-btn',style:{margin:6},onClick:()=>setNewOpen(o)},'为 '+o.folder+' 建稿')),
            ...(syncResult.errors || []).map((e,i)=>h('p',{key:i},e)),
            ...(syncResult.details || []).map(d=>h('button',{key:d.manuscript_id,className:'msd-btn',style:{display:'block',whiteSpace:'normal',marginTop:6},onClick:()=>setSelectedId(d.manuscript_id)},
              d.manuscript_id+'　新增 '+d.attached+' · 更新 '+d.updated+' · 跳过 '+d.dup+' · 本轮共 '+d.total+' 封'))),
          h('button',{className:'msd-btn',onClick:()=>setSyncResult(null)},'关闭明细')),

        // one compact row: tag filters on the left, deadline block on the right
        h('nav',{className:'msd-tabs'}, ...['每日待办','稿件看板','邮件中心','分析结果','统计分析'].map(v=>{
          const count = v === '每日待办' ? dayTasks(st,selectedDay).length : v === '邮件中心' ? st.pending?.length : 0
          return h('button',{key:v,'aria-pressed':view===v,onClick:()=>switchView(v)},v+(count?' · '+count:''))
        })),
        view==='分析结果' && h(AnalysisView,{open:setSelectedId,search,rows:st.rows}),
        !st.loading && !st.error && view !== '稿件看板' && view!=='分析结果' && h(WorkList,{view,st,open:setSelectedId,switchView,search,assist,date:selectedDay,selectDate}),
        view === '稿件看板' && h('div', { className: 'msd-topfilters' },
          h('div', { className: 'msd-tag-filter' },
            h('span', { className: 'msd-filter-label' }, '标签/期刊'),
            ...allChips.map(chip =>
              h('span', {
                key: chip,
                className: `msd-chip${activeFilters.includes(chip) ? ' active' : ''}`,
                onClick: () => toggleFilter(chip),
                role: 'button', tabIndex: 0,
                onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFilter(chip) } },
              }, chip)),
            activeFilters.length > 0
              ? h('span', { className: 'msd-chip', onClick: () => setActiveFilters([]), style: { borderStyle: 'dashed' } }, '× 清除标签')
              : (allChips.length === 0 && h('span', { className: 'msd-filter-empty' }, '暂无标签/期刊'))),
          h('div', { className: 'msd-deadline-filter', title: '截止日期与到期提醒' },
            h('span', { className: 'msd-filter-label' }, '截止日期'),
            h('input', {
              className: 'msd-date-input', type: 'date', value: dateFrom,
              onChange: e => { setQuickFilter(null); setDateFrom(e.target.value) },
              'aria-label': '起始截止日期',
            }),
            h('span', { className: 'msd-filter-label' }, '至'),
            h('input', {
              className: 'msd-date-input', type: 'date', value: dateTo,
              onChange: e => { setQuickFilter(null); setDateTo(e.target.value) },
              'aria-label': '结束截止日期',
            }),
            deadlineChip('已逾期', quickFilter === 'overdue', deadlineCounts.overdue,
              '截止日期早于今天，且尚未结稿',
              () => { setQuickFilter('overdue'); setDateFrom(''); setDateTo(addDays(today, -1)) }),
            deadlineChip('7天内', quickFilter === 'week', deadlineCounts.week,
              '今天起 7 天内截止，且尚未结稿',
              () => { setQuickFilter('week'); setDateFrom(today); setDateTo(addDays(today, 7)) }),
            deadlineChip('本月', quickFilter === 'month', deadlineCounts.month,
              '本月内截止，且尚未结稿',
              () => { const m = monthRange(today); setQuickFilter('month'); setDateFrom(m.start); setDateTo(m.end) }),
            deadlineChip('审稿人逾期', rvOverdueOnly, deadlineCounts.reviewer,
              '存在审稿人逾期的稿件',
              () => setRvOverdueOnly(v => !v)),
            (dateFrom || dateTo || quickFilter) && h('span', {
              className: 'msd-chip warm',
              onClick: () => { setQuickFilter(null); setDateFrom(''); setDateTo('') },
              style: { borderStyle: 'dashed' },
            }, '× 清除时间'))),

        st.loading && h('div', { style: { display: 'flex', gap: 10, padding: '8px 16px' } },
          ...Array(6).fill(null).map((_, i) =>
            h('div', { key: i, style: { flex: '1 0 200px', maxWidth: 560, borderRadius: 9, overflow: 'hidden', background: 'var(--dsw-alias-bg-inset,rgba(128,128,128,.05))', padding: 8 } },
              h('div', { className: 'msd-skel', style: { height: 20, marginBottom: 8, borderRadius: 5 } }),
              ...[80, 90].map(j => h('div', { key: j, className: 'msd-skel', style: { height: 78, borderRadius: 8, marginBottom: 7 } }))))),

        st.error && h('div', { style: { padding: 16, color: '#dc2626' } }, `加载失败：${st.error}`),

        !st.loading && !st.error && view === '稿件看板' && h('div', { className: 'msd-board' },
          st.columns.map(col => {
            const sort = colSorts[col.status] || 'due↑'
            let list = (col.manuscripts ?? []).filter(m => matchAll(m, search, activeFilters))
            if (quickFilter) list = list.filter(m => !isClosedStatus(m.status))
            if (dateFrom) list = list.filter(m => m.due && m.due >= dateFrom)
            if (dateTo) list = list.filter(m => m.due && m.due <= dateTo)
            if (rvOverdueOnly) list = list.filter(m => (m.reviewer_overdue ?? 0) > 0 && !isClosedStatus(m.status))
            const filtered = sortMs(list, sort)
            const isDragTarget = dragOverCol === col.status
            const hasFilter = Boolean(search || activeFilters.length || dateFrom || dateTo || quickFilter || rvOverdueOnly)
            const customWidth = colWidths[col.status]
            return h('div', { key: col.status,
              className: `msd-col${isDragTarget ? ' drag-over' : ''}${resizingCol === col.status ? ' resizing' : ''}`,
              style: customWidth ? { width: `${customWidth}px`, flex: '0 0 auto' } : undefined,
              onDragOver: e => { e.preventDefault(); setDragOverCol(col.status) },
              onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOverCol(null) },
              onDrop: () => handleDrop(col.status),
            },
              h('div', { className: 'msd-col-head', 'data-s': col.status },
                col.status,
                h('span', { className: 'msd-col-count' }, `(${filtered.length})`),
                h('span', { className: 'msd-col-sort',
                  title: `当前：${SORTS[sort]}，点击切换`,
                  onClick: () => setColSorts(prev => ({ ...prev, [col.status]: nextSort(sort) }))
                }, SORTS[sort])),
              h('div', { className: 'msd-col-drop-hint' }),
              h('div', { className: 'msd-col-body' },
                filtered.length === 0
                  ? (hasFilter
                      ? h('div', { className: 'msd-col-empty' }, h('span', { className: 'msd-col-empty-title' }, '无匹配'))
                      : h('div', { className: 'msd-col-empty' },
                          h('span', { className: 'msd-col-empty-title' }, '暂无稿件'),
                          h('span', { className: 'msd-col-empty-sub' }, '拖拽卡片到这里')))
                  : filtered.map(m =>
                      h(ManuscriptCard, {
                        key: m.manuscript_id ?? m.id,
                        m: { ...m, _dragging: draggingId === (m.manuscript_id ?? m.id) },
                        today, activeFilters,
                        onSelect: setSelectedId,
                        onDragStart: setDraggingId,
                      }))),
              h('div', {
                className: 'msd-col-resizer',
                title: '拖动调整列宽；双击恢复自动宽度',
                onPointerDown: e => beginResize(col.status, e),
                onDoubleClick: e => { e.preventDefault(); e.stopPropagation(); resetColWidth(col.status) },
              }))
        })),

        emailOpen==='ai' ? h(AIOrganizerModal,{onClose:()=>setEmailOpen(true)}) :
          emailOpen && h(EmailOrganizerModal,{onClose:()=>setEmailOpen(false),onAI:()=>setEmailOpen('ai'),
            onNew:g=>{setEmailOpen(false);setNewOpen({id:g.id,fromMatch:true})}}),
        selectedId && h(DetailModal, {
          id: selectedId, today, statuses: st.statuses,assist,assistantOpen:!!assistant,refresh,
          onClose: () => setSelectedId(null),
          onDeleted: delId => {
            setSelectedId(null)
            showNotice(`已删除稿件 ${delId}；Thunderbird 邮件未受影响`, 'ok', 12000)
            reload()
          },
        }),
        statusOpen && h(StatusModal, { onClose: () => setStatusOpen(false), onSaved: reload, rows: st.rows }),
        newOpen && h(NewManuscriptModal, {
          today,initialFolder:newOpen===true ? null : newOpen,
          statuses: st.statuses,
          onClose: () => { if(newOpen.fromMatch) setEmailOpen(true); setNewOpen(false) },
          onCreated: r => {
            if(newOpen.fromMatch) setEmailOpen(true)
            setNewOpen(false)
            let msg = `稿件 ${r.manuscript_id} 已创建`
            let tone = 'ok'
            if (r.existing_folder) {
              msg += '，请再次同步邮件以导入已有往来'
              setSyncResult(prev=>{
                if (!prev) return prev
                const orphans=prev.orphans.filter(o=>o.id!==r.manuscript_id)
                return {...prev,orphans}
              })
            }
            if (r.folder) {
              if (r.folder_created) {
                msg += `，已生成 Thunderbird 文件夹 ${r.folder}`
              } else {
                msg += `；${r.warning || 'Thunderbird 文件夹未创建'}`
                tone = 'warn'
              }
            }
            showNotice(msg, tone, 12000)
            reload()
          },
        }))
    }

    // ── plugin export ──────────────────────────────────────────────────────
    return {
      inject: ['slots'],
      apply(ctx) {
        try { injectStyles() } catch (e) { console.warn('[dsh-msd] styles:', e) }
        const getService = name => { try { return ctx.get?.(name) } catch { return undefined } }
        sessionNavigator = async sessionId => {
          try {
            const sessions = getService('sessions')
            if (typeof sessions?.refresh === 'function') {
              try { await sessions.refresh() } catch { /* openSession may still work */ }
            }
            const workspaceNav = getService('uiWorkspace')
            if (typeof workspaceNav?.openSession === 'function') {
              workspaceNav.openSession(sessionId)
              return true
            }
            if (typeof sessions?.open === 'function') {
              sessions.open(sessionId)
              return true
            }
          } catch { /* unavailable */ }
          return false
        }
        const slots = ctx.get?.('slots') ?? ctx.slots
        if (!slots) { console.error('[dsh-msd] slots unavailable'); return }
        const panelId = 'dsh-manuscript-desk'
        const disposers = []
        disposers.push(slots.inject('main', () => slots.register({ name: 'main', key: panelId }, BoardPage)))
        disposers.push(slots.inject('sidebar.panellist', () =>
          slots.register({ name: 'sidebar.panellist', id: panelId, order: 20, label: () => '审稿工作台' }, PanelIcon)))
        ctx.effect?.(() => () => { for (const d of disposers.splice(0).reverse()) d() }, 'dsh-manuscript-desk: panel v3')
      },
    }
  },
})
