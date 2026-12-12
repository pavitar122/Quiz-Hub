"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import Counter from "@/components/Counter";
import Bar from "@/components/Bar";
import { listCheckpoints } from "@/lib/checkpoint";
import { IconSearch, IconPlay, IconArrowRight, IconBolt, IconCheck } from "@/components/Icons";

export default function HomePage(){
  const [cats,setCats]=useState([]);
  const [groups,setGroups]=useState([]);
  const [activeApp,setActiveApp]=useState("civil1");
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [sort,setSort]=useState("default");
  const [progress,setProgress]=useState(null);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState(null);
  const [goal,setGoal]=useState(30);
  const { user } = useAuth();
  const searchRef = useRef(null);
  const listRef = useRef(null);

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
  // The daily goal is set by admins for everyone.
  useEffect(()=>{
    fetch("/api/settings",{cache:"no-store"}).then(r=>r.json())
      .then(d=>{ const g=Number(d.dailyGoal); if(Number.isInteger(g)&&g>0) setGoal(g); })
      .catch(()=>{});
  },[]);

  const loadMeta=()=>{
    setLoading(true);
    setLoadError(null);
    // Lightweight metadata only (titles/descriptions/counts) — the homepage
    // never needs full question text, and this keeps the initial load fast
    // however large the question bank grows.
    fetch("/api/questions?meta=1")
      .then(r=>{ if(!r.ok) throw new Error("Could not load subjects."); return r.json(); })
      .then(d=>{
        setCats(d.categories||[]);
        setGroups(d.groups||[]);
        if(d.groups?.length && !d.groups.some(g=>g.id==="civil1")) setActiveApp(d.groups[0].id);
        setLoading(false);
      })
      .catch(e=>{ setLoadError(e.message||"Something went wrong while loading."); setLoading(false); });
  };
  useEffect(loadMeta,[]);
  useEffect(()=>{
    if(user) fetch("/api/progress").then(r=>r.json()).then(d=>setProgress(d.progress)).catch(()=>{});
    else setProgress(null);
  },[user]);

  const groupCats = cats.filter(c=>c.group===activeApp);
  const q=search.trim().toLowerCase();
  const filtered = groupCats.filter(cat=>{
    if(q && !(cat.title.toLowerCase().includes(q) || (cat.description||"").toLowerCase().includes(q))) return false;
    if(filter!=="all" && categoryStatus(cat,progress)!==filter) return false;
    return true;
  });
  const sorted = sortCats(filtered, sort, progress);

  const counts={all:groupCats.length,new:0,progress:0,done:0};
  groupCats.forEach(cat=>counts[categoryStatus(cat,progress)]++);

  const totalQGroup=groupCats.reduce((a,c)=>a+catTotal(c),0);
  const acc = overallAccuracy(progress);
  const weak = weakest(progress,groupCats);

  const todayStr=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
  const isToday=progress?.dailyTestCorrect?.date===todayStr;
  const todayTotal = isToday ? Object.values(progress?.dailyTestCorrect?.counts||{}).reduce((a,b)=>a+(Number(b)||0),0) : 0;
  const goalPct = Math.min(1, todayTotal/goal);

  // unfinished practice sessions → Continue at the top, the rest as rows
  const checkpoints = loading ? [] : listCheckpoints(user, progress)
    .map(({catId,checkpoint})=>({ catId, checkpoint, cat: cats.find(c=>c.id===catId) }))
    .filter((c)=>c.cat)
    .sort((a,b)=>(b.checkpoint.updatedAt||0)-(a.checkpoint.updatedAt||0))
    .slice(0,6);
  const latest = checkpoints[0];
  const resumeHref = (catId,cp)=>`/quiz/${catId}?mode=practice&type=${cp.type}${cp.idx!=null?`&idx=${cp.idx}`:""}&resume=1`;

  if(loadError){
    return (
      <div className="message">
        <h2>Couldn&apos;t load Quiz Hub</h2>
        <p>{loadError} Check your connection and try again.</p>
        <div className="btn-row">
          <button className="btn" onClick={loadMeta}>Try again</button>
        </div>
      </div>
    );
  }

  if(loading){
    return (
      <div role="status" aria-label="Loading" style={{paddingTop:8}}>
        <div className="skeleton" style={{height:200,marginBottom:32}}></div>
        {Array.from({length:8}).map((_,i)=><div key={i} className="skeleton" style={{height:56}}></div>)}
      </div>
    );
  }

  const firstName = (user?.name||"").trim().split(/\s+/)[0];
  const hello = `${greeting()}${firstName ? `, ${firstName}` : ""}.`;
  const signUp = !user && <Link href="/auth/signup" className="btn xl secondary">Create free account</Link>;

  return (
    <>
      <div className="home-top">
        {latest ? (
          <section className="continue">
            <p>{hello} Pick up where you left off.</p>
            <h1><Link href={`/subject/${latest.catId}`}>{latest.cat.title}</Link></h1>
            <div className="head">
              <p>{cpLine(latest.checkpoint)} · mastered {latest.checkpoint.mastered||0} · {timeAgo(latest.checkpoint.updatedAt)}</p>
              <Link href={`/subject/${latest.catId}`} className="text-link small-text">View subject</Link>
            </div>
            <Bar pct={cpPct(latest.checkpoint)}/>
            <div className="btn-row">
              <Link href={resumeHref(latest.catId,latest.checkpoint)} className="btn xl"><IconPlay/>Continue</Link>
              {signUp}
            </div>
          </section>
        ) : (
          <section className="continue">
            <p>{hello}</p>
            <h1>{user ? "Ready for today's practice?" : "Master civil engineering, one question at a time."}</h1>
            <p>{user
              ? "Pick a subject, sharpen weak chapters, or take a quick random test. Your progress syncs across devices."
              : "Test yourself, practice until it sticks, or listen hands-free. Create a free account to sync progress across devices."}</p>
            <div className="btn-row">
              <button className="btn xl" onClick={()=>listRef.current?.scrollIntoView({behavior:"smooth",block:"start"})}>Browse subjects</button>
              {signUp}
            </div>
          </section>
        )}

        <section className="today">
          <div className="head">
            <h2>Today</h2>
            <span>{!user ? "Log in to track your daily goal" : goalPct>=1 ? <><b>{todayTotal}</b> of {goal} · Goal reached! 🎉</> : <><b>{todayTotal}</b> of {goal} · {goal-todayTotal} to go</>}</span>
          </div>
          <Bar pct={goalPct*100} size="thick"/>
          <p className="muted small-text">Correct answers in Test mode{user ? "" : ` · goal ${goal} a day`}</p>
          <dl className="stats">
            <div><dt>Accuracy</dt><dd>{acc===null?"—":<Counter value={acc} suffix="%" />}</dd></div>
            <div><dt>Best streak</dt><dd><Counter value={progress?.stats?.bestStreak||0} /></dd></div>
            <div><dt>Sessions done</dt><dd><Counter value={progress?.stats?.sessionsCompleted||0} /></dd></div>
            <div><dt>Questions</dt><dd>{totalQGroup.toLocaleString()}</dd></div>
          </dl>
        </section>
      </div>

      {(checkpoints.length>1 || weak) && (
        <section className="sessions" aria-label="More to continue">
          {checkpoints.slice(1).map(({catId,checkpoint:cp,cat})=>(
            <div key={catId} className="row">
              <div className="row-main">
                <Link href={`/subject/${catId}`}><b>{cat.title}</b><small>{cpLine(cp)} · mastered {cp.mastered||0} · {timeAgo(cp.updatedAt)}</small></Link>
              </div>
              <span className="row-end">{cpPct(cp)}%</span>
              <Link href={resumeHref(catId,cp)} className="btn secondary" aria-label={`Resume ${cat.title}`}>Resume</Link>
            </div>
          ))}
          {weak && (
            <Link href={`/quiz/${weak.catId}?mode=practice&type=sub&idx=${weak.idx}`} className="row go-focus">
              <IconBolt size={22}/>
              <span className="row-main"><b>Suggested focus: {weak.name}</b><small>{weak.catTitle} · best {weak.pct}%</small></span>
              <IconArrowRight/>
            </Link>
          )}
        </section>
      )}

      <section className="section" ref={listRef} style={{scrollMarginTop:72}}>
        <h2>Subjects</h2>
        <div className="seg tall" style={{"--n":groups.length,"--at":Math.max(0,groups.findIndex(g=>g.id===activeApp))}}>
          {groups.map(g=>{
            const gCats=cats.filter(c=>c.group===g.id);
            const daily=isToday ? (progress?.dailyTestCorrect?.counts?.[g.id]||0) : 0;
            return (
              <button key={g.id} className={activeApp===g.id?"on":""} onClick={()=>{setActiveApp(g.id); setFilter("all");}} aria-pressed={activeApp===g.id} title={g.blurb}>
                <span>{g.label.split(" / ")[0]}</span>
                <small>{gCats.length} subjects · {user ? `${daily} today` : `${gCats.reduce((a,c)=>a+catTotal(c),0).toLocaleString()} Qs`}</small>
              </button>
            );
          })}
        </div>
        <div className="tools">
          <label className="search">
            <IconSearch size={20}/>
            <input ref={searchRef} type="text" placeholder="Search subjects" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search subjects" />
            <kbd>/</kbd>
          </label>
          <select className="field" value={filter} onChange={e=>setFilter(e.target.value)} aria-label="Filter subjects">
            <option value="all">All {counts.all}</option>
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
          {sorted.length===0 ? (
            <div className="empty">
              <b>{groupCats.length===0 ? "No subjects here yet" : "No subjects match"}</b>
              {groupCats.length===0 ? "New subjects will appear here as soon as they're added." : "Try a different search or filter."}
            </div>
          ) : sorted.map(cat=>{
            const best=(progress?.bestScores?.[cat.id]||{})["FULL"];
            const attempted=cat.subcats.filter((_,i)=>progress?.bestScores?.[cat.id]?.[String(i)]).length;
            const pct=cat.subcats.length?Math.round((attempted/cat.subcats.length)*100):0;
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

function greeting(){
  const h=new Date().getHours();
  return h<12?"Good morning":h<17?"Good afternoon":"Good evening";
}
function cpPct(cp){ return cp.totalUnique>0 ? Math.round(((cp.completedCount||0)/cp.totalUnique)*100) : 0; }
function cpLine(cp){
  const total=cp.totalUnique||0;
  return `${catLabel(cp)} · question ${Math.min(total,(cp.completedCount||0)+1)} of ${total}`;
}
function catTotal(cat){ return (cat.subcats||[]).reduce((s,sc)=>s+(sc.count||0),0); }
function sortCats(list, sort, progress){
  const out=list.slice();
  if(sort==="az") out.sort((a,b)=>a.title.localeCompare(b.title));
  else if(sort==="size") out.sort((a,b)=>catTotal(b)-catTotal(a));
  else if(sort==="progress"){
    const done=(c)=>c.subcats.filter((_,i)=>progress?.bestScores?.[c.id]?.[String(i)]).length/(c.subcats.length||1);
    out.sort((a,b)=>done(a)-done(b));
  }
  return out;
}
function catLabel(checkpoint){
  const map={full:"Full subject", random:"Random 30", bookmarked:"Bookmarked", missed:"Past misses", sub:"Chapter"};
  let l=map[checkpoint.type]||"Practice";
  if(checkpoint.type==="sub" && checkpoint.idx!=null) l=`Chapter ${Number(checkpoint.idx)+1}`;
  return l;
}
function timeAgo(ts){
  if(!ts) return "just now";
  const s=Math.max(1,Math.floor((Date.now()-Number(ts))/1000));
  if(s<60) return "just now";
  const m=Math.floor(s/60);
  if(m<60) return `${m} min ago`;
  const h=Math.floor(m/60);
  if(h<24) return `${h} hr ago`;
  const d=Math.floor(h/24);
  return `${d} day${d>1?"s":""} ago`;
}

function categoryStatus(cat, progress){
  if(!progress) return "new";
  const scores=progress.bestScores?.[cat.id]||{};
  const attempted=cat.subcats.filter((_,i)=>scores[String(i)]).length;
  if(attempted===0) return "new";
  if(attempted>=cat.subcats.length) return "done";
  return "progress";
}
function overallAccuracy(p){
  if(!p || !p.stats || !p.stats.totalAnswered) return null;
  return Math.round((p.stats.totalCorrect/p.stats.totalAnswered)*100);
}
function weakest(progress,cats){
  if(!progress) return null;
  let worst=null;
  cats.forEach(cat=>{
    const scores=progress.bestScores?.[cat.id]||{};
    cat.subcats.forEach((sc,i)=>{
      const s=scores[String(i)];
      if(s && s.pct<100 && (!worst || s.pct<worst.pct)) worst={name:sc.name,pct:s.pct,catTitle:cat.title,catId:cat.id,idx:i};
    });
  });
  return worst;
}
