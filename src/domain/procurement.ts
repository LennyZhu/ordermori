import type { ArrivalStatus } from '../data/orderManagement.ts';

export type ProcurementLine = {
  orderId:string; number:string; buyer:string; payment:'paid'|'unpaid';
  name:string; variant:string; quantity:number; status:ArrivalStatus|null;
};
export type ProcurementSource = {name:string;tracking:boolean;lines:ProcurementLine[]};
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
export function procurement(source:ProcurementSource,filter:ProcurementFilter){
  const products=new Map<string,Product>(),orders=new Set<string>();
  const search=filter.search.trim().toLowerCase();
  let quantity=0;
  for(const line of source.lines){
    if(filter.paidOnly && line.payment!=='paid')continue;
    if(source.tracking && filter.pendingOnly && line.status!=='pending')continue;
    const {name,variant,orderId,number,buyer,payment}=line;
    if(search && ![name,variant].some(text=>text.toLowerCase().includes(search)))continue;
    const key=JSON.stringify([name,variant]);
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
  return {products:Array.from(products.values()),quantity,orderCount:orders.size};
}

export function procurementText(products:Pick<Product,'name'|'variant'|'quantity'>[]){
  return products.map(({name,variant,quantity})=>
    name.replace(/[\r\n\u2028\u2029]+/g,' ')+(variant?' 【'+variant+'】':'')+' × '+quantity
  ).join('\n');
}
