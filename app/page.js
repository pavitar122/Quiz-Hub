"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { fetchSettings, fetchSubjects, lastSubjects, useProgress } from "@/lib/api-client";
import Counter from "@/components/Counter";
import Bar from "@/components/Bar";
import { sessionHref, sessionLabel, sessionPct, sessionPlace } from "@/lib/listen-session";
import FolderNames from "@/components/FolderNames";
import { catTotal, folderHref } from "@/lib/subject-list";
import { IconPlay, IconArrowRight, IconBolt, IconEdit, IconFolder, IconBuilding, IconBook, IconGlobe, IconPaper } from "@/components/Icons";

// The picture on each folder. Its colour is in globals.css, under the same id.
const FOLDER_ICONS={ civil1:IconBuilding, civil2:IconBook, nontechnical:IconGlobe, rajasthan_je:IconPaper };

export default function HomePage(){
  const [cats,setCats]=useState(()=>lastSubjects()?.categories||[]);
  const [groups,setGroups]=useState(()=>lastSubjects()?.groups||[]);
  const [naming,setNaming]=useState(false); // admin is changing the folder names
  const progress=useProgress();
  const [loading,setLoading]=useState(()=>!lastSubjects());
  const [loadError,setLoadError]=useState(null);
  const [goal,setGoal]=useState(30);
  const { user } = useAuth();
  const listRef = useRef(null);

  // The daily goal is set by admins for everyone.
  useEffect(()=>{
    fetchSettings()
      .then(d=>{ const g=Number(d.dailyGoal); if(Number.isInteger(g)&&g>0) setGoal(g); })
      .catch(()=>{});
  },[]);

  const loadMeta=()=>{
    if(!lastSubjects()) setLoading(true); // coming back: keep the list on screen
    setLoadError(null);
    // Lightweight metadata only (titles/descriptions/counts) — the homepage
    // never needs full question text, and this keeps the initial load fast
    // however large the question bank grows.
    fetchSubjects()
      .then(d=>{
        setCats(d.categories||[]);
        setGroups(d.groups||[]);
        setLoading(false);
      })
      .catch(e=>{ setLoadError(e.message||"Something went wrong while loading."); setLoading(false); });
  };
  useEffect(loadMeta,[]);

  const totalQuestions=cats.reduce((a,c)=>a+catTotal(c),0);
  const acc = overallAccuracy(progress);
  const weak = weakest(progress,cats);

  const todayStr=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
  const isToday=progress?.dailyTestCorrect?.date===todayStr;
  const todayTotal = isToday ? Object.values(progress?.dailyTestCorrect?.counts||{}).reduce((a,b)=>a+(Number(b)||0),0) : 0;
  const goalPct = Math.min(1, todayTotal/goal);

  // unfinished Listen & Learn sessions, newest first → Continue at the top, the rest as rows
  const sessions = (progress?.listen||[])
    .map(s=>({ ...s, cat: cats.find(c=>c.id===s.catId) }))
    .filter(s=>s.cat && !s.done)
    .slice(0,6);
  const latest = sessions[0];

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
              <p>Listen &amp; Learn · {sessionLine(latest)}</p>
              <Link href={`/subject/${latest.catId}`} className="text-link small-text">View subject</Link>
            </div>
            <Bar pct={sessionPct(latest)}/>
            <div className="btn-row">
              <Link href={sessionHref(latest)} className="btn xl"><IconPlay/>Continue</Link>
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
            <div><dt>Questions</dt><dd>{totalQuestions.toLocaleString()}</dd></div>
          </dl>
        </section>
      </div>

      {(sessions.length>1 || weak) && (
        <section className="sessions" aria-label="More to continue">
          {sessions.slice(1).map(s=>(
            <div key={s.catId+s.set} className="row">
              <div className="row-main">
                <Link href={`/subject/${s.catId}`}><b>{s.cat.title}</b><small>{sessionLine(s)}</small></Link>
              </div>
              <span className="row-end">{sessionPct(s)}%</span>
              <Link href={sessionHref(s)} className="btn secondary" aria-label={`Resume ${s.cat.title}, ${sessionLabel(s)}`}>Resume</Link>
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
        <div className="head">
          <h2>Folders</h2>
          {user?.role==="admin" && <button className="btn ghost" onClick={()=>setNaming(true)}><IconEdit size={16}/>Edit names</button>}
        </div>
        <div className="folders">
          {groups.map(g=>{
            const inside=cats.filter(c=>c.group===g.id);
            const daily=isToday ? (progress?.dailyTestCorrect?.counts?.[g.id]||0) : 0;
            const parts=inside.length===1 ? `${inside[0].subcats.length} chapters` : `${inside.length} subjects`;
            const Icon=FOLDER_ICONS[g.id]||IconFolder;
            return (
              <Link key={g.id} href={folderHref(g.id,cats)} className="folder" data-folder={g.id} title={g.blurb}>
                <span className="folder-tab">{daily>0 && `${daily} today`}</span>
                <span className="folder-papers"/>
                <span className="folder-front">
                  <Icon size={28}/>
                  <b>{g.label}</b>
                  <small><span>{parts}</span> <span>{inside.reduce((a,c)=>a+catTotal(c),0).toLocaleString()} questions</span></small>
                </span>
              </Link>
            );
          })}
        </div>
      </section>
      {naming && <FolderNames groups={groups} onSaved={()=>fetchSubjects({fresh:true}).then(d=>setGroups(d.groups||[]))} onClose={()=>setNaming(false)}/>}
    </>
  );
}

function greeting(){
  const h=new Date().getHours();
  return h<12?"Good morning":h<17?"Good afternoon":"Good evening";
}
const sessionLine=(s)=>`${sessionLabel(s)} · ${sessionPlace(s)}`;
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
