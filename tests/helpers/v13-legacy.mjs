import assert from 'node:assert/strict';

// Compare every original value while independently checking the v13 and v24
// defaults. Never remove a pre-existing order currency or snapshot field.
export function legacyValues(value) {
  if(Array.isArray(value)) return value.map(legacyValues);
  if(!value || typeof value!=='object') return value;
  const result=Object.create(Object.getPrototypeOf(value));
  for(const [key,field] of Object.entries(value)) {
    if(key==='variant_snapshot' || key==='variant') {assert.equal(field,'');continue;}
    if(key==='minor_unit_digits') {assert.equal(field,2);continue;}
    if(key==='default_currency') {assert.equal(field,'HKD');continue;}
    if(key==='currency_revision') {assert.equal(field,1);continue;}
    if(key==='currency' && 'unit_price_cents' in value && 'name' in value && !('order_id' in value)) {assert.equal(field,'HKD');continue;}
    result[key]=legacyValues(field);
  }
  return result;
}
export function assertLegacyValues(actual,expected) { assert.deepEqual(legacyValues(actual),legacyValues(expected)); }
