import type { Metadata } from "next";

/** Church workspaces are private: never indexed (they also require sign-in and permissions). */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function WorkspaceRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
