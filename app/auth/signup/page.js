"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";

export default function SignupPage(){
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [showPw,setShowPw]=useState(false);
  const [err,setErr]=useState("");
  const [loading,setLoading]=useState(false);
  const router=useRouter();
  const { setUser }=useAuth();
  const submit=async(e)=>{
    e.preventDefault();
    setErr(""); setLoading(true);
    try {
      const res=await fetch("/api/auth/signup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,email,password})});
      const data=await res.json();
      if(!res.ok){ setErr(data.error||"Signup failed"); return; }
      setUser(data.user);
      router.push("/");
    } catch {
      setErr("Unable to reach the signup service. Please try again.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <AuthShell title="Start practicing smarter today.">
      <h1>Create your account</h1>
      <p className="muted">Free forever. Your progress syncs across devices.</p>
      <form onSubmit={submit}>
        {err && <div className="notice" style={{margin:0}} role="alert">{err}</div>}
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input id="name" className="field" placeholder="Your name" autoComplete="name" value={name} onChange={e=>setName(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="field" placeholder="you@example.com" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <div className="pw">
          <input id="password" className="field" placeholder="At least 6 characters" type={showPw?"text":"password"} autoComplete="new-password" minLength={6} value={password} onChange={e=>setPassword(e.target.value)} required />
          <button type="button" onClick={()=>setShowPw(s=>!s)}>{showPw?"Hide":"Show"}</button>
          </div>
        </div>
        <button className="btn xl block" disabled={loading} type="submit">{loading?<span className="spinner"></span>:"Create account"}</button>
      </form>
      <p className="muted">Already have an account? <Link href="/auth/login" className="text-link">Log in</Link></p>
    </AuthShell>
  );
}
