// The joined label must fit existing payment notices.
export function itemLabel(name:string, variant?:string) {
  return variant ? name+' · '+variant : name;
}

export function validVariant(name:string, variant:unknown): variant is string {
  return typeof variant==='string' && variant===variant.trim() &&
    !/[\x00-\x1f\x7f\u2028\u2029]/.test(variant) && Array.from(variant).length<=60 &&
    (!variant || Array.from(itemLabel(name,variant)).length<=120);
}

export const variantError='規格最多 60 個字符，不可換行。商品名稱連同規格及分隔符最多 120 個字符。';
export function variantFields(variant?:string) {
  return variant ? {variant} : {};
}
