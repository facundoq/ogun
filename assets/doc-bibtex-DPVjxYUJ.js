import{r as s,af as B,ai as C,j as e,ah as E,I}from"./index-DlWa7MMZ.js";import{A as k}from"./ActionBar-Dhl8bmiV.js";import{E as w}from"./ErrorBanner-Cl4GpGsb.js";import{O as x,T as g}from"./OptionGroup-Ds8WGywE.js";import{R as D}from"./ResultStatBar-AKEpkndo.js";import{T as h}from"./TextWorkbench-Xp7wr2hq.js";import"./OpenWithToolMenu-CNe_ZGxf.js";import"./share-2-DX7znMOs.js";import"./trash-2-DgxyhBDg.js";const f=I("doc-bibtex"),A=`@article{turing1950,
  author = {Alan Turing},
  title = {Computing Machinery and Intelligence},
  journal = {Mind},
  year = {1950}
}
@book{knuth1968,
  author = {Donald E. Knuth},
  title = {The Art of Computer Programming},
  publisher = {Addison-Wesley},
  year = {1968}
}`;function X(){const[a,b]=s.useState(!0),[l,T]=s.useState(!0),[o,u]=s.useState(A),[c,m]=s.useState(""),[n,p]=s.useState(null),[j,r]=s.useState(null);B("doc-bibtex",{onText:t=>u(t),onFiles:t=>{t[0]&&u(new TextDecoder("utf-8",{fatal:!1}).decode(t[0].bytes))}}),s.useEffect(()=>{let t=!1;const d=setTimeout(async()=>{if(!o.trim()){m(""),p(null),r(null);return}try{r(null);const i=await C.doc.cleanBibtex(o,a,l);if(t)return;p(i),m(i.formatted)}catch(i){if(t)return;r(i)}},90);return()=>{t=!0,clearTimeout(d)}},[a,l,o]);const y=e.jsxs(x,{title:"BibTeX Input",children:[e.jsx(g,{label:"Sort entries alphabetically by key",checked:a,onChange:b}),e.jsx(g,{label:"Deduplicate identical citation keys",checked:l,onChange:T}),e.jsx(h,{singlePane:!0,inputLabel:"Raw BibTeX",inputValue:o,onInputChange:u,rows:10})]}),S=e.jsxs(e.Fragment,{children:[e.jsx(w,{error:j,onDismiss:()=>r(null)}),n&&e.jsxs(e.Fragment,{children:[e.jsx(D,{items:[{label:"Entries",value:String(n.entryCount),tone:"success"},{label:"Duplicates Removed",value:String(n.duplicatesRemoved)},{label:"Warnings",value:String(n.issues.length),tone:n.issues.length>0?"warning":"success"}]}),n.issues.length>0&&e.jsx(x,{title:"Validation Issues",children:e.jsx("ul",{className:"flex flex-col gap-1.5 font-mono text-xs text-status-warning",children:n.issues.map((t,d)=>e.jsxs("li",{children:["[",t.key,"] ",t.message]},d))})})]}),c&&e.jsxs(e.Fragment,{children:[e.jsx(h,{singlePane:!0,readOnlyInput:!0,inputLabel:"Cleaned BibTeX",inputValue:c,downloadFilename:"cleaned.bib",rows:11}),e.jsx(k,{copyValue:c})]})]});return e.jsx(E,{tool:f,cliCommand:f.cliTemplate({sort:a,dedupe:l}),inputPanel:y,outputPanel:S})}export{X as default};
