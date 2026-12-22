"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { fetchSubjects, lastSubjects, useProgress } from "@/lib/api-client";
import { catTotal, categoryStatus, donePct, sortCats } from "@/lib/subject-list";
import Bar from "@/components/Bar";
import { IconArrowLeft, IconArrowRight, IconCheck, IconSearch } from "@/components/Icons";

// The subjects of one folder on Home.
export default function FolderPage(){
  const { id } = useParams();
  const [data,setData]=useState(()=>lastSubjects());
  const [loadError,setLoadError]=useState(null);
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [sort,setSort]=useState("default");
  const progress=useProgress();
  const searchRef=useRef(null);

  const load=()=>{
    setLoadError(null);
    fetchSubjects().then(setData).catch(e=>setLoadError(e.message||"Something went wrong while loading."));
  };
  useEffect(load,[]);
  useEffect(()=>{
    const onKey=(e)=>{
      if(e.key==="/" && document.activeElement?.tagName!=="INPUT" && document.activeElement?.tagName!=="TEXTAREA"){
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
  },[]);

  const back=<Link href="/" className="back-link"><IconArrowLeft/>All folders</Link>;
  const folder=data?.groups?.find(g=>g.id===id);

  if(!data && !loadError) return (
    <div role="status" aria-label="Loading" style={{paddingTop:56}}>
      <div className="skeleton" style={{height:80,marginBottom:32}}></div>
      {Array.from({length:6}).map((_,i)=><div key={i} className="skeleton" style={{height:56}}></div>)}
    </div>
  );
  if(!folder) return (
    <>
      {back}
      <div className="message">
        <h2>{data ? "This folder is not here" : "Couldn't load this folder"}</h2>
        <p>{data ? "Go back to see all folders." : `${loadError} Check your connection and try again.`}</p>
        <div className="btn-row">
          {!data && <button className="btn" onClick={load}>Try again</button>}
          <Link href="/" className="btn secondary">Home</Link>
        </div>
      </div>
    </>
  );

  const inside=data.categories.filter(c=>c.group===id);
  const q=search.trim().toLowerCase();
  const shown=sortCats(inside.filter(cat=>
    (!q || cat.title.toLowerCase().includes(q) || (cat.description||"").toLowerCase().includes(q)) &&
    (filter==="all" || categoryStatus(cat,progress)===filter)), sort, progress);
  const counts={new:0,progress:0,done:0};
  inside.forEach(cat=>counts[categoryStatus(cat,progress)]++);

  return (
    <>
      {back}
      <section className="intro">
        <h1>{folder.label}</h1>
        <p className="facts"><b>{inside.length}</b> subjects · <b>{inside.reduce((a,c)=>a+catTotal(c),0).toLocaleString()}</b> questions</p>
      </section>
      <section>
        <div className="tools" style={{marginBottom:14}}>
          <label className="search">
            <IconSearch size={20}/>
            <input ref={searchRef} type="text" placeholder="Search subjects" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search subjects" />
            <kbd>/</kbd>
          </label>
          <select className="field" value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter subjects">
            <option value="all">All {inside.length}</option>
            <option value="new">Not started {counts.new}</option>
            <option value="progress">In progress {counts.progress}</option>
            <option value="done">Completed {counts.done}</option>
          </select>
          <select className="field" value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort subjects">
            <option value="default">Sort: Default</option>
            <option value="az">Sort: A–Z</option>
            <option value="size">Sort: Most questions</option>
            <option value="progress">Sort: Least progress</option>
          </select>
        </div>
        <div className="list">
          {shown.length===0 ? (
            <div className="empty">
              <b>{inside.length===0 ? "No subjects here yet" : "No subjects match"}</b>
              {inside.length===0 ? "New subjects will appear here as soon as they're added." : "Try a different search or filter."}
            </div>
          ) : shown.map(cat=>{
            const best=progress?.bestScores?.[cat.id]?.FULL;
            const pct=donePct(cat,progress);
            const st=categoryStatus(cat,progress);
            return (
              <Link key={cat.id} href={`/subject/${cat.id}`} className="row">
                <span className="row-main">
                  <b>{cat.title}</b>
                  <small>{cat.subcats.length} chapters · {catTotal(cat).toLocaleString()} questions{best ? ` · last ${best.pct}%` : ""}</small>
                </span>
                {st==="done" && <span className="row-end done"><IconCheck/>Completed</span>}
                {st==="progress" && <span className="row-end row-progress">{pct}% done<Bar pct={pct} size="thin"/></span>}
                <IconArrowRight/>
              </Link>
            );
          })}
        </div>
      </section>
    </>
  );
}
