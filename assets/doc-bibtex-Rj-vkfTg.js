import{r as s,p as B,v as C,j as e,t as E,x as k}from"./index-BWzps4LM.js";import{A as w}from"./ActionBar-Da7j1O_Z.js";import{E as I}from"./ErrorBanner-Nx30-4N-.js";import{O as x,T as g}from"./OptionGroup-fyQw1bJ5.js";import{R as D}from"./ResultStatBar-BHXDMnzk.js";import{T as h}from"./TextWorkbench-GSDXExf3.js";import"./download-Dq0QomcA.js";import"./share-2-DqVKDL8g.js";import"./trash-2-wAEXKpJh.js";const b=k("doc-bibtex"),v=`@article{turing1950,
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
}`;function X(){const[a,f]=s.useState(!0),[l,T]=s.useState(!0),[o,u]=s.useState(v),[c,p]=s.useState(""),[n,m]=s.useState(null),[j,r]=s.useState(null);B("doc-bibtex",{onText:t=>u(t),onFiles:t=>{t[0]&&u(new TextDecoder("utf-8",{fatal:!1}).decode(t[0].bytes))}}),s.useEffect(()=>{let t=!1;const d=setTimeout(async()=>{if(!o.trim()){p(""),m(null),r(null);return}try{r(null);const i=await C.doc.cleanBibtex(o,a,l);if(t)return;m(i),p(i.formatted)}catch(i){if(t)return;r(i)}},90);return()=>{t=!0,clearTimeout(d)}},[a,l,o]);const y=e.jsxs(x,{title:"BibTeX Input",children:[e.jsx(g,{label:"Sort entries alphabetically by key",checked:a,onChange:f}),e.jsx(g,{label:"Deduplicate identical citation keys",checked:l,onChange:T}),e.jsx(h,{singlePane:!0,inputLabel:"Raw BibTeX",inputValue:o,onInputChange:u,rows:10})]}),S=e.jsxs(e.Fragment,{children:[e.jsx(I,{error:j,onDismiss:()=>r(null)}),n&&e.jsxs(e.Fragment,{children:[e.jsx(D,{items:[{label:"Entries",value:String(n.entryCount),tone:"success"},{label:"Duplicates Removed",value:String(n.duplicatesRemoved)},{label:"Warnings",value:String(n.issues.length),tone:n.issues.length>0?"warning":"success"}]}),n.issues.length>0&&e.jsx(x,{title:"Validation Issues",children:e.jsx("ul",{className:"flex flex-col gap-1.5 font-mono text-xs text-status-warning",children:n.issues.map((t,d)=>e.jsxs("li",{children:["[",t.key,"] ",t.message]},d))})})]}),c&&e.jsxs(e.Fragment,{children:[e.jsx(h,{singlePane:!0,readOnlyInput:!0,inputLabel:"Cleaned BibTeX",inputValue:c,downloadFilename:"cleaned.bib",rows:11}),e.jsx(w,{copyValue:c})]})]});return e.jsx(E,{tool:b,cliCommand:b.cliTemplate({sort:a,dedupe:l}),inputPanel:y,outputPanel:S})}export{X as default};
