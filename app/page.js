"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import Counter from "@/components/Counter";
import { monogram, toneOf } from "@/lib/badge";
import { listCheckpoints } from "@/lib/checkpoint";
import {
  IconSearch, IconTarget, IconFlame, IconLayers, IconTrophy, IconPlay, IconArrowRight, IconBolt, IconBook,
} from "@/components/Icons";

const GOAL_KEY = "qh-daily-goal";
const GOAL_OPTIONS = [20, 30, 50, 100];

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
  const [editGoal,setEditGoal]=useState(false);
  const { user } = useAuth();
  const searchRef = useRef(null);
  const gridRef = useRef(null);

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
  useEffect(()=>{
    try{ const g=parseInt(localStorage.getItem(GOAL_KEY)); if(GOAL_OPTIONS.includes(g)) setGoal(g); }catch{}
  },[]);
  const chooseGoal=(g)=>{ setGoal(g); setEditGoal(false); try{ localStorage.setItem(GOAL_KEY,String(g)); }catch{} };

  const loadMeta=()=>{
    setLoading(true);
    setLoadError(null);
    // Lightweight metadata only (titles/descriptions/counts) — the homepage
    // never needs full question text, and this keeps the initial load fast
    // however large the question bank grows.
    fetch("/api/questions?meta=1")
      .then(r=>{ if(!r.ok) throw new Error("Could not load subjects"); return r.json(); })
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

  const activeMeta=groups.find(g=>g.id===activeApp) || groups[0];
  const totalQGroup=groupCats.reduce((a,c)=>a+catTotal(c),0);
  const acc = overallAccuracy(progress);
  const weak = weakest(progress,groupCats);

  const todayStr=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
  const isToday=progress?.dailyTestCorrect?.date===todayStr;
  const todayTotal = isToday ? Object.values(progress?.dailyTestCorrect?.counts||{}).reduce((a,b)=>a+(Number(b)||0),0) : 0;
  const goalPct = Math.min(1, todayTotal/goal);

  // unfinished practice sessions → "Continue practicing" dashboard
  const checkpoints = loading ? [] : listCheckpoints(user, progress)
    .map(({catId,checkpoint})=>({ catId, checkpoint, cat: cats.find(c=>c.id===catId) }))
    .filter((c)=>c.cat)
    .sort((a,b)=>(b.checkpoint.updatedAt||0)-(a.checkpoint.updatedAt||0))
    .slice(0,6);
  const latest = checkpoints[0];
  const resumeHref = (catId,cp)=>`/quiz/${catId}?mode=practice&type=${cp.type}${cp.idx!=null?`&idx=${cp.idx}`:""}&resume=1`;

  if(loadError){
    return (
      <div className="error-card">
        <span className="dwg-tag">Loading failed</span>
        <h2>Couldn&apos;t load Quiz Hub</h2>
        <p>{loadError} Check your connection and try again.</p>
        <div className="btn-row center">
          <button className="btn" onClick={loadMeta}>Try again</button>
        </div>
      </div>
    );
  }

  if(loading){
    return (
      <>
        <div className="skeleton skeleton-hero"></div>
        <div className="skeleton-grid" style={{marginBottom:20}}>
          {Array.from({length:3}).map((_,i)=><div key={i} className="skeleton skeleton-card" style={{height:84}}></div>)}
        </div>
        <div className="skeleton-grid">
          {Array.from({length:6}).map((_,i)=><div key={i} className="skeleton skeleton-card" style={{animationDelay:(i*0.04)+"s"}}></div>)}
        </div>
      </>
    );
  }

  const firstName = (user?.name||"").trim().split(/\s+/)[0];
  const R=42, C=2*Math.PI*R;

  return (
    <>
      <section className="hero">
        <div className="hero-grid">
          <div>
            <span className="dwg-tag">{greeting()}{firstName ? `, ${firstName}` : ""}</span>
            <h1>{user ? "Ready for today's practice?" : "Master civil engineering, one question at a time."}</h1>
            <p>{user
              ? "Pick up where you left off, sharpen weak chapters, or take a quick random test. Progress syncs across all your devices."
              : "Test yourself, practice until it sticks, or listen hands-free. Create a free account to sync progress across devices."}</p>
            <div className="hero-actions">
              {latest ? (
                <Link href={resumeHref(latest.catId,latest.checkpoint)} className="btn lg"><IconPlay size={16}/>Continue {latest.cat.title.length>22 ? "practice" : latest.cat.title}</Link>
              ) : (
                <button className="btn lg" onClick={()=>gridRef.current?.scrollIntoView({behavior:"smooth",block:"start"})}><IconBook size={17}/>Browse subjects</button>
              )}
              {!user && <Link href="/auth/signup" className="btn lg glass">Create free account</Link>}
            </div>
          </div>
          <div className="goal-card">
            <div className="goal-ring">
              <svg width="96" height="96" viewBox="0 0 96 96">
                <circle className="track" cx="48" cy="48" r={R} fill="none" strokeWidth="9" />
                <circle className="bar" cx="48" cy="48" r={R} fill="none" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={C} strokeDashoffset={C*(1-goalPct)} />
              </svg>
              <div className="val"><b>{user ? <Counter value={todayTotal}/> : "—"}</b><span>of {goal}</span></div>
            </div>
            <div className="goal-meta">
              <span className="t">Daily goal</span>
              <span className="h">{!user ? "Log in to track" : goalPct>=1 ? "Goal reached! 🎉" : `${goal-todayTotal} to go`}</span>
              <span className="s">Correct answers in Test mode today</span>
              {editGoal ? (
                <div className="goal-options">
                  {GOAL_OPTIONS.map(g=><button key={g} className={g===goal?"active":""} onClick={()=>chooseGoal(g)}>{g}</button>)}
                </div>
              ) : (
                <button className="goal-edit" onClick={()=>setEditGoal(true)}><IconTarget size={13}/>Change goal</button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="stat-strip">
        <div className="stat-chip"><span className="stat-icon"><IconLayers/></span><div className="stat-body"><div className="num"><Counter value={totalQGroup} /></div><div className="lab">Questions in bank</div></div></div>
        <div className="stat-chip"><span className="stat-icon green"><IconTarget/></span><div className="stat-body"><div className="num">{acc===null?"—":<Counter value={acc} suffix="%" />}</div><div className="lab">Overall accuracy</div></div></div>
        <div className="stat-chip"><span className="stat-icon amber"><IconFlame/></span><div className="stat-body"><div className="num"><Counter value={progress?.stats?.bestStreak||0} /></div><div className="lab">Best streak</div></div></div>
        <div className="stat-chip"><span className="stat-icon teal"><IconTrophy/></span><div className="stat-body"><div className="num"><Counter value={progress?.stats?.sessionsCompleted||0} /></div><div className="lab">Sessions done</div></div></div>
      </div>

      {checkpoints.length>0 && (
        <>
          <div className="section-head">
            <div><h2>Continue practicing</h2><p>Your unfinished practice sessions — saved automatically.</p></div>
          </div>
          <div className="checkpoint-list">
            {checkpoints.map(({catId,checkpoint:cp,cat})=>{
              const done=cp.completedCount||0;
              const total=cp.totalUnique||0;
              const pct=total>0?Math.round((done/total)*100):0;
              return (
                <div key={catId} className="checkpoint-item">
                  <div className="ci-top">
                    <span className="cat-icon" style={{"--tone":toneOf(cat.title)}}>{monogram(cat.title)}</span>
                    <div style={{minWidth:0}}>
                      <div className="ci-title">{cat.title}</div>
                      <div className="ci-meta">
                        <span>{catLabel(cp)} · question {Math.min(total, done+1)} of {total}</span>
                        <span>Mastered {cp.mastered||0} · {timeAgo(cp.updatedAt)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="resume-progress">
                    <div className="bar"><div className="fill" style={{width:pct+"%"}}></div></div>
                    <span>{pct}%</span>
                  </div>
                  <div className="ci-actions">
                    <Link href={resumeHref(catId,cp)} className="btn small"><IconPlay size={13}/>Resume</Link>
                    <Link href={`/subject/${catId}`} className="btn small ghost">View subject</Link>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="section-head" ref={gridRef} style={{scrollMarginTop:80}}>
        <div><h2>Question banks</h2><p>{activeMeta?.blurb || "Choose a bank, then pick a subject."}</p></div>
      </div>
      <div className="app-switcher">
        {groups.map(g=>{
          const gCats=cats.filter(c=>c.group===g.id);
          const gTotal=gCats.reduce((a,c)=>a+catTotal(c),0);
          const daily=isToday ? (progress?.dailyTestCorrect?.counts?.[g.id]||0) : 0;
          return (
            <button key={g.id} className={`app-tab ${activeApp===g.id?"active":""}`} onClick={()=>{setActiveApp(g.id); setFilter("all");}} aria-pressed={activeApp===g.id}>
              <span className="app-tab-icon">{g.code}</span>
              <span className="app-tab-text">
                <span className="app-tab-label">{g.label}</span>
                <span className="app-tab-meta">{gCats.length} subjects · {gTotal.toLocaleString()} questions</span>
                <span className="daily-count" title="Correct answers today in Test mode — resets at midnight IST">
                  <span className={`daily-dot ${daily>0?"on":""}`}></span>
                  Today: {user ? <Counter value={daily} /> : "—"} correct
                </span>
              </span>
              <span className={`daily-pill ${daily>0?"has-count":""}`} aria-hidden>{user ? daily : "—"}</span>
            </button>
          );
        })}
      </div>

      {weak && (
        <Link href={`/quiz/${weak.catId}?mode=practice&type=sub&idx=${weak.idx}`} className="focus-card" style={{margin:"0 0 18px"}}>
          <span className="stat-icon amber"><IconBolt/></span>
          <span style={{minWidth:0}}>
            <span className="ft">Suggested focus</span>
            <div className="fb">{weak.name} <span>· {weak.catTitle} · best {weak.pct}%</span></div>
          </span>
          <IconArrowRight className="go"/>
        </Link>
      )}

      <div className="toolbar">
        <label className="searchbar">
          <IconSearch/>
          <input ref={searchRef} type="text" placeholder="Search subjects…" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search subjects" />
          <kbd className="hide-xs">/</kbd>
        </label>
        <div className="filter-chips" role="tablist" aria-label="Filter subjects">
          <button className={filter==="all"?"active":""} onClick={()=>setFilter("all")}>All <span className="count">{counts.all}</span></button>
          <button className={filter==="new"?"active":""} onClick={()=>setFilter("new")}>Not started <span className="count">{counts.new}</span></button>
          <button className={filter==="progress"?"active":""} onClick={()=>setFilter("progress")}>In progress <span className="count">{counts.progress}</span></button>
          <button className={filter==="done"?"active":""} onClick={()=>setFilter("done")}>Completed <span className="count">{counts.done}</span></button>
        </div>
        <select className="mf-select" style={{width:"auto",minWidth:170,background:"var(--card)"}} value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort subjects">
          <option value="default">Sort: Default</option>
          <option value="az">Sort: A–Z</option>
          <option value="size">Sort: Most questions</option>
          <option value="progress">Sort: Least progress</option>
        </select>
      </div>

      <div className="category-grid">
        {sorted.length===0 ? (
          <div className="empty-state">
            <IconSearch size={28}/>
            <b>{groupCats.length===0 ? "No subjects here yet" : "No subjects match"}</b>
            {groupCats.length===0 ? "New subjects will appear here as soon as they're added." : "Try a different search or filter."}
          </div>
        ) : sorted.map(cat=>{
            const total=catTotal(cat);
            const best=(progress?.bestScores?.[cat.id]||{})["FULL"];
            const attempted=cat.subcats.filter((_,i)=>progress?.bestScores?.[cat.id]?.[String(i)]).length;
            const pct=cat.subcats.length?Math.round((attempted/cat.subcats.length)*100):0;
            const st=categoryStatus(cat,progress);
            return (
              <Link key={cat.id} href={`/subject/${cat.id}`}>
                <div className="category-card" style={{"--tone":toneOf(cat.title)}}>
                  <div className="cat-top">
                    <span className="cat-icon">{monogram(cat.title)}</span>
                    <span className={`cat-status ${st}`}>{st==="new"?"Not started":st==="done"?"Completed":`${pct}% done`}</span>
                  </div>
                  <h2>{cat.title}</h2>
                  <p>{cat.description || `${cat.subcats.length} chapters of objective questions.`}</p>
                  <div className="cat-progress-row"><span><b>{cat.subcats.length}</b> chapters · <b>{total.toLocaleString()}</b> Qs</span><span>{best ? `Last ${best.pct}%` : ""}</span></div>
                  <div className="cat-progress-bar"><div className="cat-progress-fill" style={{width:pct+"%"}}></div></div>
                </div>
              </Link>
            );
          })}
      </div>
    </>
  );
}

function greeting(){
  const h=new Date().getHours();
  return h<12?"Good morning":h<17?"Good afternoon":"Good evening";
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
