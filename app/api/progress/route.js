import { NextResponse } from "next/server";
import { getUserFromCookies } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import Progress from "@/models/Progress";
import { Category } from "@/models/Category";

// Every write below is one atomic update on the learner's document. Loading
// the document, changing it and saving it back took three trips to the
// database, and answers given quickly one after another overwrote each other.

function todayIST(){
  // YYYY-MM-DD in Asia/Kolkata — resets at midnight IST per user request
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

// Subject ids and question keys become part of a field path.
const isKey=(s)=>typeof s==="string" && s!=="" && !/[.$\0]/.test(s);
const bad=(error)=>NextResponse.json({error},{status:400});

// The daily counter is kept per group. A subject's group hardly ever changes,
// so it is not looked up again for every answer.
const GROUP_TTL=5*60*1000;
const groups=new Map(); // catId -> { group, at }
async function groupOf(catId){
  const hit=groups.get(catId);
  if(hit && Date.now()-hit.at<GROUP_TTL) return hit.group;
  const cat=await Category.findOne({id:catId}).select("group").lean();
  const group=cat?.group || "civil1";
  if(cat) groups.set(catId,{group,at:Date.now()});
  return group;
}

function correctAnswer(group){
  const today=todayIST();
  const n=(path)=>({$ifNull:["$"+path,0]});
  const sameDay={$eq:["$dailyTestCorrect.date",today]};
  const streak={$add:[n("stats.streak"),1]};
  return [{$set:{
    "stats.totalAnswered":{$add:[n("stats.totalAnswered"),1]},
    "stats.totalCorrect":{$add:[n("stats.totalCorrect"),1]},
    "stats.streak":streak,
    "stats.bestStreak":{$max:[n("stats.bestStreak"),streak]},
    // daily test-mode correct counter per group; a new day starts from zero
    "dailyTestCorrect.date":today,
    "dailyTestCorrect.counts":{$mergeObjects:[
      {$cond:[sameDay,{$ifNull:["$dailyTestCorrect.counts",{}]},{}]},
      {[group]:{$add:[{$cond:[sameDay,n("dailyTestCorrect.counts."+group),0]},1]}},
    ]},
  }}];
}

function toggleBookmark(catId,key){
  const path="bookmarks."+catId;
  const list={$ifNull:["$"+path,[]]};
  return [{$set:{[path]:{$cond:[
    {$in:[key,list]},
    {$filter:{input:list,cond:{$ne:["$$this",key]}}},
    {$concatArrays:[list,[key]]},
  ]}}}];
}

export async function GET(){
  const userId=getUserFromCookies()?.id;
  if(!userId) return NextResponse.json({progress:null});
  await connectDB();
  let prog=await Progress.findOne({userId}).lean();
  if(!prog) prog=(await Progress.create({userId})).toObject();
  const today=todayIST();
  if(prog.dailyTestCorrect?.date!==today){
    prog.dailyTestCorrect={date:today,counts:{}};
    await Progress.updateOne({userId,"dailyTestCorrect.date":{$ne:today}},{$set:{dailyTestCorrect:prog.dailyTestCorrect}});
  }
  return NextResponse.json({progress:prog});
}

export async function POST(req){
  const userId=getUserFromCookies()?.id;
  if(!userId) return NextResponse.json({error:"Not authenticated"},{status:401});
  const body=await req.json();
  const { type, catId }=body;
  const ok=NextResponse.json({ok:true});

  if(type==="practiceComplete" || (type==="answer" && body.mode==="practice")) return ok;

  await connectDB();
  const write=(update)=>Progress.updateOne({userId},update,{upsert:true});

  if(type==="prefs"){
    // Small cross-device preferences (Listen & Learn voice/speed).
    if(!body.prefs || typeof body.prefs!=="object") return bad("Invalid prefs");
    const entries=Object.entries(body.prefs).filter(([k])=>isKey(k)).map(([k,v])=>["prefs."+k,v]);
    if(entries.length) await write({$set:Object.fromEntries(entries)});
    return ok;
  }

  if(["answer","bookmark","complete","checkpoint","checkpointDelete"].includes(type) && !isKey(catId)) return bad("Invalid subject");

  if(type==="answer" || type==="bookmark"){
    const key=body.subIdx+"-"+body.num;
    if(!isKey(key)) return bad("Invalid question");
    if(type==="bookmark") await write(toggleBookmark(catId,key));
    else if(body.correct) await write(correctAnswer(await groupOf(catId)));
    else await write({
      $inc:{"stats.totalAnswered":1,[`missCounts.${catId}.${key}`]:1},
      $set:{"stats.streak":0},
    });
    return ok;
  }

  if(type==="complete"){
    const kind=String(body.kind);
    if(!isKey(kind)) return bad("Invalid test");
    const pct=Math.round((body.score/body.total)*100);
    await write({
      // always record the most recent test result for this chapter, not just the best-ever score
      $set:{[`bestScores.${catId}.${kind}`]:{correct:body.score,total:body.total,pct,date:Date.now()}},
      $inc:{[`attemptCounts.${catId}.${kind}`]:1,"stats.sessionsCompleted":1},
    });
    return ok;
  }

  // Practice-mode checkpoint upsert. The client sends its own updatedAt; the
  // server refuses writes that are older than what is already stored, so a
  // delayed request can never roll progress back.
  if(type==="checkpoint"){
    const cp=body.checkpoint;
    if(!cp || !Array.isArray(cp.remaining)) return bad("Invalid checkpoint");
    const path="checkpoints."+catId;
    const update={$set:{[path]:{...cp,updatedAt:Date.now(),completed:false}}};
    const sentAt=Number(cp.updatedAt);
    if(!sentAt){ await write(update); return ok; }
    const done=await Progress.updateOne({userId,[path+".updatedAt"]:{$not:{$gt:sentAt}}},update);
    if(done.matchedCount) return ok;
    if(await Progress.exists({userId})) return NextResponse.json({ok:true,stale:true});
    await write(update);
    return ok;
  }

  if(type==="checkpointDelete"){
    await Progress.updateOne({userId},{$unset:{["checkpoints."+catId]:""}});
    return ok;
  }

  return NextResponse.json({progress:await Progress.findOne({userId}).lean()});
}
