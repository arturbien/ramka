import type { Metadata } from 'next';
import type { ReactNode } from 'react';

// Metadata only: the page is a client component and cannot export it itself.
export const metadata: Metadata = {
  title: 'Reels example',
  description:
    'A React vertical video feed example: posters morph into a full-height Reels-style viewer you swipe up and down, built with ramka.',
};

export default function ReelsLayout({ children }: { children: ReactNode }) {
  return children;
}
