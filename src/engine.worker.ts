import initSqlJs, {type Database, type SqlJsStatic} from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import {createSample} from './sample'
import {execute,isSQLite,MAX_IMPORT,readSchema} from './database'
import type {EngineRequest,EngineResponse} from './types'

let SQL:SqlJsStatic | undefined
let db:Database | undefined
let imported:Uint8Array | undefined
const reply=(message:EngineResponse)=>self.postMessage(message)
const loadSQL=async()=>SQL??(SQL=await initSqlJs({locateFile:()=>wasmUrl}))
self.onmessage=async(e:MessageEvent<EngineRequest>)=>{
  const msg=e.data
  try{
    const module=await loadSQL()
    if(msg.type==='init'||msg.type==='reset'){
      const next=msg.type==='reset'&&imported?new module.Database(imported):createSample(module)
      db?.close();db=next
      reply({id:msg.id,type:'ready',schema:readSchema(db)})
      return
    }
    if(msg.type==='import'){
      if(msg.bytes.byteLength>MAX_IMPORT)throw new Error('Database exceeds the 20 MB import limit.')
      if(!isSQLite(msg.bytes))throw new Error('This file is not a valid SQLite 3 database.')
      const next=new module.Database(msg.bytes)
      try{
        const schema=readSchema(next)
        db?.close();db=next;imported=msg.bytes
        reply({id:msg.id,type:'ready',schema})
      }catch(error){next.close();throw error}
      return
    }
    if(!db)throw new Error('Database has not been initialized.')
    if(msg.type==='export'){
      const bytes=db.export()
      reply({id:msg.id,type:'export',bytes})
      return
    }
    if(msg.type==='run')reply({id:msg.id,type:'result',data:execute(db,msg.sql)})
  }catch(error){
    const message=error instanceof Error?error.message:String(error)
    let schema
    try{if(db)schema=readSchema(db)}catch{/* preserve original error */}
    reply({id:msg.id,type:'error',message,schema})
  }
}
