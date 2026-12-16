import {ArrowDown,ArrowDownUp,ArrowUp,ChevronFirst,ChevronLast,ChevronLeft,ChevronRight,ListFilter,Search} from 'lucide-react';
import {useLayoutEffect,useRef} from 'react';
import {tablePageSize,tablePageSizes,type TablePageSize,type TableSort} from '../lib/table-view';
import './table-workspace.css';

export function useTableScroll(view:string){
 const viewport=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  if(viewport.current)viewport.current.scrollTop=0;
 },[view]);
 return viewport;
}

type PaginationProps={
 page:number;
 pages:number;
 size:TablePageSize;
 count:number;
 changePage:(page:number)=>void;
 changeSize:(size:TablePageSize)=>void;
};

export function TablePagination({page,pages,size,count,changePage,changeSize}:PaginationProps){
 const firstRecord=count?(page-1)*size+1:0;
 const lastRecord=Math.min(page*size,count);
 return <nav className="table-pagination" aria-label="Table pagination">
  <label className="table-page-size">Rows per page<select value={size} onChange={event=>changeSize(tablePageSize(event.target.value))}>
   {tablePageSizes.map(option=><option key={option}>{option}</option>)}
  </select></label>
  <div className="table-page-summary" role="status">
   <strong>Page {page} of {pages}</strong>
   <span>{firstRecord.toLocaleString('en-IN')}–{lastRecord.toLocaleString('en-IN')} of {count.toLocaleString('en-IN')} records</span>
  </div>
  <div className="table-page-buttons" role="group" aria-label="Page controls">
   <button type="button" className="icon-btn" aria-label="First page" title="First page" disabled={page===1} onClick={()=>changePage(1)}><ChevronFirst size={18}/></button>
   <button type="button" className="icon-btn" aria-label="Previous page" title="Previous page" disabled={page===1} onClick={()=>changePage(page-1)}><ChevronLeft size={18}/></button>
   <button type="button" className="icon-btn" aria-label="Next page" title="Next page" disabled={page===pages} onClick={()=>changePage(page+1)}><ChevronRight size={18}/></button>
   <button type="button" className="icon-btn" aria-label="Last page" title="Last page" disabled={page===pages} onClick={()=>changePage(pages)}><ChevronLast size={18}/></button>
  </div>
 </nav>;
}

type FilterProps={
 query:string;
 searchLabel:string;
 filter:string;
 filterLabel:string;
 filterOptions:readonly string[];
 changeQuery:(value:string)=>void;
 changeFilter:(value:string)=>void;
};

export function TableFilters({query,searchLabel,filter,filterLabel,filterOptions,changeQuery,changeFilter}:FilterProps){
 return <div className="table-filters">
  <label className="table-search">
   <Search size={16} aria-hidden="true"/>
   <input type="search" aria-label={searchLabel} placeholder={searchLabel} value={query} onChange={event=>changeQuery(event.target.value)}/>
  </label>
  <label className="table-filter-select">
   <ListFilter size={16} aria-hidden="true"/>
   <select aria-label={filterLabel} value={filter} onChange={event=>changeFilter(event.target.value)}>
    <option value="">Any {filterLabel.toLowerCase()}</option>
    {filterOptions.map(option=><option key={option}>{option}</option>)}
   </select>
  </label>
 </div>;
}

export function TableSortHeader({label,column,sort,changeSort,numeric=false}:{
 label:string;column:number;sort?:TableSort;changeSort:(column:number)=>void;numeric?:boolean;
}){
 const direction=sort?.column===column?sort.direction:undefined;
 const Icon=direction==='ascending'?ArrowUp:direction==='descending'?ArrowDown:ArrowDownUp;
 return <th scope="col" aria-sort={direction} className={numeric?'table-numeric':undefined}>
  <button type="button" className="table-sort-button" aria-label={'Sort by '+label} onClick={()=>changeSort(column)}>
   <span>{label}</span><Icon size={13} aria-hidden="true"/>
  </button>
 </th>;
}

export function TableEmpty({title,description,clear}:{title:string;description:string;clear?:()=>void}){
 return <div className="table-empty">
  <span className="table-empty-icon"><Search size={20} aria-hidden="true"/></span>
  <h3>{title}</h3><p>{description}</p>
  {clear&&<button className="btn" type="button" onClick={clear}>Clear filters</button>}
 </div>;
}
