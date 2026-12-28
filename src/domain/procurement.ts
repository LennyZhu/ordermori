import type { ArrivalStatus } from '../data/orderManagement.ts';

export type ProcurementLine = {
  itemId:string; orderRevision:number; linkRevision:number; arrivalRevision:number|null;
  orderId:string; number:string; buyer:string; payment:'paid'|'unpaid';
  name:string; variant:string; quantity:number; status:ArrivalStatus|null;
};
export type ProcurementSource = {
  batchId:string;shopId:string;batchRevision:number;settingsRevision:number;archived:boolean;
  name:string;tracking:boolean;lines:ProcurementLine[];
};
export type ProcurementFilter = {paidOnly:boolean;pendingOnly:boolean;search:string};
type Counts = Record<ArrivalStatus|'untracked',number>;
type Demand = {quantity:number;counts:Counts};
type Allocation = Pick<ProcurementLine,'orderId'|'number'|'buyer'|'payment'> & Demand;
type Product = Pick<ProcurementLine,'name'|'variant'> & Demand & {key:string;orders:Map<string,Allocation>};

function demand():Demand {
  return {quantity:0,counts:{pending:0,arrived:0,out_of_stock:0,untracked:0}};
}
function add(target:Demand,line:ProcurementLine){
  target.quantity+=line.quantity;
  target.counts[line.status??'untracked']+=line.quantity;
}

// Quantities are physical units. Never group by price, buyer display name or a joined display label.
function matches(line:ProcurementLine,paidOnly:boolean,search:string){
  return (!paidOnly || line.payment==='paid') &&
    (!search || line.name.toLowerCase().includes(search) || line.variant.toLowerCase().includes(search));
}
function productKey(line:ProcurementLine){return JSON.stringify([line.name,line.variant]);}

export function procurement(source:ProcurementSource,filter:ProcurementFilter){
  const products=new Map<string,Product>(),orders=new Set<string>();
  const search=filter.search.trim().toLowerCase();
  let quantity=0;
  const progress={pending:0,arrived:0,out_of_stock:0,untracked:0};
  for(const line of source.lines){
    if(!matches(line,filter.paidOnly,search))continue;
    progress[line.status??'untracked']++;
    if(source.tracking && filter.pendingOnly && line.status!=='pending')continue;
    const {name,variant,orderId,number,buyer,payment}=line;
    const key=productKey(line);
    let group=products.get(key);
    if(!group){
      group={key,name,variant,orders:new Map(),...demand()};
      products.set(key,group);
    }
    let allocation=group.orders.get(orderId);
    if(!allocation){
      allocation={orderId,number,buyer,payment,...demand()};
      group.orders.set(orderId,allocation);
    }
    add(allocation,line);
    add(group,line);
    orders.add(orderId);
    quantity+=line.quantity;
  }
  return {products:Array.from(products.values()),quantity,orderCount:orders.size,progress};
}

export function procurementText(products:Pick<Product,'name'|'variant'|'quantity'>[]){
  return products.map(({name,variant,quantity})=>
    name.replace(/[\r\n\u2028\u2029]+/g,' ')+(variant?' 【'+variant+'】':'')+' × '+quantity
  ).join('\n');
}

// Only pending lines qualify, so the pending-only display toggle never widens the write.
export function planBatchArrival(source:ProcurementSource,filter:Pick<ProcurementFilter,'paidOnly'|'search'>,key:string|null){
  const {batchId,shopId,batchRevision,settingsRevision}=source;
  const search=filter.search.trim().toLowerCase();
  const lines=source.lines.filter(line=>line.status==='pending' && matches(line,filter.paidOnly,search)
    && (key===null || productKey(line)===key));
  return {batchId,shopId,batchRevision,settingsRevision,key,paidOnly:filter.paidOnly,search,lines,
    productCount:new Set(lines.map(productKey)).size,
    unpaidCount:new Set(lines.filter(line=>line.payment==='unpaid').map(line=>line.orderId)).size,
    orderCount:new Set(lines.map(line=>line.orderId)).size,quantity:lines.reduce((sum,line)=>sum+line.quantity,0)};
}
export type BatchArrivalPlan=ReturnType<typeof planBatchArrival>;
