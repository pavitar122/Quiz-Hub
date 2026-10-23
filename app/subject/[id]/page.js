"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { monogram, toneOf } from "@/lib/badge";
import { readCheckpoint, removeCheckpoint, isSaneCheckpoint } from "@/lib/checkpoint";
import ConfirmDialog from "@/components/ConfirmDialog";
import {
  IconArrowLeft, IconArrowRight, IconSearch, IconTarget, IconRepeat, IconHeadphones, IconCheck,
  IconLayers, IconShuffle, IconStar, IconPlay, IconBook, IconShield,
} from "@/components/Icons";

const MODES = [
  { id: "test", title: "Test", desc: "Answer once, get scored. Builds your daily count.", Icon: IconTarget },
  { id: "practice", title: "Practice", desc: "Wrong answers come back until mastered. Auto-saved.", Icon: IconRepeat },
  { id: "listen", title: "Listen & Learn", desc: "Hands-free audio: question, answer, explanation.", Icon: IconHeadphones },
];

export default function SubjectPage(){
  const { id } = useParams();
  const [cat,setCat]=useState(null);
  const [loadError,setLoadError]=useState(null);
  const [mode,setMode]=useState("test");
  const [search,setSearch]=useState("");
  const [chFilter,setChFilter]=useState("all");
  const [progress,setProgress]=useState(null);
  const [checkpoint,setCheckpoint]=useState(null);
  const [confirmDelete,setConfirmDelete]=useState(false);
  const { user } = useAuth();
  const searchRef = useRef(null);

  // remember the last study mode the learner picked
  useEffect(()=>{ try{ const m=localStorage.getItem("qh-mode"); if(MODES.some(x=>x.id===m)) setMode(m); }catch{} },[]);
  const chooseMode=(m)=>{ setMode(m); try{ localStorage.setItem("qh-mode",m); }catch{} };

  const load=(opts)=>{
    setLoadError(null);
    fetch(`/api/questions?id=${id}`,opts)
      .then(r=>{ if(!r.ok) throw new Error("Could not load this subject"); return r.json(); })
      .then(d=>{ if(!d.category) throw new Error("Subject not found."); setCat(d.category); })
      .catch(e=>setLoadError(e.message||"Something went wrong while loading."));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(()=>{ load(); },[id]);
  useEffect(()=>{
    if(user) fetch("/api/progress").then(r=>r.json()).then(d=>setProgress(d.progress)).catch(()=>{});
    else setProgress(null);
  },[user]);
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

  if(loadError) return (
    <>
      <div className="top-bar"><Link href="/" className="back-link"><IconArrowLeft size={16}/>All subjects</Link></div>
      <div className="error-card">
        <span className="dwg-tag">Loading failed</span>
        <h2>Couldn&apos;t load this subject</h2>
        <p>{loadError} Check your connection and try again.</p>
        <div className="btn-row center">
          <button className="btn" onClick={()=>{ setCat(null); load({cache:"reload"}); }}>Try again</button>
          <Link href="/" className="btn secondary">Home</Link>
        </div>
      </div>
    </>
  );

  if(!cat) return (
    <>
      <div className="skeleton skeleton-line w-40" style={{height:34,width:150,borderRadius:99,marginBottom:18}}></div>
      <div className="skeleton skeleton-hero" style={{height:170}}></div>
      <div className="skeleton-grid" style={{marginBottom:20}}>
        {Array.from({length:3}).map((_,i)=><div key={i} className="skeleton skeleton-card" style={{height:80}}></div>)}
      </div>
      <div className="skeleton-grid">
        {Array.from({length:4}).map((_,i)=><div key={i} className="skeleton skeleton-card" style={{animationDelay:(i*0.04)+"s"}}></div>)}
      </div>
    </>
  );

  const tone=toneOf(cat.title);
  const totalQ=cat.subcats.reduce((a,s)=>a+s.questions.length,0);
  const scores=progress?.bestScores?.[cat.id]||{};
  const attempts=progress?.attemptCounts?.[cat.id]||{};
  const q=search.trim().toLowerCase();
  const filtered=cat.subcats.map((sc,i)=>({sc,i}))
    .filter(({sc})=> !q || sc.name.toLowerCase().includes(q) || sc.questions.some(qq=>qq.text.toLowerCase().includes(q)))
    .filter(({i})=> chFilter==="all" || (chFilter==="new" ? !scores[String(i)] : chFilter==="weak" ? (scores[String(i)] && scores[String(i)].pct<70) : !!scores[String(i)]));
  const bookCount=(progress?.bookmarks?.[cat.id]||[]).length;
  const missCount=Object.values(progress?.missCounts?.[cat.id]||{}).filter(v=>v>0).length;
  const fullBest=scores["FULL"];
  const randomBest=scores["RANDOM"];
  const fullAttempts=attempts["FULL"]||0;
  const randomAttempts=attempts["RANDOM"]||0;
  const chaptersDone=cat.subcats.filter((_,i)=>scores[String(i)]).length;

  const cpDone=checkpoint?.completedCount||0;
  const cpTotal=checkpoint?.totalUnique||0;
  const cpPct=cpTotal>0?Math.round((cpDone/cpTotal)*100):0;
  const cpBase=`/quiz/${cat.id}?mode=practice&type=${checkpoint?.type||"full"}${checkpoint?.idx!=null?`&idx=${checkpoint.idx}`:""}`;
  const modeLabel=MODES.find(m=>m.id===mode)?.title;

  return (
    <>
      <div className="top-bar">
        <Link href="/" className="back-link"><IconArrowLeft size={16}/>All subjects</Link>
        {user?.role==="admin" && <Link href="/admin" className="back-link"><IconShield size={15}/>Admin</Link>}
      </div>

      <section className="subject-hero">
        <span className="cat-icon" style={{"--tone":tone}}>{monogram(cat.title)}</span>
        <div style={{minWidth:0,flex:1}}>
          <span className="dwg-tag">Subject overview</span>
          <h1>{cat.title}</h1>
          {cat.description && <p>{cat.description}</p>}
          <div className="meta-pills">
            <span className="pill soft"><IconBook size={14}/>{cat.subcats.length} chapters</span>
            <span className="pill soft"><IconLayers size={14}/>{totalQ.toLocaleString()} questions</span>
            {user && <span className="pill accent"><IconCheck size={14}/>{chaptersDone}/{cat.subcats.length} chapters tested</span>}
            {fullBest && <span className="pill ok"><IconTarget size={14}/>Full run best {fullBest.pct}%</span>}
          </div>
        </div>
      </section>

      {checkpoint && (
        <div className="resume-card">
          <span className="dwg-tag">Saved practice session</span>
          <h2 className="resume-title">Continue where you left off?</h2>
          <p className="resume-sub">You were on question {Math.min(cpTotal, cpDone+1)} of {cpTotal} in <b>{cat.title}</b>.</p>
          <div className="resume-progress">
            <span>{cpDone}/{cpTotal}</span>
            <div className="bar"><div className="fill" style={{width:cpPct+"%"}}></div></div>
            <span>{cpPct}%</span>
          </div>
          <div className="resume-actions" style={{marginTop:14}}>
            <Link href={cpBase+"&resume=1"} className="btn"><IconPlay size={14}/>Resume practice</Link>
            <Link href={cpBase} className="btn secondary" onClick={()=>removeCheckpoint(user, id)}>Start over</Link>
            <button className="btn ghost" onClick={()=>setConfirmDelete(true)}>Delete</button>
          </div>
        </div>
      )}

      <div className="section-head" style={{marginTop:6}}><div><h2>Choose how to study</h2></div></div>
      <div className="mode-cards" role="radiogroup" aria-label="Study mode">
        {MODES.map(({id:mid,title,desc,Icon})=>(
          <button key={mid} className={`mode-card ${mode===mid?"active":""}`} role="radio" aria-checked={mode===mid} onClick={()=>chooseMode(mid)}>
            <span className="stat-icon"><Icon/></span>
            <span><span className="mc-title">{title}</span><span className="mc-desc">{desc}</span></span>
            <span className="mc-check"><IconCheck size={12}/></span>
          </button>
        ))}
      </div>
      {mode==="listen" && (
        <div className="mode-note">
          <IconHeadphones/>
          <div>Study while walking, travelling or resting. Each question is read aloud — <b>Question → Options → Answer → Explanation</b> — then it moves on automatically. Pause, replay, change speed or skip anytime; turn off spoken options for a faster review. Your screen stays awake while it plays.</div>
        </div>
      )}

      <div className="start-grid">
        <Link href={`/quiz/${cat.id}?mode=${mode}&type=full`}>
          <div className="action-card primary">
            <span className="stat-icon"><IconLayers/></span>
            <div style={{minWidth:0}}>
              <h3>Full subject · {modeLabel}</h3>
              <div className="ac-meta">All {totalQ.toLocaleString()} questions{fullBest ? ` · last ${fullBest.correct}/${fullBest.total}`:""}{fullAttempts>0 ? ` · ${fullAttempts}× attempted`:""}</div>
            </div>
            <IconArrowRight className="go"/>
          </div>
        </Link>
        <Link href={`/quiz/${cat.id}?mode=${mode}&type=random`}>
          <div className="action-card">
            <span className="stat-icon teal"><IconShuffle/></span>
            <div style={{minWidth:0}}>
              <h3>Random 30</h3>
              <div className="ac-meta">Shuffled mix from every chapter{randomBest ? ` · last ${randomBest.pct}%`:""}{randomAttempts>0 ? ` · ${randomAttempts}×`:""}</div>
            </div>
            <IconArrowRight className="go"/>
          </div>
        </Link>
      </div>
      <div className="start-grid compact" style={{marginBottom:6}}>
        <Link href={`/quiz/${cat.id}?mode=${mode}&type=bookmarked`} aria-disabled={bookCount===0} tabIndex={bookCount===0?-1:undefined} style={bookCount===0?{pointerEvents:"none"}:undefined}>
          <div className={`action-card ${bookCount===0?"disabled":""}`}>
            <span className="stat-icon amber"><IconStar/></span>
            <div style={{minWidth:0}}><h3>Bookmarked</h3><div className="ac-meta">{bookCount} saved</div></div>
            <IconArrowRight className="go"/>
          </div>
        </Link>
        <Link href={`/quiz/${cat.id}?mode=${mode}&type=missed`} aria-disabled={missCount===0} tabIndex={missCount===0?-1:undefined} style={missCount===0?{pointerEvents:"none"}:undefined}>
          <div className={`action-card ${missCount===0?"disabled":""}`}>
            <span className="stat-icon green"><IconRepeat/></span>
            <div style={{minWidth:0}}><h3>Smart review</h3><div className="ac-meta">{missCount} past misses</div></div>
            <IconArrowRight className="go"/>
          </div>
        </Link>
      </div>

      <div className="section-head">
        <div><h2>Chapters</h2><p>Start any chapter in {modeLabel} mode.</p></div>
        <span className="aside">{filtered.length} of {cat.subcats.length}</span>
      </div>
      <div className="toolbar">
        <label className="searchbar">
          <IconSearch/>
          <input ref={searchRef} type="text" placeholder="Search chapters or question text…" value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search chapters" />
          <kbd className="hide-xs">/</kbd>
        </label>
        {user && (
          <div className="filter-chips">
            <button className={chFilter==="all"?"active":""} onClick={()=>setChFilter("all")}>All</button>
            <button className={chFilter==="new"?"active":""} onClick={()=>setChFilter("new")}>Not tested</button>
            <button className={chFilter==="weak"?"active":""} onClick={()=>setChFilter("weak")}>Below 70%</button>
            <button className={chFilter==="tested"?"active":""} onClick={()=>setChFilter("tested")}>Tested</button>
          </div>
        )}
      </div>
      <div className="subcat-grid">
        {filtered.length===0 ? (
          <div className="empty-state"><IconSearch size={28}/><b>No chapters match</b>Try a different search or filter.</div>
        ) : filtered.map(({sc,i})=>{
            const best=scores[String(i)];
            const tries=attempts[String(i)]||0;
            const pct=best?best.pct:0;
            return (
              <Link key={i} href={`/quiz/${cat.id}?mode=${mode}&type=sub&idx=${i}`}>
                <div className="subcat-card">
                  <div className="subcat-card-head">
                    <span className="ch-num">CH {String(i+1).padStart(2,"0")}</span>
                    {tries>0 && <span className="attempt-count">Tested {tries}×</span>}
                  </div>
                  <h3>{sc.name}</h3>
                  <div className="row"><span>{sc.questions.length} questions</span>{best ? <span className="best">{best.correct}/{best.total} · {best.pct}%</span> : <span>Not tested</span>}</div>
                  <div className="mini-bar"><div className="mini-bar-fill" style={{width:pct+"%"}}></div></div>
                </div>
              </Link>
            );
          })}
      </div>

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
