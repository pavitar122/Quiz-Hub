import { IconTarget, IconRepeat, IconHeadphones, IconChart } from "@/components/Icons";

// Shared frame for the login and signup pages: the form, and on wide screens
// a quiet column beside it saying what the app does.
export default function AuthShell({ title, children }) {
  return (
    <div className="auth">
      <aside className="auth-side">
        <h2 style={{ fontSize: 28 }}>{title}</h2>
        <p className="muted">Thousands of objective questions, organised by subject and chapter.</p>
        <ul>
          <li><IconTarget size={22} />Timed tests with instant scoring</li>
          <li><IconRepeat size={22} />Practice that repeats your mistakes</li>
          <li><IconHeadphones size={22} />Hands-free Listen &amp; Learn</li>
          <li><IconChart size={22} />Progress synced on every device</li>
        </ul>
      </aside>
      <section>{children}</section>
    </div>
  );
}
