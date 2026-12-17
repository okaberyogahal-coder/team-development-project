'use client';

import {useEffect, useRef, useState} from 'react';
import {materialFileHref, type MaterialKind} from '../../shared/materials';
import {useOptionalTutorial} from '../components/tutorial/TutorialProvider';

type ResumeState = {time: number; paused: boolean; rate: number};

function VideoPlayer({file, title}: {file: string; title: string}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const resumeRef = useRef<ResumeState | null>(null);
  const retriesRef = useRef(0);
  const lastRetryAtRef = useRef(0);
  const [reloadCount, setReloadCount] = useState(0);
  const [playbackError, setPlaybackError] = useState('');

  const src = reloadCount === 0 ? file : `${file}${file.includes('?') ? '&' : '?'}r=${reloadCount}`;

  function capturePosition() {
    const video = videoRef.current;
    if (!video) return;
    if (!resumeRef.current || video.currentTime > 0) {
      resumeRef.current = {
        time: Number.isFinite(video.currentTime) ? video.currentTime : 0,
        paused: video.paused,
        rate: Number.isFinite(video.playbackRate) && video.playbackRate > 0 ? video.playbackRate : 1,
      };
    }
  }

  function handleError() {
    capturePosition();
    const now = Date.now();
    if (retriesRef.current < 2 && now - lastRetryAtRef.current > 1500) {
      retriesRef.current += 1;
      lastRetryAtRef.current = now;
      setPlaybackError('');
      setReloadCount(count => count + 1);
      return;
    }
    setPlaybackError('動画の読み込みが中断されました。再読み込みすると続きから再生できます。');
  }

  function handleLoadedMetadata() {
    const video = videoRef.current;
    const saved = resumeRef.current;
    if (!video || !saved) return;
    resumeRef.current = null;
    video.playbackRate = saved.rate;
    if (saved.time > 0 && (!Number.isFinite(video.duration) || saved.time < video.duration)) {
      try { video.currentTime = saved.time; } catch { /* ignore seek before ready */ }
    }
    if (!saved.paused) void video.play().catch(() => {});
  }

  function handlePlaying() {
    retriesRef.current = 0;
    if (playbackError) setPlaybackError('');
  }

  function handleManualRetry() {
    capturePosition();
    retriesRef.current = 0;
    lastRetryAtRef.current = Date.now();
    setPlaybackError('');
    setReloadCount(count => count + 1);
  }

  return <>
    <video
      ref={videoRef}
      className="materials-video"
      controls
      playsInline
      preload="metadata"
      src={src}
      aria-label={title}
      onError={handleError}
      onLoadedMetadata={handleLoadedMetadata}
      onPlaying={handlePlaying}
    >
      <a href={file}>動画を開く</a>
    </video>
    {playbackError && <div className="materials-actions" role="alert">
      <span>{playbackError}</span>
      <button type="button" className="materials-button materials-secondary" onClick={handleManualRetry}>再読み込み</button>
    </div>}
  </>;
}

export function MaterialPlayer({id, mediaId, kind, title}: {id: string; mediaId: string; kind: MaterialKind; title: string}) {
  const file = materialFileHref(id, mediaId);
  const tutorial = useOptionalTutorial();
  const reportTutorialEvent = tutorial?.reportEvent;

  useEffect(() => {
    if (title.includes('野鳥')) {
      reportTutorialEvent?.('birdwatch');
    }
  }, [reportTutorialEvent, title]);

  if (kind === 'VIDEO') return <VideoPlayer key={file} file={file} title={title} />;
  return <a className="materials-button materials-pdf" href={file} target="_blank" rel="noopener noreferrer">PDFを開く（別のタブ）</a>;
}
