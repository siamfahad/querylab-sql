import type { Database } from 'sql.js'
import type { QueryResult, RunResult, SqlCell, TableInfo } from './types'
export const MAX_ROWS = 500
export const MAX_IMPORT = 20 * 1024 * 1024
export function quoteIdentifier(name:string){ return '"'+name.replaceAll('"','""')+'"' }
export function readSchema(db: Database): TableInfo[] {
  const results = db.exec("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type,name LIMIT 150")
  return (results[0]?.values ?? []).map(row=>{
    const name=String(row[0])
    const all=db.exec(`PRAGMA table_info(${quoteIdentifier(name)})`)[0]?.values ?? []
    return {
      name, kind: row[1] === 'view' ? 'view' : 'table', sql:String(row[2]??''),
      columns:all.map(c=>({name:String(c[1]),type:String(c[2]||'ANY'),notnull:!!c[3],primary:!!c[5]}))
    }
  })
}
export function execute(db: Database, sql:string):RunResult {
  if(!sql.trim()) throw new Error('Enter a SQL statement to run.')
  const started = performance.now()
  const sets:QueryResult[]=db.exec(sql).map(r=>({columns:r.columns,values:r.values.slice(0,MAX_ROWS),rowCount:r.values.length}))
  return {sets,duration:performance.now()-started,changes:db.getRowsModified(),schema:readSchema(db)}
}
export function formatCell(cell:SqlCell):string {
  if(cell===null)return 'NULL'
  if(cell instanceof Uint8Array)return '0x'+Array.from(cell.slice(0,32),n=>n.toString(16).padStart(2,'0')).join('')+(cell.length>32?'…':'')
  return String(cell)
}
function escapeCsv(value:SqlCell):string{
  let s=value===null?'':formatCell(value)
  if(typeof value==='string'&&/^[\t\r\n =+@-]/.test(s))s="'"+s
  return '"'+s.replaceAll('"','""')+'"'
}
export function resultToCsv(result:QueryResult):string{
  return [result.columns.map(c=>escapeCsv(c)).join(','),...result.values.map(row=>row.map(escapeCsv).join(','))].join('\r\n')
}
export function isSQLite(bytes:Uint8Array):boolean{
  return bytes.length>=16 && String.fromCharCode(...bytes.slice(0,16))==='SQLite format 3\0'
}
