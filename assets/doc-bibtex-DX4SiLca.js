import{r as n,j as e,T as B,g as C}from"./index-CLG0LmGl.js";import{A as E}from"./ActionBar-Bc35ppJs.js";import{E as k}from"./ErrorBanner-DQFEyIiC.js";import{O as d,T as g}from"./OptionGroup--oNUQ3Kr.js";import{R as I}from"./ResultStatBar-B_JnCH0R.js";import{T as x}from"./TextWorkbench-BDovIvGf.js";import{e as w}from"./index-fbja8iu3.js";import"./download-B5ieB0kB.js";import"./trash-2-DM-Q9Z-k.js";const h=C("doc-bibtex"),A=`@article{turing1950,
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
}`;function W(){const[a,b]=n.useState(!0),[l,f]=n.useState(!0),[r,j]=n.useState(A),[c,m]=n.useState(""),[t,p]=n.useState(null),[T,o]=n.useState(null);n.useEffect(()=>{let s=!1;const u=setTimeout(async()=>{if(!r.trim()){m(""),p(null),o(null);return}try{o(null);const i=await w.doc.cleanBibtex(r,a,l);if(s)return;p(i),m(i.formatted)}catch(i){if(s)return;o(i)}},90);return()=>{s=!0,clearTimeout(u)}},[a,l,r]);const y=e.jsxs(d,{title:"BibTeX Input",children:[e.jsx(g,{label:"Sort entries alphabetically by key",checked:a,onChange:b}),e.jsx(g,{label:"Deduplicate identical citation keys",checked:l,onChange:f}),e.jsx(x,{singlePane:!0,inputLabel:"Raw BibTeX",inputValue:r,onInputChange:j,rows:10})]}),S=e.jsxs(e.Fragment,{children:[e.jsx(k,{error:T,onDismiss:()=>o(null)}),t&&e.jsxs(e.Fragment,{children:[e.jsx(I,{items:[{label:"Entries",value:String(t.entryCount),tone:"success"},{label:"Duplicates Removed",value:String(t.duplicatesRemoved)},{label:"Warnings",value:String(t.issues.length),tone:t.issues.length>0?"warning":"success"}]}),t.issues.length>0&&e.jsx(d,{title:"Validation Issues",children:e.jsx("ul",{className:"flex flex-col gap-1.5 font-mono text-xs text-status-warning",children:t.issues.map((s,u)=>e.jsxs("li",{children:["[",s.key,"] ",s.message]},u))})})]}),e.jsx(x,{singlePane:!0,readOnlyInput:!0,inputLabel:"Cleaned BibTeX",inputValue:c,downloadFilename:"cleaned.bib",rows:11}),e.jsx(E,{copyValue:c||null})]});return e.jsx(B,{tool:h,cliCommand:h.cliTemplate({sort:a,dedupe:l}),inputPanel:y,outputPanel:S})}export{W as default};
