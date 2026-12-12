import { useState } from 'preact/hooks';
import { storeFile, downloadBlob, getFile, kindOf, releaseFile } from '../data/files';
import { useLive } from '../lib/hooks';
import { fmtBytes } from '../domain/format';
import { Button, Modal, errorToast } from './ui';
import { KindBadge, FilePreview } from './Files';
import { table } from '../data/db';

/** A list of attached files (stored once in the shared file store). */
export function AttachmentsField({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const files = useLive(async () => (await table('files').bulkGet(value || [])).filter(Boolean) as any[], [(value || []).join()]) || [];
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  return (
    <div class="stack-sm">
      {files.map((f) => (
        <div class="row" style={{ padding: '6px 4px', minHeight: 0 }}>
          <KindBadge kind={kindOf(f.name, f.mime)} name={f.name} />
          <button type="button" class="btn btn--quiet btn--sm grow" style={{ justifyContent: 'flex-start', minWidth: 0 }} onClick={() => setPreview(f.id)}><span class="ellipsis">{f.name}</span></button>
          <span class="xs muted">{fmtBytes(f.size)}</span>
          <Button size="sm" variant="quiet" iconOnly icon="download" label={`Download ${f.name}`} onClick={() => downloadBlob(f.blob, f.name)} />
          <Button size="sm" variant="quiet" iconOnly icon="x" label={`Remove ${f.name}`} onClick={() => { onChange(value.filter((x) => x !== f.id)); setTimeout(() => releaseFile(f.id), 500); }} />
        </div>
      ))}
      <label class="btn btn--sm" style={{ alignSelf: 'flex-start' }}>
        {busy ? 'Saving…' : 'Attach files'}
        <input type="file" multiple class="sr-only" onChange={async (e) => {
          const fs = [...((e.target as HTMLInputElement).files || [])];
          (e.target as HTMLInputElement).value = '';
          if (!fs.length) return;
          setBusy(true);
          const ids: string[] = [];
          try { for (const f of fs) ids.push(await storeFile(f)); } catch (err) { errorToast(err, 'Could not attach file'); }
          onChange([...(value || []), ...ids]);
          setBusy(false);
        }} />
      </label>
      {preview && <PreviewModal fileId={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

export function PreviewModal({ fileId, onClose }: { fileId: string; onClose: () => void }) {
  const f = useLive(() => getFile(fileId), [fileId]);
  return (
    <Modal title={f?.name || 'Preview'} wide onClose={onClose} actions={f && <Button icon="download" onClick={() => downloadBlob(f.blob, f.name)}>Download</Button>}>
      <FilePreview fileId={fileId} />
    </Modal>
  );
}
