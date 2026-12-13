import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken, COOKIE_NAME } from "@/lib/auth";
import { saveCategory, freeSubjectId } from "@/lib/questions";
import { questionProblem, readSubject } from "@/lib/subject-rules.mjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function isAdmin(){
  const token=cookies().get(COOKIE_NAME)?.value;
  if(!token) return false;
  const p=verifyToken(token);
  return p && p.role==="admin";
}

function validate(obj){
  const errors=[];
  if(!obj || typeof obj!=="object") { errors.push("Invalid object"); return errors; }
  if(!obj.title || typeof obj.title!=="string") errors.push('Missing "title"');
  if(!Array.isArray(obj.subcats) || obj.subcats.length===0) { errors.push('Missing "subcats"'); return errors; }
  obj.subcats.forEach((sc,i)=>{
    const label=sc?.name||`Subtopic ${i+1}`;
    if(!sc?.name) errors.push(`Subtopic ${i+1} missing name`);
    if(!Array.isArray(sc?.questions) || sc.questions.length===0) { errors.push(`"${label}" has no questions`); return; }
    sc.questions.forEach((q,qi)=>{
      const problem=questionProblem(q);
      if(problem) errors.push(`Q${qi+1} in "${label}" ${problem}`);
    });
  });
  return errors;
}

export async function POST(req){
  if(!isAdmin()) return NextResponse.json({error:"Admin only"},{status:403});
  try {
    const { data, group } = await req.json();
    if(!data) return NextResponse.json({error:"No data"},{status:400});
    const errors=validate(data);
    if(errors.length) return NextResponse.json({error: errors.join("; ")},{status:400});
    const id=await freeSubjectId(data.id, data.title);
    const subcats=data.subcats.map(sc=>({
      name: sc.name,
      questions: sc.questions.map(({num,text,options,correct,expl})=>({num,text,options,correct,expl})),
    }));
    const category=readSubject({ id, title: data.title, description: data.description, group, subcats });
    await saveCategory(category);
    return NextResponse.json({ok:true, category});
  } catch (e) {
    console.error("POST /api/admin/import failed:", e);
    return NextResponse.json({ error: e.message || "Import failed." }, { status: 500 });
  }
}
