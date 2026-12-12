/* SPDX-License-Identifier: MIT OR Apache-2.0 */
export const TEAM_PERMISSION_LABELS={
  financeRead:'Read-only books: reports, chart, ledger and inventory valuation',
  sell:'Point of sale: issue paid receipts and view own sales',
  catalogue:'Inventory: view catalogue and stock counts',
  products:'Products: add, edit and archive products',
  stock:'Stock: receive, remove and view stock values',
  lowStock:'Alerts: see low stock',
  cashWatch:'Alerts: see high cash warning'
};
export const TEAM_TEMPLATES=[
  {id:'counter',name:'Cashier',permissions:['sell']},
  {id:'accountant',name:'Accountant',permissions:['financeRead']},
  {id:'inventory-view',name:'Inventory viewer',permissions:['catalogue','lowStock']},
  {id:'stock-manager',name:'Stock manager',permissions:['catalogue','products','stock','lowStock']},
  {id:'counter-lead',name:'Counter lead',permissions:['sell','catalogue','lowStock','cashWatch']}
];
export const teamWrites=['sell','products','stock'];
export function cleanTeamPermissions(permissions) {
  if(!Array.isArray(permissions)||permissions.some(x=>typeof x!=='string'||!Object.hasOwn(TEAM_PERMISSION_LABELS,x)))return [];
  if(permissions.includes('financeRead')&&teamWrites.some(x=>permissions.includes(x)))return [];
  return Object.keys(TEAM_PERMISSION_LABELS).filter(x=>permissions.includes(x));
}
export function teamModules(p) {
  return [...(p.includes('financeRead')?['Reports','Chart of accounts','Ledger explorer','Inventory accounting']:[]),
    ...(p.includes('sell')?['Point of sale']:[]),
    ...(p.some(x=>['catalogue','stock','products'].includes(x))?['Inventory']:[]),
    ...(p.some(x=>['lowStock','cashWatch'].includes(x))?['Alerts']:[])];
}
