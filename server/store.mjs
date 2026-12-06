/**
 * Store: persistence boundary shared by library and run repositories.
 * @typedef {object} Store
 * @property {(key:string)=>Promise<string|null>} read
 * @property {(key:string, json:string, options?:{beforeCommit?:()=>Promise<void>})=>Promise<void>} write
 * @property {(prefix:string, options?:{recovery?:boolean})=>Promise<string[]>} list
 * @property {<T>(operation:()=>Promise<T>)=>Promise<T>} exclusive
 * @property {()=>Promise<void>} flush
 * JSON serialization is per Store instance, not across processes/instances.
 */
export function assertStore(store) {
  for (const name of ['read', 'write', 'list', 'exclusive', 'flush'])
    if (typeof store?.[name] !== 'function') throw Error('Invalid Store adapter.');
  return store;
}

// Recovery listings must exclude work leased by another live Store owner.
// The single-owner JSON adapter has no cross-process lease guarantee.
