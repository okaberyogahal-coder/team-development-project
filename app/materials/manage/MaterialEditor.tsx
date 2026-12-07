'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useRef, useState, type FormEvent} from 'react';
import {
  materialCategories, materialDescriptionLimit, materialFiles, materialStatusLabels, materialTitleLimit,
  type EditableMaterial, type MaterialKind,
} from '../../../shared/materials';
import {MaterialPlayer} from '../MaterialPlayer';

async function save(id: string, body: Record<string, unknown>): Promise<EditableMaterial | null> {
  const response = await fetch(`/api/materials/${id}`, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || '教材を保存できませんでした。');
  return result;
}

function upload(material: EditableMaterial, file: File, onProgress: (progress: number) => void) {
  return new Promise<EditableMaterial>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', `/api/materials/${material.id}/file`);
    request.responseType = 'json';
    request.setRequestHeader('X-Material-Version', String(material.version));
    request.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round(event.loaded * 100 / event.total)); };
    const failure = () => reject(new Error(request.response?.message || 'ファイルを送信できませんでした。'));
    request.onerror = request.onabort = request.ontimeout = failure;
    request.onload = () => { if (request.status === 200 && request.response?.mediaId) resolve(request.response); else failure(); };
    request.timeout = 180_000;
    request.send(file);
  });
}

export function MaterialEditor({initial, created}: {initial: EditableMaterial | null; created: boolean}) {
  const router = useRouter();
  const [material, setMaterial] = useState(initial);
  const [kind, setKind] = useState<MaterialKind>(initial?.kind ?? 'VIDEO');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(created ? '下書きを保存しました。' : '');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const locked = useRef(false);
  const draftId = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileKind = materialFiles[kind];
  const needsKindSave = material !== null && material.kind !== kind;
  const initialCategory = initial ? materialCategories.find(category => category === initial.category) ?? '' : '暮らしの知恵';

  async function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : '操作を完了できませんでした。'); }
    finally { locked.current = false; setBusy(false); setProgress(null); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const action = button?.value === 'publish' ? 'publish' : 'save';
    void run(async () => {
      const id = material?.id ?? (draftId.current ??= crypto.randomUUID());
      const updated = await save(id, {...fields, kind, action, version: material?.version ?? 0});
      if (!updated) throw new Error('教材を保存できませんでした。');
      if (!material) {
        router.replace(`/materials/manage/${id}?saved=1`);
        return;
      }
      setMaterial(updated);
      setNotice(action === 'publish' ? '教材を公開しました。' : '教材を保存しました。');
    });
  }

  function sendFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!material || !file) return;
    void run(async () => {
      if (file.size > fileKind.mib * 1024 ** 2) throw new Error(`${fileKind.mib}MiB 以下のファイルを選んでください。`);
      if (!file.name.toLowerCase().endsWith(`.${fileKind.extension}`)) throw new Error(`${fileKind.extension.toUpperCase()}ファイルを選んでください。`);
      setProgress(0);
      setMaterial(await upload(material, file, setProgress));
      if (fileRef.current) fileRef.current.value = '';
      setNotice('ファイルを送信しました。プレビューを確認できます。');
    });
  }

  function changeVisibility(action: 'hide' | 'delete') {
    if (!material || locked.current) return;
    if (action === 'delete' && !window.confirm('この教材を削除します。公開中の場合は、ほかの人が閲覧できなくなります。')) return;
    void run(async () => {
      const updated = await save(material.id, {action, version: material.version});
      if (action === 'delete') router.replace('/materials/manage');
      else if (updated) { setMaterial(updated); setNotice('教材を非公開にしました。'); }
    });
  }

  return <div className="materials-edit">
    {error && <p className="form-alert" role="alert">{error}</p>}
    <p className="materials-notice" role="status">{notice}</p>
    <div className="materials-edit-grid">
      <form className="materials-panel" onSubmit={submit}>
        <div className="materials-heading"><h2>教材の情報</h2>
          {material && <span className="materials-status">{materialStatusLabels[material.status]}</span>}
        </div>
        <fieldset disabled={busy} className="materials-fields">
          <div className="form-field">
            <label htmlFor="material-title">題名</label>
            <input id="material-title" name="title" required maxLength={materialTitleLimit} defaultValue={initial?.title} />
          </div>
          <div className="form-field">
            <label htmlFor="material-description">説明</label>
            <textarea id="material-description" name="description" rows={6} required maxLength={materialDescriptionLimit} defaultValue={initial?.description} />
          </div>
          <div className="form-field">
            <label htmlFor="material-category">分類</label>
            <select id="material-category" name="category" defaultValue={initialCategory} required>
              {!initialCategory && <option value="" disabled>分類を選び直す</option>}
              {materialCategories.map(category => <option key={category}>{category}</option>)}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="material-kind">種類</label>
            <select id="material-kind" value={kind} disabled={material?.status === 'PUBLISHED'} onChange={event => setKind(event.target.value as MaterialKind)}>
              <option value="VIDEO">動画（MP4）</option><option value="DOCUMENT">資料（PDF）</option>
            </select>
          </div>
          <div className="materials-actions">
            <button className="materials-button" type="submit" value="save">
              {material?.status === 'PUBLISHED' ? '更新を保存' : '下書き保存'}
            </button>
            {material && material.status !== 'PUBLISHED' && <button type="submit" value="publish"
              className="materials-button materials-secondary" disabled={!material.mediaId || needsKindSave}>公開する</button>}
          </div>
        </fieldset>
      </form>
      <section className="materials-panel" aria-labelledby="material-file-title">
        <h2 id="material-file-title">ファイルとプレビュー</h2>
        {!material ? <p>下書きを保存するとファイルを送信できます。</p> : <>
          {needsKindSave && <p>種類の変更を保存してからファイルを送信してください。</p>}
          <form className="materials-fields" onSubmit={sendFile}>
            <div className="form-field">
              <label htmlFor="material-file">{fileKind.label}ファイル</label>
              <p id="material-file-hint" className="materials-meta">{fileKind.extension.toUpperCase()}・{fileKind.mib}MiB 以下</p>
              <input ref={fileRef} id="material-file" type="file" accept={`.${fileKind.extension},${fileKind.mime}`} required
                aria-describedby="material-file-hint" disabled={busy || needsKindSave} />
            </div>
            <button className="materials-button materials-secondary" type="submit" disabled={busy || needsKindSave}>
              {material.mediaId ? 'ファイルを差し替える' : 'ファイルを送信する'}
            </button>
            {progress !== null && <div className="materials-progress">
              <label htmlFor="material-progress">{progress === 100 ? 'ファイルを確認しています…' : `送信中 ${progress}%`}</label>
              <progress id="material-progress" max={100} value={progress} />
            </div>}
          </form>
          {material.mediaId && !needsKindSave && <MaterialPlayer key={material.mediaId} id={material.id} mediaId={material.mediaId}
            kind={material.kind} title={`${material.title}のプレビュー`} />}
          {!material.mediaId && <p>ファイルの送信が完了すると公開できます。</p>}
        </>}
      </section>
    </div>
    {material && <div className="materials-actions materials-management">
      {material.status === 'PUBLISHED' && <>
        <Link href={`/materials/${material.id}`}>公開ページを見る</Link>
        <button type="button" disabled={busy} onClick={() => changeVisibility('hide')}>非公開にする</button>
      </>}
      <button type="button" className="materials-delete" disabled={busy} onClick={() => changeVisibility('delete')}>教材を削除する</button>
    </div>}
  </div>;
}
