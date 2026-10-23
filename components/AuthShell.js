import { Wordmark } from "@/components/Logo";
import { IconTarget, IconRepeat, IconHeadphones, IconChart } from "@/components/Icons";

// Shared two-panel frame for the login and signup pages.
export default function AuthShell({ title, children }) {
  return (
    <div className="auth-wrap">
      <aside className="auth-aside">
        <Wordmark size={38} sub />
        <div>
          <h2>{title}</h2>
          <p style={{ marginTop: 8 }}>Thousands of objective questions, organised by subject and chapter.</p>
        </div>
        <ul className="auth-feats">
          <li><span><IconTarget size={17} /></span>Timed tests with instant scoring</li>
          <li><span><IconRepeat size={17} /></span>Practice that repeats your mistakes</li>
          <li><span><IconHeadphones size={17} /></span>Hands-free Listen &amp; Learn</li>
          <li><span><IconChart size={17} /></span>Progress synced on every device</li>
        </ul>
      </aside>
      <section className="auth-card">{children}</section>
    </div>
  );
}
