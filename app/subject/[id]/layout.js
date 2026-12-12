// The page itself is the same for everyone (questions and progress are fetched
// by the browser), so it is built on the first visit and then served ready-made.
export const generateStaticParams = () => [];

export default function Layout({ children }) { return children; }
