import { useState,useEffect,useMemo,useRef, type ChangeEvent } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import {sql,SQLite} from '@codemirror/lang-sql'
import {EditorView,keymap} from '@codemirror/view'
import {HighlightStyle,syntaxHighlighting} from '@codemirror/language'
import {tags} from '@lezer/highlight'
import {Database,ChevronDown,ChevronRight,Table2,FileCode2,Code2,Braces,Play,Square,Plus,X,Download,Upload,RefreshCcw,CheckCircle2,AlertCircle,Clock,Search,BarChart3,Rows3,Terminal,ChevronsUpDown,ArrowUpRight,FileSpreadsheet,KeyRound,Info,Menu} from 'lucide-react'
import {EngineClient,EngineError} from './engineClient'
import {EXAMPLES,STARTER_QUERY} from './sample'
import {formatCell,isSQLite,MAX_IMPORT,quoteIdentifier,resultToCsv} from './database'
import type {HistoryEntry,QueryResult,QueryTab,RunResult,TableInfo} from './types'

const HISTORY_KEY='querylab.history.v1'
const number=new Intl.NumberFormat('en-US')
const uid=()=>crypto.randomUUID()
const emptyTab=():QueryTab=>({id:uid(),name:'Untitled query',sql:'-- Write a SQL query here\nSELECT '})
const baseTabs=():QueryTab[]=>[{id:uid(),name:'Monthly revenue',sql:STARTER_QUERY}]
function restoreHistory():HistoryEntry[]{
  try{const data=JSON.parse(localStorage.getItem(HISTORY_KEY)??'[]');return Array.isArray(data)?data.filter(x=>x&&typeof x.sql==='string'&&typeof x.date==='string'&&typeof x.duration==='number'&&typeof x.ok==='boolean').slice(0,40):[]}catch{return []}
}
function download(name:string,content:BlobPart,type:string){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const editorTheme=EditorView.theme({
  '&':{fontSize:'13px',backgroundColor:'#14181e',color:'#e3e7ef',height:'100%'},
  '.cm-scroller':{fontFamily:'"SFMono-Regular",Consolas,"Liberation Mono",monospace',lineHeight:'1.73',overflow:'auto'},
  '.cm-content':{padding:'17px 0',caretColor:'#6ee7b7'},
  '.cm-gutters':{backgroundColor:'#14181e',color:'#586474',borderRight:'1px solid #252c35'},
  '.cm-activeLineGutter':{backgroundColor:'#1c2630',color:'#a6b8c6'},
  '.cm-activeLine':{backgroundColor:'#1a222c'},
  '.cm-selectionBackground':{backgroundColor:'#36574c !important'},
  '.cm-focused':{outline:'none'},'.cm-cursor':{borderLeftColor:'#6ee7b7'},
  '.cm-tooltip':{backgroundColor:'#202832',border:'1px solid #3b4855',color:'#edf3f6'},
  '.cm-lineNumbers .cm-gutterElement':{minWidth:'33px',paddingRight:'12px'}
},{dark:true})
const sqlHighlight=HighlightStyle.define([
  {tag:tags.keyword,color:'#c3a6ed',fontWeight:'600'},
  {tag:[tags.string,tags.special(tags.string)],color:'#e9c18c'},
  {tag:[tags.number,tags.integer,tags.float],color:'#8dd8c7'},
  {tag:[tags.comment,tags.lineComment,tags.blockComment],color:'#82949f',fontStyle:'italic'},
  {tag:[tags.bool,tags.null,tags.atom],color:'#efadbd'},
  {tag:[tags.operator,tags.compareOperator,tags.arithmeticOperator],color:'#84ccde'},
  {tag:[tags.function(tags.variableName),tags.function(tags.name)],color:'#9dc9f1'},
  {tag:[tags.propertyName,tags.variableName,tags.name],color:'#e2e9ef'},
  {tag:[tags.punctuation,tags.bracket,tags.separator],color:'#a8bbc7'},
])
function iconFor(kind:'table'|'view'){return kind==='view'?<Rows3 size={15}/>:<Table2 size={15}/>}
function age(date:string){try{return new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',month:'short',day:'numeric'}).format(new Date(date))}catch{return date}}
function dbError(error:unknown){return error instanceof Error?error.message:String(error)}
function ResultGrid({result,search,sort,setSort}:{result:QueryResult;search:string;sort:{index:number;asc:boolean}|null;setSort:(s:{index:number;asc:boolean})=>void}){
  const rows=useMemo(()=>{
    let items=result.values.map((row,index)=>({row,index})).filter(r=>!search.trim()||r.row.some(value=>formatCell(value).toLowerCase().includes(search.toLowerCase())))
    if(sort){const {index,asc}=sort;items.sort((a,b)=>{const av=a.row[index],bv=b.row[index];if(av===bv)return 0;if(av===null)return asc?1:-1;if(bv===null)return asc?-1:1;const c=typeof av==='number'&&typeof bv==='number'?av-bv:formatCell(av??null).localeCompare(formatCell(bv??null));return asc?c:-c})}
    return items
  },[result,search,sort])
  return <div className="grid-scroll"><table className="result-grid"><thead><tr><th className="row-number">#</th>{result.columns.map((c,i)=><th key={i} aria-sort={sort?.index===i?(sort.asc?'ascending':'descending'):'none'}><button onClick={()=>setSort({index:i,asc:sort?.index===i?!sort.asc:true})}>{c}<ChevronsUpDown size={12}/></button></th>)}</tr></thead><tbody>
    {rows.map(({row,index})=><tr key={index}><td className="row-number">{index+1}</td>{result.columns.map((_,i)=>{const c=row[i]??null;return <td key={i} className={c===null?'null-cell':typeof c==='number'?'numeric':''} title={formatCell(c)}>{formatCell(c)}</td>})}</tr>)}
    </tbody></table>{!rows.length&&<div className="result-empty">No matching rows.</div>}</div>
}
function ResultChart({result}:{result:QueryResult}){
  const numericColumns=result.columns.map((name,index)=>({name,index})).filter(c=>result.values.some(row=>typeof row[c.index]==='number'))
  const [selected,setSelected]=useState(numericColumns[numericColumns.length-1]?.index??-1)
  const index=numericColumns.some(c=>c.index===selected)?selected:numericColumns[numericColumns.length-1]?.index??-1
  const labelIndex=result.columns.findIndex((_,i)=>i!==index)
  const rows=result.values.slice(0,30).filter(row=>typeof row[index]==='number').map((row,i)=>({label:labelIndex>=0?formatCell(row[labelIndex]??null):String(i+1),value:row[index] as number}))
  const max=Math.max(1,...rows.map(r=>Math.abs(r.value)))
  if(!numericColumns.length||!rows.length)return <div className="result-empty"><BarChart3 size={25}/>This result has no numeric data to visualize.</div>
  return <div className="chart-view"><div className="chart-heading"><div><h3>Result visualization</h3><p>Up to 30 rows · bar length represents absolute value</p></div><label>Value <select value={index} onChange={e=>setSelected(Number(e.target.value))}>{numericColumns.map(c=><option key={c.index} value={c.index}>{c.name}</option>)}</select></label></div><div className="bar-chart">{rows.map((row,i)=><div className="bar-row" key={i}><span title={row.label}>{row.label}</span><div className="bar-track"><div className={row.value<0?'bar-fill negative':'bar-fill'} style={{width:Math.abs(row.value)/max*100+'%'}} /></div><strong>{number.format(row.value)}</strong></div>)}</div></div>
}
function App(){
  const first=useMemo(baseTabs,[])
  const [tabs,setTabs]=useState<QueryTab[]>(first)
  const [activeId,setActiveId]=useState(first[0]!.id)
  const [databaseName,setDatabaseName]=useState('commerce.sqlite')
  const [schema,setSchema]=useState<TableInfo[]>([])
  const [expanded,setExpanded]=useState<Set<string>>(new Set(['orders']))
  const [sideTab,setSideTab]=useState<'schema'|'examples'|'history'>('schema')
  const [sidebarOpen,setSidebarOpen]=useState(false)
  const [history,setHistory]=useState<HistoryEntry[]>(restoreHistory)
  const [busy,setBusy]=useState(true)
  const [ready,setReady]=useState(false)
  const [data,setData]=useState<RunResult|null>(null)
  const [error,setError]=useState('')
  const [note,setNote]=useState('')
  const [resultIndex,setResultIndex]=useState(0)
  const [resultView,setResultView]=useState<'grid'|'chart'|'messages'>('grid')
  const [search,setSearch]=useState('')
  const [schemaSearch,setSchemaSearch]=useState('')
  const [sort,setSort]=useState<{index:number;asc:boolean}|null>(null)
  const [selection,setSelection]=useState(false)
  const [help,setHelp]=useState(false)
  const [toast,setToast]=useState('')
  const engine=useRef<EngineClient|null>(null)
  const currentImport=useRef<Uint8Array|undefined>(undefined)
  const currentAction=useRef(0)
  const busyRef=useRef(true)
  const fileInput=useRef<HTMLInputElement>(null)
  const viewRef=useRef<EditorView|null>(null)
  const runRef=useRef<()=>void>(()=>{})
  const active=tabs.find(t=>t.id===activeId)??tabs[0]!
  const result=data?.sets[resultIndex]
  const tableCount=schema.filter(t=>t.kind==='table').length
  const viewCount=schema.filter(t=>t.kind==='view').length
  const markBusy=(value:boolean)=>{busyRef.current=value;setBusy(value)}
  function notify(message:string){setToast(message)}
  useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(''),3000);return()=>clearTimeout(id)},[toast])
  useEffect(()=>{try{localStorage.setItem(HISTORY_KEY,JSON.stringify(history))}catch{/* storage disabled */}},[history])
  const resetResult=()=>{setData(null);setError('');setNote('');setResultIndex(0);setSearch('');setSort(null);setResultView('grid')}
  const addHistory=(sqlText:string,duration:number,ok:boolean)=>setHistory(old=>[{id:uid(),sql:sqlText.slice(0,20000),date:new Date().toISOString(),duration,ok},...old].slice(0,40))
  async function executeQuery(query:string,allowBusy=false){
    if(!engine.current||(!allowBusy&&busyRef.current)||!query.trim())return
    const token=++currentAction.current,started=performance.now()
    markBusy(true);resetResult()
    try{
      const response=await engine.current.request({type:'run',sql:query})
      if(token!==currentAction.current||response.type!=='result')return
      setData(response.data);setSchema(response.data.schema)
      addHistory(query,response.data.duration,true)
      if(!response.data.sets.length){setResultView('messages');setNote('Statement completed successfully. Last statement changed '+response.data.changes+' row(s).')}
    }catch(e){if(token!==currentAction.current)return;setError(dbError(e));setResultView('messages');if(e instanceof EngineError&&e.response.schema)setSchema(e.response.schema);addHistory(query,performance.now()-started,false)}
    finally{if(token===currentAction.current)markBusy(false)}
  }
  async function start(bytes?:Uint8Array,runStarter=false){
    const token=++currentAction.current
    engine.current?.terminate();engine.current=new EngineClient();markBusy(true);setReady(false);resetResult();setSchema([])
    try {
      const response=await engine.current.request(bytes?{type:'import',bytes}:{type:'init'})
      if(token!==currentAction.current||response.type!=='ready')return
      setSchema(response.schema);setReady(true);markBusy(false)
      if(runStarter)void executeQuery(STARTER_QUERY)
    }catch(e){if(token!==currentAction.current)return;setError(dbError(e));setResultView('messages');markBusy(false)}
  }
  useEffect(()=>{void start(undefined,true);return()=>{currentAction.current++;engine.current?.terminate()}},[])
  const runCurrent=()=>{const view=viewRef.current;const selected=view?.state.sliceDoc(view.state.selection.main.from,view.state.selection.main.to);void executeQuery(selected?.trim()?selected:active.sql)}
  runRef.current=runCurrent
  useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.defaultPrevented){e.preventDefault();runRef.current()}};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle)},[])
  const extensions=useMemo(()=>[sql({dialect:SQLite,schema:Object.fromEntries(schema.map(t=>[t.name,t.columns.map(c=>c.name)]))}),syntaxHighlighting(sqlHighlight),keymap.of([{key:'Mod-Enter',run:()=>{runRef.current();return true}}]),EditorView.contentAttributes.of({'aria-label':'SQL editor'}),EditorView.lineWrapping],[schema])
  function updateSQL(value:string){setTabs(prev=>prev.map(t=>t.id===active.id?{...t,sql:value}:t))}
  function selectTab(id:string){setActiveId(id);setSelection(false)}
  function createTab(tab:QueryTab=emptyTab()){setTabs(prev=>[...prev,tab]);selectTab(tab.id)}
  function closeTab(id:string){const remaining=tabs.filter(t=>t.id!==id);if(!remaining.length){const t=emptyTab();setTabs([t]);selectTab(t.id)}else{setTabs(remaining);if(id===activeId)selectTab(remaining[remaining.length-1]!.id)}}
  function openExample(name:string,sqlText:string){const match=tabs.find(t=>t.name===name&&t.sql===sqlText);if(match)selectTab(match.id);else createTab({id:uid(),name,sql:sqlText});setSidebarOpen(false)}
  function browseTable(table:TableInfo){const query='SELECT *\nFROM '+quoteIdentifier(table.name)+'\nLIMIT 100;';openExample(table.name,query);if(!busyRef.current)void executeQuery(query)}
  function flipTable(name:string){setExpanded(old=>{const next=new Set(old);if(next.has(name))next.delete(name);else next.add(name);return next})}
  function cancelQuery(){if(!busyRef.current)return;void start(currentImport.current,false);notify('Query stopped. Database restored to its original state.')}
  function resetSample(){if(!window.confirm('Reset to the sample database? Any unsaved database changes will be discarded.'))return;currentImport.current=undefined;setDatabaseName('commerce.sqlite');setExpanded(new Set(['orders']));const t=baseTabs()[0]!;setTabs([t]);selectTab(t.id);void start(undefined,true);notify('Sample database restored')}
  async function importDatabase(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];event.target.value=''
    if(!file||busyRef.current||!engine.current)return
    if(file.size>MAX_IMPORT){notify('Select a SQLite database under 20 MB.');return}
    const bytes=new Uint8Array(await file.arrayBuffer())
    if(!isSQLite(bytes)){notify('This is not a valid SQLite 3 database.');return}
    const token=++currentAction.current;markBusy(true)
    try{
      const response=await engine.current.request({type:'import',bytes})
      if(token!==currentAction.current||response.type!=='ready')return
      currentImport.current=bytes;setDatabaseName(file.name);setSchema(response.schema);setExpanded(new Set());resetResult();setReady(true)
      const firstTable=response.schema.find(t=>t.kind==='table')
      const tab:QueryTab={id:uid(),name:'Imported database',sql:firstTable?'SELECT * FROM '+quoteIdentifier(firstTable.name)+' LIMIT 100;':'-- Your database is ready.\nSELECT sqlite_version();'}
      setTabs([tab]);selectTab(tab.id);notify('Database imported locally')
    }catch(e){if(token===currentAction.current)notify(dbError(e))}
    finally{if(token===currentAction.current)markBusy(false)}
  }
  async function exportDatabase(){
    if(!engine.current||busyRef.current)return
    markBusy(true)
    try{const response=await engine.current.request({type:'export'});if(response.type==='export'){const bytes=Uint8Array.from(response.bytes);download(databaseName.replace(/\.[^.]+$/,'')+'-export.sqlite',bytes.buffer,'application/vnd.sqlite3');notify('Database exported')}}
    catch(e){notify(dbError(e))}finally{markBusy(false)}
  }
  function exportResults(){if(result){download('querylab-results.csv','\uFEFF'+resultToCsv(result),'text/csv;charset=utf-8');notify('CSV exported')}}
  function chooseResult(i:number){setResultIndex(i);setSort(null);setSearch('');setResultView('grid')}
  const filteredSchema=schema.filter(t=>!schemaSearch.trim()||t.name.toLowerCase().includes(schemaSearch.toLowerCase())||t.columns.some(c=>c.name.toLowerCase().includes(schemaSearch.toLowerCase())))
  return <div className="app">
    <a className="skip" href="#workspace">Skip to query workspace</a>
    <header className="header">
      <div className="brand"><button className="icon-btn mobile-menu" aria-label="Toggle database explorer" aria-expanded={sidebarOpen} onClick={()=>setSidebarOpen(!sidebarOpen)}><Menu size={20}/></button><div className="brand-icon"><Code2 size={23} strokeWidth={2.4}/></div><div><b>query<span>lab</span></b><small>SQL WORKBENCH</small></div></div>
      <div className="header-db"><Database size={15}/><span>{databaseName}</span><span className="header-divider"/><span className="engine-state"><i className={ready?'ready':'loading'}/>{ready?'SQLite ready':'Initializing'}</span></div>
      <div className="header-actions"><button className="btn quiet" disabled={busy} onClick={()=>fileInput.current?.click()} title="Import SQLite file"><Upload size={15}/><span>Import</span></button><button className="btn quiet" disabled={busy||!ready} onClick={exportDatabase} title="Download SQLite database"><Download size={15}/><span>Database</span></button><button className="icon-btn" onClick={()=>setHelp(true)} aria-label="Help and keyboard shortcuts"><Info size={18}/></button></div>
      <input ref={fileInput} type="file" accept=".db,.sqlite,.sqlite3,application/vnd.sqlite3" hidden onChange={importDatabase}/>
    </header>
    <div className="layout">
      {sidebarOpen&&<button className="backdrop" aria-label="Close database explorer" onClick={()=>setSidebarOpen(false)}/>}
      <aside className={'sidebar '+(sidebarOpen?'open':'')}>
        <div className="sidebar-title"><div><h2>Workspace</h2><p>Local SQLite database</p></div><button className="icon-btn" title="Reset sample database" aria-label="Reset sample database" disabled={busy} onClick={resetSample}><RefreshCcw size={15}/></button></div>
        <div className="db-card"><div className="db-icon"><Database size={19}/></div><div><strong>{databaseName}</strong><span>{tableCount} {tableCount===1?'table':'tables'} · {viewCount} {viewCount===1?'view':'views'}</span></div><span className="live-dot" title="Local database"/></div>
        <div className="sidebar-tabs" role="tablist" aria-label="Explorer mode"><button role="tab" aria-selected={sideTab==='schema'} className={sideTab==='schema'?'active':''} onClick={()=>setSideTab('schema')}>Schema</button><button role="tab" aria-selected={sideTab==='examples'} className={sideTab==='examples'?'active':''} onClick={()=>setSideTab('examples')}>Examples</button><button role="tab" aria-selected={sideTab==='history'} className={sideTab==='history'?'active':''} onClick={()=>setSideTab('history')}>History</button></div>
        <div className="sidebar-content">
          {sideTab==='schema'&&<><label className="search-box"><Search size={14}/><input type="search" value={schemaSearch} onChange={e=>setSchemaSearch(e.target.value)} aria-label="Search schema" placeholder="Search tables and columns"/></label><div className="section-label">DATABASE OBJECTS <span>{schema.length}</span></div>
          {!schema.length&&<p className="sidebar-empty">{ready?'No schema objects found. Create a table with SQL.':'Loading database…'}</p>}
          {filteredSchema.map(table=><div className="schema-object" key={table.name}><div className="schema-line"><button className="schema-toggle" onClick={()=>flipTable(table.name)} aria-expanded={expanded.has(table.name)}>{expanded.has(table.name)?<ChevronDown size={14}/>:<ChevronRight size={14}/>}<span className={table.kind==='view'?'schema-icon view-icon':'schema-icon'}>{iconFor(table.kind)}</span><span className="schema-name">{table.name}</span></button><button title={'Browse '+table.name} aria-label={'Browse '+table.name} className="schema-run" disabled={busy} onClick={()=>browseTable(table)}><ArrowUpRight size={14}/></button></div>
            {expanded.has(table.name)&&<div className="columns">{table.columns.map((c,i)=><div className="schema-column" key={c.name+'-'+i}><span>{c.primary?<KeyRound size={11} className="key-icon"/>:<span className="column-dot"/>}{c.name}</span><small>{c.type}</small></div>)}</div>}</div>)}
          </>}
          {sideTab==='examples'&&<><div className="section-label">SAMPLE QUERIES</div>{EXAMPLES.map(ex=><button className="example" key={ex.name} onClick={()=>openExample(ex.name,ex.sql)}><span><FileCode2 size={14}/>{ex.name}</span><small>{ex.description}</small><i>{ex.tag}</i></button>)}</>}
          {sideTab==='history'&&<><div className="section-label">RECENT QUERIES <button onClick={()=>{if(confirm('Clear saved query history from this browser?'))setHistory([])}}>Clear</button></div>{!history.length&&<p className="sidebar-empty">Your executed queries will appear here.</p>}{history.map(h=><button className="history-item" key={h.id} onClick={()=>openExample('History query',h.sql)}><code>{h.sql.split('\n').find(x=>!x.startsWith('--')&&x.trim())??h.sql}</code><span>{h.ok?<CheckCircle2 size={12} className="ok"/>:<AlertCircle size={12} className="error-color"/>}{age(h.date)} · {h.duration.toFixed(1)} ms</span></button>)}</>}
        </div>
        <div className="sidebar-footer"><div className="privacy"><span className="shield-icon"><Braces size={17}/></span><div><strong>Runs on your device</strong><small>No database server required</small></div></div><button onClick={()=>{setSideTab('examples');setSidebarOpen(true)}}><FileCode2 size={14}/> Explore example queries <ArrowUpRight size={13}/></button></div>
      </aside>
      <main id="workspace" className="workspace">
        <section className="workbench">
          <div className="editor-intro"><div><div className="eyebrow"><span className="little-dot"/> SQL WORKSPACE</div><h1>Query editor<span>.</span></h1><p>Write SQL, inspect schema and explore your data.</p></div><div className="intro-tag"><span className="stack-symbol">W</span><div><b>WebAssembly engine</b><small>SQLite · Browser-native</small></div></div></div>
          <div className="editor-panel">
            <div className="tab-bar" role="tablist" aria-label="SQL query tabs">{tabs.map((tab,i)=><div key={tab.id} className={'editor-tab '+(tab.id===active.id?'active':'')}><button role="tab" aria-selected={tab.id===active.id} className="tab-select" onClick={()=>selectTab(tab.id)}><FileCode2 size={14}/><span>{tab.name||'Query '+(i+1)}</span></button><button aria-label={'Close '+tab.name} className="tab-close" onClick={()=>closeTab(tab.id)}><X size={13}/></button></div>)}<button className="icon-btn new-tab" aria-label="New query tab" onClick={()=>createTab()}><Plus size={17}/></button></div>
            <div className="editor-tools"><div className="editor-tools-left"><span className="language"><Code2 size={15}/> SQLite</span><span className="thin-line"/><span className="selection-state">{selection?'Selection active':'All statements'}</span></div><div className="editor-buttons">{busy&&ready?<button className="btn cancel" onClick={cancelQuery}><Square size={14}/> Stop &amp; reset</button>:<button className="btn run" disabled={busy||!ready||!active.sql.trim()} onClick={runCurrent}><Play size={15} fill="currentColor"/>{selection?'Run selection':'Run query'}<kbd>Ctrl ↵</kbd></button>}</div></div>
            <div className="code-editor"><CodeMirror key={active.id} value={active.sql} onChange={updateSQL} height="100%" theme={editorTheme} extensions={extensions} basicSetup={{lineNumbers:true,foldGutter:true,highlightActiveLine:true,autocompletion:true,bracketMatching:true,searchKeymap:true}} onCreateEditor={v=>{viewRef.current=v;setSelection(false)}} onUpdate={update=>{viewRef.current=update.view;setSelection(!update.view.state.selection.main.empty)}}/></div>
            <div className="editor-footer"><span><i className="live-dot"/> SQL · UTF-8</span><span>{active.sql.split('\n').length} lines <span className="tiny-separator">·</span> {active.sql.length} characters</span></div>
          </div>
        </section>
        <section className="results-panel" aria-label="Query output">
          <div className="results-top"><div className="results-heading"><h2>Query results</h2>{data&&<span className="success-tag"><CheckCircle2 size={13}/> Executed</span>}{error&&<span className="error-tag"><AlertCircle size={13}/> Failed</span>}</div><div className="result-summary">{data&&<><span><Clock size={13}/> {data.duration.toFixed(2)} ms</span><span><Rows3 size={13}/> {number.format(result?.rowCount??0)} rows</span></>}</div></div>
          <div className="results-toolbar"><div className="result-modes" role="tablist" aria-label="Result display"><button role="tab" className={resultView==='grid'?'active':''} aria-selected={resultView==='grid'} onClick={()=>setResultView('grid')}><Table2 size={15}/> Grid</button><button role="tab" aria-selected={resultView==='chart'} className={resultView==='chart'?'active':''} onClick={()=>setResultView('chart')}><BarChart3 size={15}/> Chart</button><button role="tab" aria-selected={resultView==='messages'} className={resultView==='messages'?'active':''} onClick={()=>setResultView('messages')}><Terminal size={15}/> Messages{error&&<i/>}</button></div><div className="result-actions">{data&&data.sets.length>1&&<select aria-label="Choose result set" value={resultIndex} onChange={e=>chooseResult(Number(e.target.value))}>{data.sets.map((r,i)=><option key={i} value={i}>Result {i+1} ({r.rowCount})</option>)}</select>}{result&&resultView==='grid'&&<label className="result-search"><Search size={14}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Filter results" aria-label="Filter query results"/></label>}<button className="btn quiet csv-btn" disabled={!result} onClick={exportResults}><FileSpreadsheet size={15}/><span>CSV</span><Download size={13}/></button></div></div>
          <div className="results-content">
            {busy&&ready&&!data&&!error?<div className="result-empty"><span className="spinner"/>Executing query…</div>:resultView==='messages'?<div className="messages"><span className={error?'message-title error-color':'message-title ok'}>{error?<AlertCircle size={17}/>:<CheckCircle2 size={17}/>} {error?'SQLite error':data?'Execution successful':ready?'Ready':'Initializing engine'}</span><pre>{error||note||(data?`Executed in ${data.duration.toFixed(2)} ms. ${data.sets.length} result set(s) returned.`:'Run a query to inspect execution messages.')}</pre>{error&&<p>Earlier statements in a multi-statement script may have taken effect. Correct the query and try again.</p>}</div>:result?resultView==='grid'?<ResultGrid result={result} search={search} sort={sort} setSort={setSort}/>:<ResultChart key={resultIndex} result={result}/>:<div className="result-empty"><Database size={28}/>{ready?'Run a query to view the results.':'Starting SQLite…'}</div>}
          </div>
          <div className="result-footer"><span>{result?number.format(result.values.length)+' of '+number.format(result.rowCount)+' rows displayed':data?'Statement completed':'Waiting for query'}{result&&result.rowCount>result.values.length?' · capped at 500 rows':''}</span><span>{result?result.columns.length+' columns · ':''}Local execution</span></div>
        </section>
      </main>
    </div>
    <footer className="statusbar"><span><i className={ready?'live-dot':'loading-dot'}/>{ready?'Engine connected':'Starting engine'}<span className="footer-separator"/>No network queries</span><span><Code2 size={13}/> React + TypeScript + SQLite/WASM</span></footer>
    {toast&&<div className="toast" role="status"><CheckCircle2 size={17}/>{toast}</div>}
    {help&&<div className="modal-backdrop" onClick={()=>setHelp(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={e=>e.stopPropagation()}><div className="modal-title"><h2 id="help-title">Using QueryLab</h2><button aria-label="Close help" className="icon-btn" onClick={()=>setHelp(false)}><X size={20}/></button></div><p>Queries run in a dedicated Web Worker using SQLite compiled to WebAssembly. Database files never leave this browser.</p><ul><li>Select <strong>Run query</strong> or press Ctrl / Cmd + Enter.</li><li>Highlight part of a script to run only that selection.</li><li>Open a table to browse its first 100 records.</li><li>Import a SQLite 3 database up to 20 MB or download your current database.</li><li>Stop &amp; reset cancels an executing query and restores the original sample or imported data.</li></ul><p>Query history is stored on this device; database edits are held in memory until exported.</p><button className="btn run" onClick={()=>setHelp(false)}>Got it</button></section></div>}
  </div>
}
export default App
