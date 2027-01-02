import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Metadata only: the page is a client component and cannot export it itself.
export const metadata: Metadata = {
  title: 'Endless reels example',
  description:
    'A React infinite vertical video feed: virtualized slides, paginated loading and reels that are already playing as they scroll in, built with ramka.',
};

export default function EndlessReelsLayout({ children }: { children: ReactNode }) {
  return children;
}
