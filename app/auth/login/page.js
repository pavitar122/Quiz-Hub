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
      <span className="dwg-tag">Log in</span>
      <h2>Welcome back</h2>
      <p className="sub">Log in to continue where you left off.</p>
      {err && <div className="auth-error" role="alert">{err}</div>}
      <form onSubmit={submit}>
        <div className="input-wrap">
          <label className="mf-label" htmlFor="email">Email</label>
          <input id="email" className="auth-input" placeholder="you@example.com" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required />
        </div>
        <div className="input-wrap">
          <label className="mf-label" htmlFor="password">Password</label>
          <input id="password" className="auth-input" placeholder="Your password" type={showPw?"text":"password"} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required style={{paddingRight:70}} />
          <button type="button" className="pw-toggle" onClick={()=>setShowPw(s=>!s)}>{showPw?"Hide":"Show"}</button>
        </div>
        <button className="btn lg grad block" disabled={loading} type="submit" style={{marginTop:6}}>{loading?<span className="spinner"></span>:"Log in"}</button>
      </form>
      <p className="auth-switch">New to Quiz Hub? <Link href="/auth/signup" className="text-link">Create an account</Link></p>
    </AuthShell>
  );
}
