'use client';

import {useTutorial} from './TutorialProvider';

export function TutorialTriggerButton({
  label = '体験ガイド',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  const {openIntro} = useTutorial();
  return (
    <button
      type="button"
      className={className || 'tutorial-trigger-btn'}
      onClick={openIntro}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
      </svg>
      <span>{label}</span>
    </button>
  );
}
