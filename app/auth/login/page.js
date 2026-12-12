"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Link from "next/link";
import AuthShell from "@/components/AuthShell";

export default function LoginPage(){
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
      const res=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
      const data=await res.json();
      if(!res.ok){ setErr(data.error||"Login failed"); return; }
      setUser(data.user);
      router.push("/");
    } catch {
      setErr("Unable to reach the login service. Please try again.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <AuthShell title="Welcome back to your study space.">
      <h1>Welcome back</h1>
      <p className="muted">Log in to continue where you left off.</p>
      <form onSubmit={submit}>
        {err && <div className="notice" style={{margin:0}} role="alert">{err}</div>}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="field" placeholder="you@example.com" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <div className="pw">
          <input id="password" className="field" placeholder="Your password" type={showPw?"text":"password"} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required />
          <button type="button" onClick={()=>setShowPw(s=>!s)}>{showPw?"Hide":"Show"}</button>
          </div>
        </div>
        <button className="btn xl block" disabled={loading} type="submit">{loading?<span className="spinner"></span>:"Log in"}</button>
      </form>
      <p className="muted">New to Quiz Hub? <Link href="/auth/signup" className="text-link">Create an account</Link></p>
    </AuthShell>
  );
}
