import type {EngineRequest,EngineResponse} from './types'
type Request = EngineRequest extends infer M ? M extends {id:number} ? Omit<M,'id'> : never : never
type SuccessfulResponse=Exclude<EngineResponse,{type:'error'}>
export class EngineError extends Error {
  constructor(public response:Extract<EngineResponse,{type:'error'}>){super(response.message)}
}
export class EngineClient {
  private worker = new Worker(new URL('./engine.worker.ts',import.meta.url),{type:'module'})
  private sequence=0
  private pending=new Map<number,{resolve:(value:SuccessfulResponse)=>void;reject:(reason:unknown)=>void}>()
  constructor(){
    this.worker.onmessage=(e:MessageEvent<EngineResponse>)=>{
      const response=e.data,task=this.pending.get(response.id)
      if(!task)return
      this.pending.delete(response.id)
      if(response.type==='error')task.reject(new EngineError(response))
      else task.resolve(response)
    }
    this.worker.onerror=()=>this.fail(new Error('SQLite worker failed. Reset the database to retry.'))
  }
  request(message:Request):Promise<SuccessfulResponse>{
    const id=++this.sequence
    return new Promise((resolve,reject)=>{
      this.pending.set(id,{resolve,reject})
      this.worker.postMessage({...message,id})
    })
  }
  private fail(error:Error){for(const p of this.pending.values())p.reject(error);this.pending.clear()}
  terminate(){this.worker.terminate();this.fail(new Error('Query cancelled.'))}
}
