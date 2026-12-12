"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { fetchSubjects, lastSubjects, useProgress } from "@/lib/api-client";
import { readCheckpoint, removeCheckpoint, isSaneCheckpoint } from "@/lib/checkpoint";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  IconArrowLeft, IconArrowRight, IconSearch, IconTarget, IconRepeat, IconHeadphones, IconPlay,
} from "@/components/Icons";

const MODES = [
  { id: "test", title: "Test", desc: "Answer once, get scored. Builds your daily count.", Icon: IconTarget },
  { id: "practice", title: "Practice", desc: "Wrong answers come back until mastered. Auto-saved.", Icon: IconRepeat },
  { id: "listen", title: "Listen & Learn", desc: "One question per screen. Tap play to hear the question, options, answer and explanation, then swipe up for the next. Write on the page with your pen; scribbles clear when you leave.", Icon: IconHeadphones },
];

// The outline of a subject only has `count` per chapter; the full one has the questions.
const countOf=(sc)=>sc.questions?.length ?? sc.count ?? 0;

export default function SubjectPage(){
  const { id } = useParams();
  const [cat,setCat]=useState(()=>lastSubjects()?.categories?.find(c=>c.id===id)||null);
  const [loadError,setLoadError]=useState(null);
  const [mode,setMode]=useState("test");
  const [search,setSearch]=useState("");
  const [chFilter,setChFilter]=useState("all");
  const progress=useProgress();
  const [checkpoint,setCheckpoint]=useState(null);
  const [confirmDelete,setConfirmDelete]=useState(false);
  const { user } = useAuth();
  const searchRef = useRef(null);

  // remember the last study mode the learner picked
  useEffect(()=>{ try{ const m=localStorage.getItem("qh-mode"); if(MODES.some(x=>x.id===m)) setMode(m); }catch{} },[]);
  // Listen has its own code file: have it ready before a chapter is tapped
  useEffect(()=>{ if(mode==="listen") import("@/components/ListenMode").catch(()=>{}); },[mode]);
  const chooseMode=(m)=>{ setMode(m); try{ localStorage.setItem("qh-mode",m); }catch{} };

  // The small outline draws the page; the questions follow. They are needed for
  // searching question text, and a quiz opened from here finds them cached.
  const load=(opts)=>{
    setLoadError(null);
    fetchSubjects()
      .then(d=>setCat(cur=>cur || d.categories?.find(c=>c.id===id) || null))
      .catch(()=>{});
    fetch(`/api/questions?id=${id}`,opts)
      .then(r=>{ if(!r.ok) throw new Error("Could not load this subject."); return r.json(); })
      .then(d=>{ if(!d.category) throw new Error("Subject not found."); setCat(d.category); })
      .catch(e=>setLoadError(e.message||"Something went wrong while loading."));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(()=>{ load(); },[id]);
  // practice checkpoint for this subject (server for users, localStorage for guests)
  useEffect(()=>{
    const cp=readCheckpoint(user, id, progress);
    setCheckpoint(isSaneCheckpoint(cp)?cp:null);
  },[user,progress,id]);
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

  const back = <Link href="/" className="back-link"><IconArrowLeft/>All subjects</Link>;

  if(loadError) return (
    <>
      {back}
      <div className="message">
        <h2>Couldn&apos;t load this subject</h2>
        <p>{loadError} Check your connection and try again.</p>
        <div className="btn-row">
          <button className="btn" onClick={()=>{ setCat(null); load({cache:"reload"}); }}>Try again</button>
          <Link href="/" className="btn secondary">Home</Link>
        </div>
      </div>
    </>
  );

  if(!cat) return (
    <div role="status" aria-label="Loading" style={{paddingTop:56}}>
      <div className="skeleton" style={{height:120,marginBottom:32}}></div>
      {Array.from({length:7}).map((_,i)=><div key={i} className="skeleton" style={{height:56}}></div>)}
    </div>
  );

  const totalQ=cat.subcats.reduce((a,s)=>a+countOf(s),0);
  const scores=progress?.bestScores?.[cat.id]||{};
  const attempts=progress?.attemptCounts?.[cat.id]||{};
  const q=search.trim().toLowerCase();
  const filtered=cat.subcats.map((sc,i)=>({sc,i}))
    .filter(({sc})=> !q || sc.name.toLowerCase().includes(q) || sc.questions?.some(qq=>qq.text.toLowerCase().includes(q)))
    .filter(({i})=> chFilter==="all" || (chFilter==="new" ? !scores[String(i)] : chFilter==="weak" ? (scores[String(i)] && scores[String(i)].pct<70) : !!scores[String(i)]));
  const bookCount=(progress?.bookmarks?.[cat.id]||[]).length;
  const missCount=Object.values(progress?.missCounts?.[cat.id]||{}).filter(v=>v>0).length;
  const fullBest=scores["FULL"];
  const randomBest=scores["RANDOM"];
  const fullAttempts=attempts["FULL"]||0;
  const randomAttempts=attempts["RANDOM"]||0;
  const chaptersDone=cat.subcats.filter((_,i)=>scores[String(i)]).length;
  // finished tests of a whole chapter; results from before the counter existed count as one
  const testedTimes=(i)=>Math.max(attempts[String(i)]||0, scores[String(i)] ? 1 : 0);

  const cpDone=checkpoint?.completedCount||0;
  const cpTotal=checkpoint?.totalUnique||0;
  const cpPct=cpTotal>0?Math.round((cpDone/cpTotal)*100):0;
  const cpBase=`/quiz/${cat.id}?mode=practice&type=${checkpoint?.type||"full"}${checkpoint?.idx!=null?`&idx=${checkpoint.idx}`:""}`;
  const activeMode=MODES.find(m=>m.id===mode);
  const quizHref=(type)=>`/quiz/${cat.id}?mode=${mode}&type=${type}`;

  return (
    <>
      {back}

      <section className="intro">
        <h1>{cat.title}</h1>
        {cat.description && <p className="muted">{cat.description}</p>}
        <p className="facts">
          <b>{cat.subcats.length}</b> chapters · <b>{totalQ.toLocaleString()}</b> questions
          {user && <> · <b>{chaptersDone} of {cat.subcats.length}</b> tested</>}
          {fullBest && <> · full run best <b>{fullBest.pct}%</b></>}
        </p>
      </section>

      {checkpoint && (
        <section className="saved" aria-label="Saved practice session">
          <div className="row-main">
            <b>Saved practice session</b>
            <small>Question {Math.min(cpTotal, cpDone+1)} of {cpTotal} · {cpPct}%</small>
          </div>
          <button className="btn ghost" onClick={()=>setConfirmDelete(true)}>Delete</button>
          <Link href={cpBase} className="btn ghost" onClick={()=>removeCheckpoint(user, id)}>Start over</Link>
          <Link href={cpBase+"&resume=1"} className="btn"><IconPlay size={16}/>Resume</Link>
        </section>
      )}

      <section className="section">
        <h2>How do you want to study?</h2>
        <div className="seg strong" role="radiogroup" aria-label="Study mode" style={{"--n":MODES.length,"--at":MODES.findIndex(m=>m.id===mode)}}>
          {MODES.map(({id:mid,title,Icon})=>(
            <button key={mid} className={mode===mid?"on":""} role="radio" aria-checked={mode===mid} onClick={()=>chooseMode(mid)}><Icon size={20}/>{title}</button>
          ))}
        </div>
        <p key={mode} className="muted swap">{activeMode.desc}</p>
        <div className="pair starts">
          <StartRow href={quizHref("full")} title="Full subject">All {totalQ.toLocaleString()} questions{fullBest ? ` · last ${fullBest.correct}/${fullBest.total}`:""}{fullAttempts>0 ? ` · ${fullAttempts}×`:""}</StartRow>
          <StartRow href={quizHref("random")} title="Random 30">Mix from every chapter{randomBest ? ` · last ${randomBest.pct}%`:""}{randomAttempts>0 ? ` · ${randomAttempts}×`:""}</StartRow>
          <StartRow href={quizHref("bookmarked")} title="Bookmarked" off={bookCount===0}>{bookCount} saved</StartRow>
          <StartRow href={quizHref("missed")} title="Smart review" off={missCount===0}>{missCount} past misses</StartRow>
        </div>
      </section>

      <section className="section">
        <div className="head">
          <h2>Chapters</h2>
          <span>Opens in <b>{activeMode.title}</b> · {filtered.length} of {cat.subcats.length}</span>
        </div>
        <div className="tools">
          <label className="search">
            <IconSearch size={20}/>
            <input ref={searchRef} type="text" placeholder="Search chapters or question text" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search chapters" />
            <kbd>/</kbd>
          </label>
          {user && (
            <select className="field" value={chFilter} onChange={e=>setChFilter(e.target.value)} aria-label="Filter chapters">
              <option value="all">All</option>
              <option value="new">Not tested</option>
              <option value="weak">Below 70%</option>
              <option value="tested">Tested</option>
            </select>
          )}
        </div>
        {chaptersDone>0 && (
          <p className="legend" aria-label="Green shows how many times you finished a chapter's test">
            Tested <span><i className="t1"/>once</span><span><i className="t2"/>twice</span><span><i className="t3"/>3× or more</span>
          </p>
        )}
        <div className="list">
          {filtered.length===0 ? (
            <div className="empty"><b>No chapters match</b>Try a different search or filter.</div>
          ) : filtered.map(({sc,i})=>{
            const best=scores[String(i)];
            const tries=testedTimes(i);
            return (
              <Link key={i} href={`${quizHref("sub")}&idx=${i}`} className={`row ${tries ? `tested t${Math.min(tries,3)}` : ""}`}>
                <span className="row-num">{i+1}</span>
                <span className="row-main">
                  <b>{sc.name}</b>
                  <small>{countOf(sc)} questions{tries>0 && <> · <em>tested {tries}×</em></>}</small>
                </span>
                {best && <span className="row-end"><b className={best.pct<70?"low":""}>{best.pct}%</b><small>{best.correct}/{best.total}</small></span>}
                <IconArrowRight/>
              </Link>
            );
          })}
        </div>
      </section>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this checkpoint?"
        message="Your saved practice position for this subject will be removed. You can always start a fresh session."
        confirmLabel="Delete"
        danger
        onConfirm={()=>{ removeCheckpoint(user, id); setCheckpoint(null); setConfirmDelete(false); }}
        onCancel={()=>setConfirmDelete(false)}
      />
    </>
  );
}

// One way to start the subject. `off` keeps it visible but not pressable.
function StartRow({ href, title, off=false, children }){
  return (
    <Link href={href} className={`row ${off?"off":""}`} aria-disabled={off} tabIndex={off?-1:undefined}>
      <span className="row-main"><b>{title}</b><small>{children}</small></span>
      <IconArrowRight/>
    </Link>
  );
}
