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
      <span className="dwg-tag">Sign up</span>
      <h2>Create your account</h2>
      <p className="sub">Free forever. Your progress syncs across devices.</p>
      {err && <div className="auth-error" role="alert">{err}</div>}
      <form onSubmit={submit}>
        <div className="input-wrap">
          <label className="mf-label" htmlFor="name">Name</label>
          <input id="name" className="auth-input" placeholder="Your name" autoComplete="name" value={name} onChange={e=>setName(e.target.value)} required />
        </div>
        <div className="input-wrap">
          <label className="mf-label" htmlFor="email">Email</label>
          <input id="email" className="auth-input" placeholder="you@example.com" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required />
        </div>
        <div className="input-wrap">
          <label className="mf-label" htmlFor="password">Password</label>
          <input id="password" className="auth-input" placeholder="At least 6 characters" type={showPw?"text":"password"} autoComplete="new-password" minLength={6} value={password} onChange={e=>setPassword(e.target.value)} required style={{paddingRight:70}} />
          <button type="button" className="pw-toggle" onClick={()=>setShowPw(s=>!s)}>{showPw?"Hide":"Show"}</button>
        </div>
        <button className="btn lg grad block" disabled={loading} type="submit" style={{marginTop:6}}>{loading?<span className="spinner"></span>:"Create account"}</button>
      </form>
      <p className="auth-switch">Already have an account? <Link href="/auth/login" className="text-link">Log in</Link></p>
    </AuthShell>
  );
}
