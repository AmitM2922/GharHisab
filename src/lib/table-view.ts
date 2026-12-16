import {useState} from 'react';

export const tablePageSizes=[10,25,50,100] as const;
export type TablePageSize=typeof tablePageSizes[number];
export type TableValue=number|string;
export type TableSort={column:number;direction:'ascending'|'descending'};

const collator=new Intl.Collator('en-IN',{numeric:true,sensitivity:'base'});

export function compareTableValues(a:TableValue,b:TableValue){
 if(typeof a==='number'&&typeof b==='number')return a-b;
 return collator.compare(String(a),String(b));
}

export function tablePageSize(value:unknown):TablePageSize{
 return tablePageSizes.find(size=>size===Number(value))??tablePageSizes[0];
}

export function tablePage<T>(rows:readonly T[],size:TablePageSize,requested:number){
 const pages=Math.max(1,Math.ceil(rows.length/size));
 const page=Number.isSafeInteger(requested)?Math.min(pages,Math.max(1,requested)):1;
 const offset=(page-1)*size;
 return {page,pages,rows:rows.slice(offset,offset+size)};
}

export function useTableView<T>(rows:readonly T[],values:(row:T)=>readonly TableValue[],filterColumn:number){
 const [query,setQuery]=useState('');
 const [filter,setFilter]=useState('');
 const [sort,setSort]=useState<TableSort>();
 const [size,setSize]=useState<TablePageSize>(10);
 const [page,setPage]=useState(1);
 const term=query.trim().toLocaleLowerCase('en-IN');
 const indexed=rows.map(row=>({row,cells:values(row)}));
 const filterOptions=[...new Set(indexed.map(({cells})=>String(cells[filterColumn]??'')).filter(Boolean))]
  .sort(compareTableValues);
 const activeFilter=filterOptions.includes(filter)?filter:'';
 const matched=indexed.filter(({cells})=>(!activeFilter||String(cells[filterColumn])===activeFilter)&&
  (!term||cells.some(cell=>String(cell).toLocaleLowerCase('en-IN').includes(term))));
 if(sort)matched.sort((a,b)=>{
  const order=compareTableValues(a.cells[sort.column],b.cells[sort.column]);
  return sort.direction==='ascending'?order:-order;
 });
 const filteredRows=matched.map(({row})=>row);
 const paged=tablePage(filteredRows,size,page);

 return {
  query,filter:activeFilter,filterOptions,sort,size,filteredRows,...paged,
  changeQuery(value:string){setQuery(value);setPage(1)},
  changeFilter(value:string){setFilter(value);setPage(1)},
  changeSort(column:number){
   setSort(current=>({column,direction:current?.column===column&&current.direction==='ascending'?'descending':'ascending'}));
   setPage(1);
  },
  changeSize(value:TablePageSize){setSize(value);setPage(1)},
  changePage:setPage,
  clear(){setQuery('');setFilter('');setSort(undefined);setPage(1)},
 };
}
