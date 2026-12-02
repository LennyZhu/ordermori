import type { OrderStore } from '../data/store.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import { getCurrencyDefinition } from '../domain/staged/currency.ts';
import { errorMessage } from '../domain/model.ts';

type Port=Pick<OrderStore,'getShopCurrency'|'saveShopCurrency'>;
type Settings=Awaited<ReturnType<Port['getShopCurrency']>>;
export interface CurrencySettingsState {
  phase:'loading'|'ready'|'saving';settings:Settings|null;choice:CurrencyCode|null;error:string;saved:boolean;
}
// Shared by the real page and host tests. Epochs discard late navigation/load results.
export class ShopCurrencySettingsController {
  private state:CurrencySettingsState={phase:'loading',settings:null,choice:null,error:'',saved:false};
  private listeners=new Set<()=>void>();
  private epoch=0;
  private active=false;
  private port:Port;
  constructor(port:Port){this.port=port;}
  getSnapshot=()=>this.state;
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  private set(state:CurrencySettingsState){this.state=state;this.listeners.forEach(fn=>fn());}
  start(){this.active=true;if(this.state.phase==='saving')this.state={...this.state,phase:'ready',saved:false};return this.load();}
  stop(){this.active=false;this.epoch++;}
  async load(preserveChoice=false){
    if(!this.active || this.state.phase==='saving') return;
    const epoch=++this.epoch,previous=this.state;
    this.set({...previous,phase:'loading',error:'',saved:false});
    try {
      const settings=await this.port.getShopCurrency();
      if(!this.active || this.epoch!==epoch) return;
      this.set({phase:'ready',settings,choice:preserveChoice && previous.settings?.shopId===settings.shopId?previous.choice:settings.currency,error:'',saved:false});
    } catch(cause){if(this.active && this.epoch===epoch)this.set({...previous,phase:'ready',error:errorMessage(cause),saved:false});}
  }
  choose(code:CurrencyCode){
    getCurrencyDefinition(code);
    if(!this.active || this.state.phase!=='ready' || !this.state.settings) return;
    this.set({...this.state,choice:code,saved:false});
  }
  async save(){
    const before=this.state;
    if(!this.active || before.phase!=='ready' || !before.settings || !before.choice || before.error) return false;
    const epoch=++this.epoch;
    this.set({...before,phase:'saving',error:'',saved:false});
    try {
      const settings=await this.port.saveShopCurrency(before.settings.shopId,before.settings.revision,before.choice);
      if(!this.active || this.epoch!==epoch) return false;
      this.set({phase:'ready',settings,choice:settings.currency,error:'',saved:true});return true;
    } catch(cause){
      if(this.active && this.epoch===epoch)this.set({...before,phase:'ready',error:errorMessage(cause),saved:false});
      return false;
    }
  }
}
