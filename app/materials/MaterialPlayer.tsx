import {materialFileHref, type MaterialKind} from '../../shared/materials';

export function MaterialPlayer({id, mediaId, kind, title}: {id: string; mediaId: string; kind: MaterialKind; title: string}) {
  const file = materialFileHref(id, mediaId);
  if (kind === 'VIDEO') return <video className="materials-video" controls playsInline preload="metadata" src={file} aria-label={title}>
    <a href={file}>動画を開く</a>
  </video>;
  return <a className="materials-button materials-pdf" href={file} target="_blank" rel="noopener noreferrer">PDFを開く（別のタブ）</a>;
}
